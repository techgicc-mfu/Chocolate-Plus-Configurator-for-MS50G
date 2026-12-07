import React, { useEffect, useMemo, useRef, useState } from 'react';
import { buildWrite, clearSlot, slotAddr, switchModeAddr, writeSlot } from './chocolate';
import {
  Action,
  ControllerConfig,
  EMPTY_LEARNED,
  Learned,
  NO_ACTION,
  actionLabel,
  EXPRESSION_USES,
  buildConfigPackets,
  expressionConflict,
  expressionUseFor,
  presetModeTemplate,
  stompModeTemplate,
} from './config';
import { ChocolateLink, Progress, describeMessage } from './midi';
import { FootswitchTest, MidiEvent } from './FootswitchTest';

type Mode = 'presets' | 'stomp' | 'discovery';
const SW = ['A', 'B', 'C', 'D'];

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? ({ ...(fallback as object), ...JSON.parse(raw) } as T) : fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, v: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage unavailable */
  }
}

const KINDS: Array<{ kind: Action['kind']; label: string }> = [
  { kind: 'none', label: 'Does nothing' },
  { kind: 'pc', label: 'Go to patch number…' },
  { kind: 'patchPrev', label: 'Previous patch' },
  { kind: 'patchNext', label: 'Next patch' },
  { kind: 'stompOn', label: 'Turn effect ON' },
  { kind: 'stompOff', label: 'Turn effect OFF' },
  { kind: 'stompToggle', label: 'Toggle effect on/off' },
  { kind: 'cc', label: 'Custom CC…' },
];

function defaultAction(kind: Action['kind'], prev: Action): Action {
  const effect = 'effect' in prev ? prev.effect : 1;
  switch (kind) {
    case 'none': return NO_ACTION;
    case 'pc': return { kind, patch: 'patch' in prev ? prev.patch : 1 };
    case 'patchPrev': return { kind };
    case 'patchNext': return { kind };
    case 'stompOn':
    case 'stompOff':
    case 'stompToggle': return { kind, effect };
    case 'cc': return { kind, cc: 'cc' in prev ? prev.cc : 20, value: 127 };
  }
}

const num = (v: string, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(Number(v) || 0)));

const ActionEditor: React.FC<{ value: Action; onChange: (a: Action) => void; allowToggle?: boolean }> = ({
  value,
  onChange,
  allowToggle = true,
}) => (
  <div className="action-editor">
    <select value={value.kind} onChange={(e) => onChange(defaultAction(e.target.value as Action['kind'], value))}>
      {KINDS.filter((k) => allowToggle || k.kind !== 'stompToggle').map((k) => (
        <option key={k.kind} value={k.kind}>{k.label}</option>
      ))}
    </select>
    {value.kind === 'pc' && (
      <label>
        patch
        <input type="number" min={1} max={50} value={value.patch} onChange={(e) => onChange({ kind: 'pc', patch: num(e.target.value, 1, 50) })} />
      </label>
    )}
    {(value.kind === 'stompOn' || value.kind === 'stompOff' || value.kind === 'stompToggle') && (
      <label>
        effect slot
        <select value={value.effect} onChange={(e) => onChange({ ...value, effect: Number(e.target.value) })}>
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <option key={n} value={n}>Effect {n}</option>
          ))}
        </select>
      </label>
    )}
    {value.kind === 'cc' && (
      <>
        <label>
          CC
          <input type="number" min={0} max={127} value={value.cc} onChange={(e) => onChange({ ...value, cc: num(e.target.value, 0, 127) })} />
        </label>
        <label>
          value
          <input type="number" min={0} max={127} value={value.value} onChange={(e) => onChange({ ...value, value: num(e.target.value, 0, 127) })} />
        </label>
      </>
    )}
    <div className="action-summary">{actionLabel(value)}</div>
  </div>
);

interface Press {
  at: number;
  msgs: Uint8Array[];
}

type Experiment = { kind: 'pc' | 'toggle' | 'opmode'; param: number } | null;

// Try mode 1 (2-bank alternating toggle) first; mode 2 (press/release) last so slow presses don't false-match first.
const TOGGLE_MODE_CANDIDATES = [1, 3, 0, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 2] as const;

export default function App(): React.ReactElement {
  const link = useRef(new ChocolateLink()).current;
  const [connected, setConnected] = useState(false);
  const [status, setStatus] = useState('Not connected. Plug in the Chocolate Plus (side switch on U) and click Connect.');
  const [mode, setMode] = useState<Mode>('presets');
  const [presetCfg, setPresetCfg] = useState<ControllerConfig>(() => load('cc.preset', presetModeTemplate()));
  const [stompCfg, setStompCfg] = useState<ControllerConfig>(() => load('cc.stomp', stompModeTemplate()));
  const [learned, setLearned] = useState<Learned>(() => load('cc.learned', EMPTY_LEARNED));
  const [progress, setProgress] = useState<Progress | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<Array<{ id: number; text: string }>>([]);
  const [exp, setExp] = useState<Experiment>(null);
  const [presses, setPresses] = useState<Press[]>([]);
  const [expType, setExpType] = useState(2);
  const [expMode, setExpMode] = useState(1);
  const [expOp, setExpOp] = useState(1);
  const [finder, setFinder] = useState<number | null>(null); // toggle step mode being auto-tested
  const logId = useRef(0);
  const [events, setEvents] = useState<MidiEvent[]>([]);
  const expRef = useRef<Experiment>(null);
  expRef.current = exp;

  useEffect(() => save('cc.preset', presetCfg), [presetCfg]);
  useEffect(() => save('cc.stomp', stompCfg), [stompCfg]);
  useEffect(() => save('cc.learned', learned), [learned]);

  useEffect(() => {
    link.onChange = () => {
      setConnected(link.connected);
      if (!link.connected) setStatus('Chocolate Plus disconnected. Replug it and click Connect.');
    };
    link.onMessage = (d) => {
      setLog((p) => [{ id: logId.current++, text: `${new Date().toLocaleTimeString()}  ${describeMessage(d)}` }, ...p].slice(0, 30));
      setEvents((p) => [{ id: logId.current++, data: d }, ...p].slice(0, 40));
      if (expRef.current) {
        const now = Date.now();
        setPresses((prev) => {
          const last = prev[prev.length - 1];
          if (last && now - last.at < 350) {
            return [...prev.slice(0, -1), { at: now, msgs: [...last.msgs, d] }];
          }
          return [...prev, { at: now, msgs: [d] }].slice(-12);
        });
      }
    };
  }, [link]);

  const cfg = mode === 'stomp' ? stompCfg : presetCfg;
  const setCfg = mode === 'stomp' ? setStompCfg : setPresetCfg;
  const plan = useMemo(() => buildConfigPackets(cfg, learned), [cfg, learned]);

  const connect = async () => {
    setStatus('Looking for the Chocolate Plus…');
    const r = await link.connect();
    setConnected(link.connected);
    setStatus(r.message);
  };

  const configure = async () => {
    if (!link.connected) {
      setResult({ ok: false, text: 'Connect the Chocolate Plus first.' });
      return;
    }
    setBusy(true);
    setResult(null);
    try {
      const r = await link.send(plan.packets, setProgress);
      if (!r.ok) {
        setResult({
          ok: false,
          text: r.error
            ? `USB connection error while configuring (${r.error}). Replug the Chocolate Plus (side switch on U), click Connect, and try again.`
            : `The Chocolate Plus did not confirm: ${r.failed.slice(0, 6).join(', ')}${r.failed.length > 6 ? ' …' : ''}. Unplug its USB, side switch on U, replug, click Connect, and try again. [${link.diagnostics}]`,
        });
        return;
      }
      const note = !link.canVerify
        ? ' Settings were sent (its USB input port was not found, so writes could not be confirmed).'
        : plan.warnings.length > 0
          ? ' Note the warnings above — those unverified items were skipped or used a fallback.'
          : ' The Chocolate Plus confirmed every setting. Now tap/hold each switch in the Footswitch test below to check.';
      setResult({ ok: true, text: `Done.${note}` });
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const setSwitch = (i: number, which: 'short' | 'long', a: Action) =>
    setCfg({
      ...cfg,
      switches: cfg.switches.map((s, j) => {
        if (j !== i) return s;
        if (which === 'short' && a.kind === 'stompToggle') return { short: a, long: NO_ACTION };
        return { ...s, [which]: a };
      }),
    });

  const runExperiment = async (e: Exclude<Experiment, null>) => {
    if (!link.connected) {
      setResult({ ok: false, text: 'Connect the Chocolate Plus first.' });
      return;
    }
    const out: Uint8Array[] = [];
    const ch0 = Math.max(0, Math.min(15, cfg.channel - 1));
    if (e.kind === 'opmode') {
      out.push(buildWrite(0, e.param));
    } else if (e.kind === 'pc') {
      out.push(buildWrite(0, 3), buildWrite(2, ch0), buildWrite(switchModeAddr(0), 4));
      writeSlot(out, slotAddr(0, 0, 0, 0), ch0, { type: e.param, d1: 5, d2: 0 });
      clearSlot(out, slotAddr(0, 0, 1, 0));
      clearSlot(out, slotAddr(0, 1, 0, 0));
      out.push(buildWrite(23639, 0x00), buildWrite(23640, 0x00));
    } else {
      out.push(buildWrite(0, 3), buildWrite(2, ch0), buildWrite(switchModeAddr(0), e.param));
      writeSlot(out, slotAddr(0, 0, 0, 0), ch0, { type: 1, d1: 24, d2: 127 });
      clearSlot(out, slotAddr(0, 0, 1, 0));
      writeSlot(out, slotAddr(0, 1, 0, 0), ch0, { type: 1, d1: 24, d2: 0 });
      clearSlot(out, slotAddr(0, 1, 1, 0));
      out.push(buildWrite(23639, 0x00), buildWrite(23640, 0x00));
    }
    setBusy(true);
    setPresses([]);
    try {
      const r = await link.send(out, setProgress);
      if (r.ok) {
        setExp(e);
        setResult({ ok: true, text: 'Test written to Switch A. Now press Switch A (a few times) and watch the results below.' });
      } else {
        setExp(null);
        setResult({
          ok: false,
          text: `Could not write the test (${r.error ?? r.failed.slice(0, 3).join(', ')}). Replug the Chocolate Plus and try again.`,
        });
      }
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  // What the discovery experiments saw
  const pressSummary = presses.map((p) => p.msgs.map(describeMessage).join(' + '));
  const detectedPc = (() => {
    if (exp?.kind !== 'pc') return null;
    for (const p of presses)
      for (const m of p.msgs) if ((m[0] & 0xf0) === 0xc0) return m[1];
    return null;
  })();
  const detectedToggle = (() => {
    if (exp?.kind !== 'toggle') return false;
    const single = presses.filter((p) => p.msgs.length === 1 && (p.msgs[0][0] & 0xf0) === 0xb0 && p.msgs[0][1] === 24);
    return single.length >= 2 && single.some((p, i) => i > 0 && p.msgs[0][2] !== single[i - 1].msgs[0][2]);
  })();

  // Only Switch A carries the test (CC 24); presses on B, C or D must not advance the search.
  const aPressCount = presses.filter((p) => p.msgs.some((m) => (m[0] & 0xf0) === 0xb0 && m[1] === 24)).length;
  // Auto-find: try each candidate switch step mode on Switch A; stop at the first that alternates 127 / 0 per press.
  const startFinder = async () => {
    const first = TOGGLE_MODE_CANDIDATES[0];
    setFinder(first);
    await runExperiment({ kind: 'toggle', param: first });
  };
  useEffect(() => {
    if (finder === null || busy || exp?.kind !== 'toggle' || exp.param !== finder) return;
    if (detectedToggle) {
      setLearned((l) => ({ ...l, toggleStepMode: finder }));
      setResult({ ok: true, text: `Found it: step mode ${finder} toggles. On the Stomp tab use "Make every switch tap-to-toggle", then Configure Chocolate Plus.` });
      setFinder(null);
      return;
    }
    if (aPressCount >= 3) {
      const idx = TOGGLE_MODE_CANDIDATES.indexOf(finder as (typeof TOGGLE_MODE_CANDIDATES)[number]);
      const next = idx >= 0 && idx + 1 < TOGGLE_MODE_CANDIDATES.length ? TOGGLE_MODE_CANDIDATES[idx + 1] : null;
      if (next === null) {
        setFinder(null);
        setResult({ ok: false, text: 'None of the candidate step modes alternated on each press, so this Chocolate Plus cannot do a one-press toggle by itself.' });
        return;
      }
      setFinder(next);
      void runExperiment({ kind: 'toggle', param: next });
    }
  }, [presses, finder, exp, busy, aPressCount]);

  return (
    <div className="shell">
      <header className="top">
        <h1>🦶 Chocolate Plus Configurator <span>for Zoom MS-50G (MIDISTOMP)</span></h1>
        <div className="top-right">
          <span className={`badge ${connected ? 'ok' : ''}`}>{connected ? '● Chocolate Plus connected' : '○ Not connected'}</span>
          <button onClick={connect} disabled={busy}>{connected ? 'Re-scan' : 'Connect'}</button>
        </div>
      </header>
      <p className="status">{status}</p>

      <nav className="tabs">
        <button className={mode === 'presets' ? 'on' : ''} onClick={() => setMode('presets')}>1 · Presets</button>
        <button className={mode === 'stomp' ? 'on' : ''} onClick={() => setMode('stomp')}>2 · Stomp on/off</button>
        <button className={mode === 'discovery' ? 'on' : ''} onClick={() => setMode('discovery')}>Discovery (test)</button>
      </nav>

      {mode !== 'discovery' && (
        <section>
          <p className="intro">
            {mode === 'presets'
              ? 'Tap A–D to jump to a patch number. Hold A and B to step to the previous or next patch.'
              : 'Choose how each footswitch controls effect slots 1–6 (counted along the patch): tap to toggle ON/OFF, or tap = ON / hold = OFF.'}
          </p>
          <div className="row">
            <label>MIDI channel <input type="number" min={1} max={16} value={cfg.channel} onChange={(e) => setCfg({ ...cfg, channel: num(e.target.value, 1, 16) })} /></label>
            {mode === 'presets' && (
              <label>
                MS-50G “PC START NO.”
                <select value={cfg.pcStartNo} onChange={(e) => setCfg({ ...cfg, pcStartNo: Number(e.target.value) as 0 | 1 })}>
                  <option value={1}>1 (factory default)</option>
                  <option value={0}>0</option>
                </select>
              </label>
            )}
          </div>

          <div className="switch-card vp1-card">
            <h3>VP-1 expression pedal (PEDAL jack)</h3>
            <label>
              <input type="checkbox" checked={cfg.expressionCc !== null} onChange={(e) => setCfg({ ...cfg, expressionCc: e.target.checked ? 11 : null })} />
              VP-1 is plugged into the PEDAL jack (stereo TRS cable)
            </label>
            {cfg.expressionCc !== null && (
              <>
                <div className="row">
                  <label>
                    What will you assign it to?
                    <select
                      value={expressionUseFor(cfg.expressionCc)}
                      onChange={(e) => {
                        const use = EXPRESSION_USES.find((u) => u.id === e.target.value);
                        if (use && use.cc !== null) setCfg({ ...cfg, expressionCc: use.cc });
                        else setCfg({ ...cfg, expressionCc: cfg.expressionCc === 7 || cfg.expressionCc === 11 || cfg.expressionCc === 4 ? 20 : cfg.expressionCc });
                      }}
                    >
                      {EXPRESSION_USES.map((u) => (
                        <option key={u.id} value={u.id}>{u.label}{u.cc !== null ? ` (CC ${u.cc})` : ''}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    CC number
                    <input type="number" min={0} max={127} value={cfg.expressionCc} onChange={(e) => setCfg({ ...cfg, expressionCc: num(e.target.value, 0, 127) })} />
                  </label>
                </div>
                <label>
                  <input
                    type="checkbox"
                    checked={Boolean(cfg.expressionInverted)}
                    onChange={(e) => setCfg({ ...cfg, expressionInverted: e.target.checked })}
                  />
                  Reverse heel / toe (flip polarity if heel is loud and toe is quiet)
                </label>
                <p className="dim">
                  {EXPRESSION_USES.find((u) => u.id === expressionUseFor(cfg.expressionCc))?.help} The Chocolate Plus only sends this CC; the knob it moves is chosen in
                  Zoom Stage Deck → <b>VP-1 Pedal…</b> (click Learn there and rock the pedal).
                </p>
                {expressionConflict(cfg, learned) && <p className="warnings">⚠ {expressionConflict(cfg, learned)}</p>}
              </>
            )}
          </div>

          {mode === 'stomp' && (
            <div className="row">
              <button
                onClick={() =>
                  setCfg({
                    ...cfg,
                    switches: cfg.switches.map((sw) => {
                      const effect = 'effect' in sw.short ? sw.short.effect : 1;
                      return { short: { kind: 'stompToggle', effect } as Action, long: NO_ACTION };
                    }),
                  })
                }
              >
                Make every switch tap-to-toggle
              </button>
              <button
                onClick={() =>
                  setCfg({
                    ...cfg,
                    switches: cfg.switches.map((sw, idx) => {
                      const effect = 'effect' in sw.short ? sw.short.effect : idx + 1;
                      return { short: { kind: 'stompOn', effect } as Action, long: { kind: 'stompOff', effect } as Action };
                    }),
                  })
                }
              >
                Make every switch tap = ON, hold = OFF
              </button>
              <span className="dim">
                Toggle switches alternate Bank A (ON) and Bank B (OFF) on each tap, so Hold is not used while Toggle is active.
              </span>
            </div>
          )}

          <div className="switch-grid">
            {cfg.switches.map((s, i) => (
              <div className="switch-card" key={i}>
                <h3>Switch {SW[i]}</h3>
                <h4>Tap</h4>
                <ActionEditor value={s.short} onChange={(a) => setSwitch(i, 'short', a)} />
                <h4>Hold</h4>
                {s.short.kind === 'stompToggle' ? (
                  <p className="dim">Used for OFF state when Tap is Toggle.</p>
                ) : (
                  <ActionEditor value={s.long} onChange={(a) => setSwitch(i, 'long', a)} allowToggle={false} />
                )}
              </div>
            ))}
          </div>

          {plan.warnings.length > 0 && (
            <ul className="warnings">
              {plan.warnings.map((w) => (
                <li key={w}>⚠ {w}</li>
              ))}
            </ul>
          )}

          <div className="row">
            <button className="primary" onClick={configure} disabled={busy || !connected}>⚙ Configure Chocolate Plus</button>
            <button onClick={() => setCfg(mode === 'stomp' ? stompModeTemplate() : presetModeTemplate())} disabled={busy}>Reset this mode</button>
          </div>
        </section>
      )}

      {mode === 'discovery' && (
        <section>
          <p className="intro">
            These tests find out what <b>your</b> Chocolate Plus can do. Each one writes a test setting to <b>Switch A</b>. Press Switch A and read what it sends. They change only the Chocolate Plus, never the Zoom pedal. Click <b>Configure Chocolate Plus</b> on the other tabs afterwards to put your real settings back.
          </p>
          <div className="exp">
            <h3>Test 1 · Which setting sends a Program Change?</h3>
            <p>Writes entry type <input type="number" min={0} max={15} value={expType} onChange={(e) => setExpType(num(e.target.value, 0, 15))} /> to Switch A with the number 5. If pressing A sends “Program Change 5” (or 4 or 6), this type is the right one. Try types 0, 2, 3, 4… until you see it.</p>
            <button onClick={() => runExperiment({ kind: 'pc', param: expType })} disabled={busy || !connected}>Write test to Switch A</button>
            {detectedPc !== null && exp?.kind === 'pc' && (
              <p className="found">
                ✓ Switch A sent Program Change {detectedPc}.{' '}
                <button onClick={() => { setLearned({ ...learned, pcEntryType: exp.param, pcValueOffset: detectedPc - 5 }); setResult({ ok: true, text: `Saved: type ${exp.param} sends Program Change (offset ${detectedPc - 5}). The Presets tab can now use “Go to patch”.` }); }}>Save this</button>
              </p>
            )}
            {learned.pcEntryType !== null && <p className="saved">Saved: entry type {learned.pcEntryType}, offset {learned.pcValueOffset}.</p>}
          </div>

          <div className="exp">
            <h3>Test 2 · Verify which step mode toggles on/off</h3>
            <p>Writes switch step mode <input type="number" min={0} max={15} value={expMode} onChange={(e) => setExpMode(num(e.target.value, 0, 15))} /> to Switch A, with CC 24 = 127 in Bank A and CC 24 = 0 in Bank B. Press A several times: if each press sends <i>one</i> message and the value alternates 127 / 0, this mode toggles (default is 1).</p>
            <button onClick={() => runExperiment({ kind: 'toggle', param: expMode })} disabled={busy || !connected || finder !== null}>Write test to Switch A</button>{' '}
            <button className="primary" onClick={startFinder} disabled={busy || !connected || finder !== null}>🔍 Find it automatically</button>
            {finder !== null && (
              <p className="found">
                Testing step mode {finder}: press <b>Switch A only</b> three times, one press at a time (B, C and D are ignored). Switch A presses so far: <b>{Math.min(aPressCount, 3)} / 3</b>. It moves on by itself.{' '}
                <button onClick={() => setFinder(null)}>Stop</button>
              </p>
            )}
            {detectedToggle && exp?.kind === 'toggle' && (
              <p className="found">
                ✓ Alternates on each press.{' '}
                <button onClick={() => { setLearned({ ...learned, toggleStepMode: exp.param }); setResult({ ok: true, text: `Saved: step mode ${exp.param} toggles. The Stomp tab's “Toggle effect” now works.` }); }}>Save this</button>
              </p>
            )}
            {learned.toggleStepMode !== null && <p className="saved">Saved: toggle step mode {learned.toggleStepMode}.</p>}
          </div>

          <div className="exp">
            <h3>Test 3 · Other operating modes (information only)</h3>
            <p>Switches the whole controller to operating mode <input type="number" min={0} max={7} value={expOp} onChange={(e) => setExpOp(num(e.target.value, 0, 7))} />. Press any switch and see what it sends. Nothing is saved from this test.</p>
            <button onClick={() => runExperiment({ kind: 'opmode', param: expOp })} disabled={busy || !connected}>Switch to this mode</button>
          </div>

          <h4>What the switch sent (one line per press)</h4>
          <ul className="presses">
            {pressSummary.length === 0 && <li className="dim">Nothing yet.</li>}
            {pressSummary.map((t, i) => (
              <li key={i}>Press {i + 1}: {t}</li>
            ))}
          </ul>
        </section>
      )}

      {progress && (
        <div className="progress">
          <div className="bar"><div style={{ width: `${(progress.current / progress.total) * 100}%` }} /></div>
          <span>{progress.message} ({progress.current}/{progress.total})</span>
        </div>
      )}
      {result && <div className={`result ${result.ok ? 'ok' : 'bad'}`}>{result.text}</div>}

      {mode !== 'discovery' && <FootswitchTest cfg={cfg} learned={learned} events={events} connected={connected} onUseExpressionCc={(cc) => setCfg({ ...cfg, expressionCc: cc })} />}

      <section className="monitor">
        <h3>Raw monitor · every message the Chocolate Plus sends</h3>
        <ul>
          {log.length === 0 && <li className="dim">Press a switch or move the expression pedal…</li>}
          {log.map((l) => (
            <li key={l.id}>{l.text}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
