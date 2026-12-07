import {
  ENTRY_TYPE_CC,
  STEP_MODE_SHORT_LONG,
  STEP_MODE_TOGGLE,
  SlotEntry,
  buildWrite,
  clearSlot,
  slotAddr,
  switchModeAddr,
  writeSlot,
} from './chocolate';

export type Action =
  | { kind: 'none' }
  | { kind: 'cc'; cc: number; value: number }
  | { kind: 'patchPrev' }
  | { kind: 'patchNext' }
  | { kind: 'pc'; patch: number }
  | { kind: 'stompOn'; effect: number }
  | { kind: 'stompOff'; effect: number }
  | { kind: 'stompToggle'; effect: number };

export interface SwitchConfig {
  short: Action;
  long: Action;
}

export interface ControllerConfig {
  channel: number; // 1..16
  /** CC the expression pedal sends, or null to leave the TRS jack settings alone. */
  expressionCc: number | null;
  /** Flip Chocolate Plus expression polarity (addr 23642: 0 = normal, 1 = reversed heel/toe). */
  expressionInverted?: boolean;
  /** MS-50G "PC START NO." setting: with 1, PC 1 = patch 1; with 0, PC 0 = patch 1. */
  pcStartNo: 0 | 1;
  switches: SwitchConfig[];
}

/** Facts only the Discovery tab can establish on a real Chocolate Plus. */
export interface Learned {
  /** Slot entry type byte that makes the Chocolate Plus send Program Change. */
  pcEntryType: number | null;
  /** value the Chocolate Plus sends minus the value we wrote, for that entry type. */
  pcValueOffset: number;
  /** Switch step-mode byte under which consecutive taps alternate between Bank A and Bank B (defaults to 1). */
  toggleStepMode: number | null;
}

export const EMPTY_LEARNED: Learned = { pcEntryType: null, pcValueOffset: 0, toggleStepMode: null };

export const NO_ACTION: Action = { kind: 'none' };

/** CC the MIDISTOMP firmware uses for effect `n` (1..6) on/off: 14, 24, ... 64. */
export function stompCc(effect: number): number {
  return Math.max(1, Math.min(6, Math.round(effect))) * 10 + 4;
}

export function actionLabel(a: Action): string {
  switch (a.kind) {
    case 'none': return 'Does nothing';
    case 'cc': return `CC ${a.cc} = ${a.value}`;
    case 'patchPrev': return 'Previous patch (CC 80)';
    case 'patchNext': return 'Next patch (CC 81)';
    case 'pc': return `Go to patch ${a.patch} (Program Change)`;
    case 'stompOn': return `Effect ${a.effect} ON (CC ${stompCc(a.effect)} = 127)`;
    case 'stompOff': return `Effect ${a.effect} OFF (CC ${stompCc(a.effect)} = 0)`;
    case 'stompToggle': return `Effect ${a.effect} on/off toggle (CC ${stompCc(a.effect)})`;
  }
}

/** Preset-mode starting point: A-D = patches, hold A/B = previous/next patch. */
export function presetModeTemplate(first = 1): ControllerConfig {
  return {
    channel: 1,
    expressionCc: null,
    pcStartNo: 1,
    switches: [
      { short: { kind: 'pc', patch: first }, long: { kind: 'patchPrev' } },
      { short: { kind: 'pc', patch: first + 1 }, long: { kind: 'patchNext' } },
      { short: { kind: 'pc', patch: first + 2 }, long: NO_ACTION },
      { short: { kind: 'pc', patch: first + 3 }, long: NO_ACTION },
    ],
  };
}

/** Stomp-mode starting point: A-D switch effects 1-4 on (tap) and off (hold). */
export function stompModeTemplate(): ControllerConfig {
  return {
    channel: 1,
    expressionCc: null,
    pcStartNo: 1,
    switches: [1, 2, 3, 4].map((n) => ({
      short: { kind: 'stompOn', effect: n } as Action,
      long: { kind: 'stompOff', effect: n } as Action,
    })),
  };
}

export interface SlotPlan {
  entries: SlotEntry[];
  warning?: string;
}

/** Turns one action into list entries; returns a warning (and no entries) if it cannot be sent yet. */
export function actionToEntries(a: Action, cfg: ControllerConfig, learned: Learned): SlotPlan {
  const cc = (n: number, v: number): SlotEntry => ({ type: ENTRY_TYPE_CC, d1: n & 0x7f, d2: v & 0x7f });
  switch (a.kind) {
    case 'none': return { entries: [] };
    case 'cc': return { entries: [cc(a.cc, a.value)] };
    case 'patchPrev': return { entries: [cc(80, 127)] };
    case 'patchNext': return { entries: [cc(81, 127)] };
    case 'stompOn': return { entries: [cc(stompCc(a.effect), 127)] };
    case 'stompOff': return { entries: [cc(stompCc(a.effect), 0)] };
    case 'stompToggle':
      // Only valid in the step mode found by Discovery; the switch-level code handles it.
      return { entries: [cc(stompCc(a.effect), 127), cc(stompCc(a.effect), 0)] };
    case 'pc': {
      if (learned.pcEntryType === null) {
        return { entries: [], warning: `Patch ${a.patch}: Program Change not verified yet. Run the Discovery tab first.` };
      }
      // PC number the pedal must receive: PC START NO. = 1 -> PC n = patch n; = 0 -> PC n-1 = patch n.
      const pcNumber = a.patch - (cfg.pcStartNo === 0 ? 1 : 0);
      // The value we write into the entry may differ from what the controller sends (0/1-based fields).
      const sent = Math.max(0, Math.min(127, pcNumber - learned.pcValueOffset));
      return { entries: [{ type: learned.pcEntryType, d1: sent, d2: 0 }] };
    }
  }
}

export interface BuildResult {
  packets: Uint8Array[];
  warnings: string[];
}

interface EffectiveSwitch {
  stepMode: number;
  bankA: Action;
  bankB: Action;
  warnings: string[];
}

/** Resolves step mode and Bank A / Bank B actions (2-bank toggle uses Bank A for ON and Bank B for OFF). */
function effectiveSwitch(sw: number, cfg: ControllerConfig, learned: Learned): EffectiveSwitch {
  const { short, long } = cfg.switches[sw];
  const warnings: string[] = [];

  if (short.kind === 'stompToggle') {
    if (long.kind !== 'none') {
      warnings.push(`Switch ${'ABCD'[sw]}: Hold action is ignored when Tap is set to toggle (Chocolate Plus uses Bank B for OFF).`);
    }
    return {
      stepMode: learned.toggleStepMode ?? STEP_MODE_TOGGLE,
      bankA: { kind: 'stompOn', effect: short.effect },
      bankB: { kind: 'stompOff', effect: short.effect },
      warnings,
    };
  }

  let resolvedLong = long;
  if (long.kind === 'stompToggle') {
    warnings.push(`Switch ${'ABCD'[sw]}: Toggle only works on Tap; Hold will turn Effect ${long.effect} ON instead.`);
    resolvedLong = { kind: 'stompOn', effect: long.effect };
  }

  return {
    stepMode: STEP_MODE_SHORT_LONG,
    bankA: short,
    bankB: resolvedLong,
    warnings,
  };
}

export interface Expectation {
  switchIndex: number;
  gesture: 'tap' | 'hold';
  label: string;
  /** true when `msg` is one of the messages this gesture should send */
  matches: (msg: Uint8Array) => boolean;
}

export function expectedMessages(cfg: ControllerConfig, learned: Learned): Expectation[] {
  const ch0 = Math.max(0, Math.min(15, cfg.channel - 1));
  const out: Expectation[] = [];
  for (let sw = 0; sw < 4; sw++) {
    const rawShort = cfg.switches[sw].short;
    const eff = effectiveSwitch(sw, cfg, learned);
    const pairs: ReadonlyArray<readonly ['tap' | 'hold', Action]> =
      rawShort.kind === 'stompToggle'
        ? [['tap', rawShort]]
        : [
            ['tap', eff.bankA],
            ['hold', eff.bankB],
          ];
    for (const [gesture, action] of pairs) {
      const entries = actionToEntries(action, cfg, learned).entries;
      if (entries.length === 0) continue;
      out.push({
        switchIndex: sw,
        gesture,
        label: actionLabel(action),
        matches: (m) =>
          entries.some((e) =>
            e.type === ENTRY_TYPE_CC
              ? m[0] === (0xb0 | ch0) && m[1] === e.d1 && m[2] === e.d2
              : m[0] === (0xc0 | ch0) && m[1] === e.d1 + learned.pcValueOffset
          ),
      });
    }
  }
  return out;
}

export function buildConfigPackets(cfg: ControllerConfig, learned: Learned): BuildResult {
  const ch0 = Math.max(0, Math.min(15, cfg.channel - 1));
  const warnings: string[] = [];
  const out: Uint8Array[] = [];

  out.push(buildWrite(0, 0x03)); // Advanced Custom
  if (cfg.expressionCc !== null) {
    out.push(buildWrite(1, 0x00)); // TRS jack = expression pedal
    out.push(buildWrite(4, cfg.expressionCc & 0x7f));
    out.push(buildWrite(23642, cfg.expressionInverted ? 0x01 : 0x00));
  }
  out.push(buildWrite(2, ch0));
  out.push(buildWrite(3, 0x01));

  for (let sw = 0; sw < 4; sw++) {
    const eff = effectiveSwitch(sw, cfg, learned);
    warnings.push(...eff.warnings);
    out.push(buildWrite(switchModeAddr(sw), eff.stepMode));

    const sp = actionToEntries(eff.bankA, cfg, learned);
    if (sp.warning) warnings.push(`Switch ${'ABCD'[sw]} tap: ${sp.warning}`);
    sp.entries.forEach((e, i) => writeSlot(out, slotAddr(sw, 0, i, 0), ch0, e));
    clearSlot(out, slotAddr(sw, 0, sp.entries.length, 0));

    const lp = actionToEntries(eff.bankB, cfg, learned);
    if (lp.warning) warnings.push(`Switch ${'ABCD'[sw]} hold: ${lp.warning}`);
    lp.entries.forEach((e, i) => writeSlot(out, slotAddr(sw, 1, i, 0), ch0, e));
    clearSlot(out, slotAddr(sw, 1, lp.entries.length, 0));
  }

  out.push(buildWrite(23639, 0x00));
  out.push(buildWrite(23640, 0x00));
  return { packets: out, warnings };
}

/**
 * What the VP-1 (expression pedal on the Chocolate Plus PEDAL jack) is for. The Chocolate Plus only
 * sends a MIDI CC number; which knob that CC moves is decided by the receiving software or pedal
 * (Zoom Stage Deck's "VP-1 Pedal…" dialog assigns it to any effect parameter, volume, wah or pitch).
 */
export interface ExpressionUse {
  id: 'volume' | 'expression' | 'foot' | 'custom';
  label: string;
  cc: number | null;
  help: string;
}

export const EXPRESSION_USES: ExpressionUse[] = [
  { id: 'volume', label: 'Volume', cc: 7, help: 'Standard MIDI volume CC. Assign it to a Level knob.' },
  { id: 'expression', label: 'Wah / pitch / filter sweep', cc: 11, help: 'Standard MIDI expression CC. Assign it to a wah frequency, pitch or filter knob.' },
  { id: 'foot', label: 'Any effect knob (foot controller)', cc: 4, help: 'Standard foot-controller CC. Assign it to any effect parameter.' },
  { id: 'custom', label: 'Custom CC…', cc: null, help: 'Type any CC number your software or pedal expects.' },
];

export function expressionUseFor(cc: number | null): ExpressionUse['id'] {
  const hit = EXPRESSION_USES.find((u) => u.cc !== null && u.cc === cc);
  return hit ? hit.id : 'custom';
}

/** Returns a message if the expression CC would collide with a CC one of the footswitches sends. */
export function expressionConflict(cfg: ControllerConfig, learned: Learned): string | null {
  if (cfg.expressionCc === null) return null;
  for (let sw = 0; sw < 4; sw++) {
    for (const action of [cfg.switches[sw].short, cfg.switches[sw].long]) {
      const hit = actionToEntries(action, cfg, learned).entries.some(
        (e) => e.type === ENTRY_TYPE_CC && e.d1 === cfg.expressionCc
      );
      if (hit) {
        return `CC ${cfg.expressionCc} is already sent by Switch ${'ABCD'[sw]}. Pick a different CC for the VP-1 so the two do not trigger each other.`;
      }
    }
  }
  return null;
}
