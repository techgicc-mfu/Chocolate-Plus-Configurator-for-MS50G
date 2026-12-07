import { describe, expect, it } from 'vitest';
import { STEP_MODE_TOGGLE, buildWrite, decodeAddr, slotAddr, switchModeAddr } from '../chocolate';
import { EMPTY_LEARNED, buildConfigPackets, presetModeTemplate, stompCc, stompModeTemplate } from '../config';

const writes = (pk: Uint8Array[]) => pk.map((p) => ({ addr: decodeAddr(p), val: p[17] }));

// Reference bytes produced by Scene Studio's hardware-verified encoder.
const REFERENCE: Record<string, number[]> = {"0:3": [240, 0, 50, 9, 73, 0, 0, 0, 2, 0, 0, 0, 0, 16, 0, 0, 0, 3, 110, 3, 247], "93:4": [240, 0, 50, 9, 73, 0, 0, 0, 2, 93, 0, 0, 0, 16, 0, 0, 0, 4, 50, 2, 247], "178:15": [240, 0, 50, 9, 73, 0, 0, 0, 2, 50, 1, 0, 0, 16, 0, 0, 0, 15, 114, 0, 247], "510:127": [240, 0, 50, 9, 73, 0, 0, 0, 2, 126, 3, 0, 0, 16, 0, 0, 0, 127, 120, 1, 247], "23639:0": [240, 0, 50, 9, 73, 0, 0, 0, 2, 87, 56, 1, 0, 16, 0, 0, 0, 0, 14, 1, 247]};

describe('chocolate writes', () => {
  it('matches the verified Scene Studio encoder byte for byte', () => {
    for (const [key, bytes] of Object.entries(REFERENCE)) {
      const [a, v] = key.split(':').map(Number);
      expect(Array.from(buildWrite(a, v))).toEqual(bytes);
    }
  });
});

describe('stomp mode', () => {
  it('uses MIDISTOMP effect CCs 14..64', () => {
    expect([1, 2, 3, 4, 5, 6].map(stompCc)).toEqual([14, 24, 34, 44, 54, 64]);
  });

  it('tap = ON (127), hold = OFF (0) for the assigned slot', () => {
    const cfg = stompModeTemplate();
    cfg.switches[2] = { short: { kind: 'stompOn', effect: 5 }, long: { kind: 'stompOff', effect: 5 } };
    const w = writes(buildConfigPackets(cfg, EMPTY_LEARNED).packets);
    const find = (addr: number) => w.filter((x) => x.addr === addr).pop()?.val;
    expect(find(slotAddr(2, 0, 0, 3))).toBe(54);
    expect(find(slotAddr(2, 0, 0, 4))).toBe(127);
    expect(find(slotAddr(2, 1, 0, 3))).toBe(54);
    expect(find(slotAddr(2, 1, 0, 4))).toBe(0);
  });

  it('uses STEP_MODE_TOGGLE (1) by default with Bank A = ON (127) and Bank B = OFF (0)', () => {
    const cfg = stompModeTemplate();
    cfg.switches[0] = { short: { kind: 'stompToggle', effect: 2 }, long: { kind: 'none' } };
    const r = buildConfigPackets(cfg, EMPTY_LEARNED);
    expect(r.warnings).toEqual([]);
    const w = writes(r.packets);
    const find = (addr: number) => w.filter((x) => x.addr === addr).pop()?.val;
    expect(find(switchModeAddr(0))).toBe(STEP_MODE_TOGGLE);
    expect(find(slotAddr(0, 0, 0, 3))).toBe(24);
    expect(find(slotAddr(0, 0, 0, 4))).toBe(127);
    expect(find(slotAddr(0, 0, 1, 0))).toBe(0); // Bank A slot 1 cleared
    expect(find(slotAddr(0, 1, 0, 3))).toBe(24);
    expect(find(slotAddr(0, 1, 0, 4))).toBe(0);
    expect(find(slotAddr(0, 1, 1, 0))).toBe(0); // Bank B slot 1 cleared
  });

  it('uses an overridden learned toggle step mode with Bank A = ON and Bank B = OFF', () => {
    const cfg = stompModeTemplate();
    cfg.switches[0] = { short: { kind: 'stompToggle', effect: 1 }, long: { kind: 'none' } };
    const w = writes(buildConfigPackets(cfg, { ...EMPTY_LEARNED, toggleStepMode: 3 }).packets);
    const find = (addr: number) => w.filter((x) => x.addr === addr).pop()?.val;
    expect(find(switchModeAddr(0))).toBe(3);
    expect(find(slotAddr(0, 0, 0, 4))).toBe(127);
    expect(find(slotAddr(0, 1, 0, 4))).toBe(0);
  });
});

describe('preset mode', () => {
  it('warns that Program Change is unverified and writes nothing for it', () => {
    const r = buildConfigPackets(presetModeTemplate(), EMPTY_LEARNED);
    expect(r.warnings.length).toBe(4);
    const w = writes(r.packets);
    expect(w.filter((x) => x.addr === slotAddr(0, 0, 0, 0)).pop()?.val).toBe(0); // slot stays unused
  });

  it('hold A / B step patches with CC 80 / 81', () => {
    const w = writes(buildConfigPackets(presetModeTemplate(), EMPTY_LEARNED).packets);
    expect(w.filter((x) => x.addr === slotAddr(0, 1, 0, 3)).pop()?.val).toBe(80);
    expect(w.filter((x) => x.addr === slotAddr(1, 1, 0, 3)).pop()?.val).toBe(81);
  });

  it('writes the learned Program Change entry type and number', () => {
    const w = writes(buildConfigPackets(presetModeTemplate(10), { pcEntryType: 3, pcValueOffset: 0, toggleStepMode: null }).packets);
    expect(w.filter((x) => x.addr === slotAddr(0, 0, 0, 2)).pop()?.val).toBe(3);
    expect(w.filter((x) => x.addr === slotAddr(0, 0, 0, 3)).pop()?.val).toBe(10);
    expect(w.filter((x) => x.addr === slotAddr(3, 0, 0, 3)).pop()?.val).toBe(13);
  });

  it('PC START NO. 0 shifts the number down by one', () => {
    const cfg = presetModeTemplate(1);
    cfg.pcStartNo = 0;
    const w = writes(buildConfigPackets(cfg, { pcEntryType: 3, pcValueOffset: 0, toggleStepMode: null }).packets);
    expect(w.filter((x) => x.addr === slotAddr(0, 0, 0, 3)).pop()?.val).toBe(0);
  });
});

import { expectedMessages } from '../config';

describe('footswitch expectations', () => {
  const cc = (n: number, v: number, ch = 0) => new Uint8Array([0xb0 | ch, n, v]);

  it('stomp tap/hold expect the effect CC with 127 / 0', () => {
    const ex = expectedMessages(stompModeTemplate(), EMPTY_LEARNED);
    const tapA = ex.find((x) => x.switchIndex === 0 && x.gesture === 'tap')!;
    const holdA = ex.find((x) => x.switchIndex === 0 && x.gesture === 'hold')!;
    expect(tapA.matches(cc(14, 127))).toBe(true);
    expect(tapA.matches(cc(14, 0))).toBe(false);
    expect(holdA.matches(cc(14, 0))).toBe(true);
    expect(ex.find((x) => x.switchIndex === 3 && x.gesture === 'tap')!.matches(cc(44, 127))).toBe(true);
  });

  it('respects the MIDI channel', () => {
    const cfg = stompModeTemplate();
    cfg.channel = 3;
    const tapA = expectedMessages(cfg, EMPTY_LEARNED).find((x) => x.switchIndex === 0 && x.gesture === 'tap')!;
    expect(tapA.matches(cc(14, 127, 2))).toBe(true);
    expect(tapA.matches(cc(14, 127, 0))).toBe(false);
  });

  it('toggle tap expects both 127 and 0 and omits hold', () => {
    const cfg = stompModeTemplate();
    cfg.switches[0] = { short: { kind: 'stompToggle', effect: 2 }, long: { kind: 'patchNext' } };
    const ex = expectedMessages(cfg, EMPTY_LEARNED).filter((x) => x.switchIndex === 0);
    expect(ex.length).toBe(1);
    expect(ex[0].gesture).toBe('tap');
    expect(ex[0].matches(cc(24, 127))).toBe(true);
    expect(ex[0].matches(cc(24, 0))).toBe(true);
    expect(ex[0].matches(cc(81, 127))).toBe(false);
  });

  it('presets: hold A expects CC 80, unset taps are left out until Program Change is learned', () => {
    const ex = expectedMessages(presetModeTemplate(), EMPTY_LEARNED);
    expect(ex.some((x) => x.switchIndex === 0 && x.gesture === 'tap')).toBe(false);
    expect(ex.find((x) => x.switchIndex === 0 && x.gesture === 'hold')!.matches(cc(80, 127))).toBe(true);
    const learned = { pcEntryType: 3, pcValueOffset: 0, toggleStepMode: null };
    const tapB = expectedMessages(presetModeTemplate(), learned).find((x) => x.switchIndex === 1 && x.gesture === 'tap')!;
    expect(tapB.matches(new Uint8Array([0xc0, 2]))).toBe(true);
  });
});

import { EXPRESSION_USES, expressionConflict, expressionUseFor } from '../config';

describe('VP-1 expression pedal', () => {
  it('maps common CCs to a named use and everything else to custom', () => {
    expect(expressionUseFor(7)).toBe('volume');
    expect(expressionUseFor(11)).toBe('expression');
    expect(expressionUseFor(4)).toBe('foot');
    expect(expressionUseFor(20)).toBe('custom');
    expect(expressionUseFor(null)).toBe('custom');
    expect(EXPRESSION_USES.filter((u) => u.cc !== null).length).toBe(3);
  });

  it('writes the chosen CC to the Expression CC address (4) and polarity to 23642', () => {
    const cfg = stompModeTemplate();
    cfg.expressionCc = 7;
    const w = writes(buildConfigPackets(cfg, EMPTY_LEARNED).packets);
    expect(w.filter((x) => x.addr === 4).pop()?.val).toBe(7);
    expect(w.filter((x) => x.addr === 1).pop()?.val).toBe(0);
    expect(w.filter((x) => x.addr === 23642).pop()?.val).toBe(0);

    cfg.expressionInverted = true;
    const wInv = writes(buildConfigPackets(cfg, EMPTY_LEARNED).packets);
    expect(wInv.filter((x) => x.addr === 23642).pop()?.val).toBe(1);
  });

  it('warns when the VP-1 CC collides with a switch CC, and not otherwise', () => {
    const cfg = stompModeTemplate(); // switches send CC 14, 24, 34, 44
    cfg.expressionCc = 24;
    expect(expressionConflict(cfg, EMPTY_LEARNED)).toMatch(/Switch B/);
    cfg.expressionCc = 11;
    expect(expressionConflict(cfg, EMPTY_LEARNED)).toBeNull();
    cfg.expressionCc = null;
    expect(expressionConflict(cfg, EMPTY_LEARNED)).toBeNull();
  });
});

describe('hold on a toggle switch', () => {
  it('warns and uses Bank B for OFF when Hold is set alongside a toggle tap', () => {
    const cfg = stompModeTemplate();
    cfg.switches[0] = { short: { kind: 'stompToggle', effect: 2 }, long: { kind: 'patchNext' } };
    const r = buildConfigPackets(cfg, EMPTY_LEARNED);
    expect(r.warnings.some((x) => x.includes('Hold action is ignored'))).toBe(true);
    const w = writes(r.packets);
    const find = (addr: number) => w.filter((x) => x.addr === addr).pop()?.val;
    expect(find(switchModeAddr(0))).toBe(STEP_MODE_TOGGLE);
    expect(find(slotAddr(0, 0, 0, 3))).toBe(24);
    expect(find(slotAddr(0, 0, 0, 4))).toBe(127);
    expect(find(slotAddr(0, 1, 0, 3))).toBe(24);
    expect(find(slotAddr(0, 1, 0, 4))).toBe(0);
  });
});
