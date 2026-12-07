import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ControllerConfig, Learned, expectedMessages } from './config';
import { describeMessage } from './midi';

export interface MidiEvent {
  id: number;
  data: Uint8Array;
}

interface Props {
  cfg: ControllerConfig;
  learned: Learned;
  events: MidiEvent[]; // newest first
  connected: boolean;
  /** Called when the user accepts the CC the pedal was actually seen sending. */
  onUseExpressionCc?: (cc: number) => void;
}

const SW = ['A', 'B', 'C', 'D'];

/** Live check: does every tap and hold send what the current setup says it should? */
export const FootswitchTest: React.FC<Props> = ({ cfg, learned, events, connected, onUseExpressionCc }) => {
  const expectations = useMemo(() => expectedMessages(cfg, learned), [cfg, learned]);
  const [seen, setSeen] = useState<Record<string, boolean>>({});
  const [flash, setFlash] = useState<string | null>(null);
  const [lines, setLines] = useState<Array<{ id: number; ok: boolean; text: string }>>([]);
  const [expr, setExpr] = useState<number | null>(null);
  const [range, setRange] = useState<[number, number]>([127, 0]);
  const lastId = useRef(events[0]?.id ?? -1);
  // CC numbers that streamed many different values but match no switch: that is a pedal sweep.
  const sweeps = useRef<Record<number, Set<number>>>({});
  const [sweepCc, setSweepCc] = useState<number | null>(null);

  // Starting over whenever the setup changes
  useEffect(() => {
    setSeen({});
    setLines([]);
    setExpr(null);
    setRange([127, 0]);
    sweeps.current = {};
    setSweepCc(null);
  }, [expectations]);

  useEffect(() => {
    const fresh = events.filter((e) => e.id > lastId.current).reverse();
    if (fresh.length === 0) return;
    lastId.current = events[0].id;
    for (const ev of fresh) {
      const d = ev.data;
      const isExpr =
        cfg.expressionCc !== null && (d[0] & 0xf0) === 0xb0 && d[1] === cfg.expressionCc;
      if (isExpr) {
        setExpr(d[2]);
        setRange(([lo, hi]) => [Math.min(lo, d[2]), Math.max(hi, d[2])]);
        continue;
      }
      const hit = expectations.find((x) => x.matches(d));
      if (!hit && (d[0] & 0xf0) === 0xb0) {
        const set = (sweeps.current[d[1]] ||= new Set<number>());
        set.add(d[2]);
        if (set.size >= 4) setSweepCc(d[1]);
      }
      if (hit) {
        const key = `${hit.switchIndex}-${hit.gesture}`;
        setSeen((p) => ({ ...p, [key]: true }));
        setFlash(key);
        setTimeout(() => setFlash((f) => (f === key ? null : f)), 400);
      }
      setLines((p) =>
        [
          {
            id: ev.id,
            ok: Boolean(hit),
            text: hit
              ? `Switch ${SW[hit.switchIndex]} ${hit.gesture === 'tap' ? 'tap' : 'hold'} → ${hit.label}`
              : `Unexpected: ${describeMessage(d)}`,
          },
          ...p,
        ].slice(0, 12)
      );
    }
  }, [events, expectations, cfg.expressionCc]);

  const cells = [0, 1, 2, 3].map((sw) => ({
    sw,
    tap: expectations.find((x) => x.switchIndex === sw && x.gesture === 'tap'),
    hold: expectations.find((x) => x.switchIndex === sw && x.gesture === 'hold'),
  }));
  const total = expectations.length;
  const done = expectations.filter((x) => seen[`${x.switchIndex}-${x.gesture}`]).length;

  return (
    <section className="fst">
      <h3>🦶 Footswitch test</h3>
      <p className="intro">
        {connected
          ? 'Tap and hold every switch. Each one should turn green and name the action you set. “Unexpected” means that switch did not take the settings: click Configure Chocolate Plus and test again.'
          : 'Connect the Chocolate Plus first.'}
      </p>
      <div className="fst-grid">
        {cells.map((c) => (
          <div className="fst-sw" key={c.sw}>
            <div className="fst-name">{SW[c.sw]}</div>
            {(['tap', 'hold'] as const).map((g) => {
              const ex = g === 'tap' ? c.tap : c.hold;
              const key = `${c.sw}-${g}`;
              return (
                <div
                  key={g}
                  className={`fst-cell ${!ex ? 'none' : seen[key] ? 'seen' : ''} ${flash === key ? 'flash' : ''}`}
                  data-testid={`fst-${SW[c.sw]}-${g}`}
                >
                  <b>{g === 'tap' ? 'Tap' : 'Hold'}</b>
                  <span>{ex ? (seen[key] ? 'OK ✓' : ex.label) : 'not set'}</span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <p className="fst-count">{total === 0 ? 'No actions are set.' : `${done} of ${total} checked${done === total ? ' ✓ all good' : ''}`}</p>

      {sweepCc !== null && sweepCc !== cfg.expressionCc && (
        <div className="fst-expr" data-testid="fst-sweep">
          <div>
            🎚 The pedal is sending <b>CC {sweepCc}</b> (a heel-to-toe sweep)
            {cfg.expressionCc !== null ? `, not CC ${cfg.expressionCc}` : ''}. Your Chocolate Plus uses this CC for the pedal jack.{' '}
            {onUseExpressionCc && (
              <button onClick={() => { onUseExpressionCc(sweepCc); setSweepCc(null); sweeps.current = {}; }}>
                Use CC {sweepCc} for the VP-1
              </button>
            )}
          </div>
        </div>
      )}

      {cfg.expressionCc !== null && (
        <div className="fst-expr" data-testid="fst-expr">
          <div>
            Expression pedal on CC {cfg.expressionCc} (heel to toe):{' '}
            <b>{expr === null ? 'not seen yet' : `${expr} / 127`}</b>
            {expr !== null && (
              <span className={range[1] - range[0] > 100 ? 'good' : 'warn'}>
                {' '}· range {range[0]}–{range[1]}
                {range[1] - range[0] > 100 ? ' ✓ full sweep' : ' (sweep to both ends)'}
              </span>
            )}
          </div>
          <div className="bar"><div style={{ width: `${((expr ?? 0) / 127) * 100}%` }} /></div>
        </div>
      )}

      <ul className="fst-log">
        {lines.length === 0 && <li className="dim">Waiting for a footswitch press…</li>}
        {lines.map((l) => (
          <li key={l.id} className={l.ok ? 'good' : 'warn'}>
            {l.ok ? '✓' : '⚠'} {l.text}
          </li>
        ))}
      </ul>
      <button onClick={() => { setSeen({}); setLines([]); }}>Clear test</button>
    </section>
  );
};
