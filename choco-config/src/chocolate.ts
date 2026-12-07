/** Low-level M-Vave Chocolate Plus `09 49` config writes (same verified format Scene Studio uses). */

export const ADV_CUSTOM_START = 93;
export const ADV_CUSTOM_BLOCK = 417;
export const ENTRY_TYPE_CC = 0x01;
export const STEP_MODE_TOGGLE = 0x01;
export const STEP_MODE_SHORT_LONG = 0x04;

export function buildDiscoverySysex(): Uint8Array {
  return new Uint8Array([0xf0, 0x00, 0x32, 0x45, 0x00, 0x00, 0x00, 0x40, 0x7f, 0xf7]);
}

/** Address of byte `field` of list slot `slot` in bank `bank` (0 = Bank A / short tap, 1 = Bank B / long hold or toggle OFF) of switch `sw` (page 0). */
export function slotAddr(sw: number, bank: 0 | 1, slot: number, field: number): number {
  return ADV_CUSTOM_START + sw * ADV_CUSTOM_BLOCK + 1 + bank * 80 + slot * 5 + field;
}

export function switchModeAddr(sw: number): number {
  return ADV_CUSTOM_START + sw * ADV_CUSTOM_BLOCK;
}

export function buildWrite(blobAddr: number, value: number): Uint8Array {
  const a0 = blobAddr & 0x7f;
  const a1 = (blobAddr >>> 7) & 0x7f;
  const a2 = (blobAddr >>> 14) & 0x7f;
  const val7 = value & 0x7f;
  const D = [0x00, 0x32, 0x09, 0x49, 0x00, 0x00, 0x00, 0x02, a0, a1, a2, 0x00, 0x10, 0x00, 0x00, 0x00, val7];
  let s8 = 0;
  for (let g = 4; g + 4 <= 16; g += 4) {
    const w = (D[g] & 0x7f) | ((D[g + 1] & 0x7f) << 7) | ((D[g + 2] & 0x7f) << 14) | ((D[g + 3] & 0x7f) << 21);
    s8 += (w & 0xff) + ((w >>> 8) & 0xff) + ((w >>> 16) & 0xff) + ((w >>> 24) & 0xff);
  }
  s8 += val7;
  const v = ((0x4a - s8) & 0xff) << 1;
  return new Uint8Array([0xf0, ...D, v & 0x7f, (v >>> 7) & 0x7f, 0xf7]);
}

export function decodeAddr(pkt: Uint8Array): number {
  return (pkt[9] & 0x7f) | ((pkt[10] & 0x7f) << 7) | ((pkt[11] & 0x7f) << 14);
}

export interface SlotEntry {
  type: number;
  d1: number;
  d2: number;
}

/** A slot must be marked in-use FIRST or the Chocolate Plus ignores the other fields. */
export function writeSlot(out: Uint8Array[], base: number, ch0: number, e: SlotEntry): void {
  out.push(buildWrite(base + 0, 1));
  out.push(buildWrite(base + 1, ch0));
  out.push(buildWrite(base + 2, e.type));
  out.push(buildWrite(base + 3, e.d1));
  out.push(buildWrite(base + 4, e.d2));
}

export function clearSlot(out: Uint8Array[], base: number): void {
  for (let f = 1; f <= 4; f++) out.push(buildWrite(base + f, 0));
  out.push(buildWrite(base + 0, 0));
}

const SW = ['A', 'B', 'C', 'D'];

export function describeAddr(addr: number): string {
  const globals: Record<number, string> = {
    0: 'Operating Mode',
    1: 'Expression Jack Mode',
    2: 'MIDI Channel',
    3: 'Expression Latch',
    4: 'Expression CC',
    23639: 'Bank Count',
    23640: 'Active Page',
    23642: 'Expression Polarity',
  };
  if (globals[addr]) return globals[addr];
  const rel = addr - ADV_CUSTOM_START;
  if (rel >= 0 && rel < ADV_CUSTOM_BLOCK * 4) {
    const sw = Math.floor(rel / ADV_CUSTOM_BLOCK);
    const off = rel % ADV_CUSTOM_BLOCK;
    if (off === 0) return `Switch ${SW[sw]} step mode`;
    const l = off - 1;
    const bank = l < 80 ? 'short press' : 'long press';
    return `Switch ${SW[sw]} ${bank} slot ${Math.floor((l % 80) / 5) + 1}`;
  }
  return `address ${addr}`;
}
