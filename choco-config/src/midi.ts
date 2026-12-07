import { buildDiscoverySysex, decodeAddr, describeAddr } from './chocolate';

type Port = {
  id: string;
  name?: string | null;
  state?: string;
  open?: () => Promise<unknown>;
  send?: (d: number[] | Uint8Array) => void;
  onmidimessage: ((ev: { data: Uint8Array }) => void) | null;
};

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function looksLikeChocolate(label: string): boolean {
  return label.includes('sinco') || label.includes('footctrl') || label.includes('chocolate') || label.includes('m-vave');
}

export function describeMessage(d: Uint8Array): string {
  const type = d[0] & 0xf0;
  const ch = (d[0] & 0x0f) + 1;
  if (type === 0xb0) return `Control Change ${d[1]} = ${d[2]} (channel ${ch})`;
  if (type === 0xc0) return `Program Change ${d[1]} (channel ${ch})`;
  if (type === 0x90) return `Note On ${d[1]} velocity ${d[2]} (channel ${ch})`;
  if (type === 0x80) return `Note Off ${d[1]} (channel ${ch})`;
  if (d[0] === 0xf0) return `SysEx ${Array.from(d.slice(0, 8)).map((b) => b.toString(16).padStart(2, '0')).join(' ')}…`;
  return Array.from(d).map((b) => b.toString(16).padStart(2, '0')).join(' ');
}

export interface Progress {
  current: number;
  total: number;
  message: string;
}

export class ChocolateLink {
  private out: Port | null = null;
  private inp: Port | null = null;
  private acks = 0;
  private rxCount = 0;
  private lastRx = 'none';
  private waiters = new Set<() => void>();
  public onMessage: (d: Uint8Array) => void = () => {};
  public onChange: () => void = () => {};

  get connected(): boolean {
    return Boolean(this.out);
  }
  get canVerify(): boolean {
    return Boolean(this.inp);
  }
  get diagnostics(): string {
    return `replies: ${this.rxCount}, ACKs: ${this.acks}, last: ${this.lastRx}`;
  }

  async connect(): Promise<{ ok: boolean; message: string }> {
    const nav = navigator as unknown as {
      requestMIDIAccess?: (o: { sysex: boolean }) => Promise<{
        inputs: Map<string, Port>;
        outputs: Map<string, Port>;
      }>;
    };
    if (!nav.requestMIDIAccess) return { ok: false, message: 'This browser has no WebMIDI. Use Chrome or Edge.' };
    let access;
    try {
      access = await nav.requestMIDIAccess({ sysex: true });
    } catch (e) {
      return { ok: false, message: `MIDI access was refused (${(e as Error).message}). Allow MIDI/SysEx for this page.` };
    }
    this.release();
    const genericOut: Port[] = [];
    const genericIn: Port[] = [];
    for (const o of access.outputs.values()) {
      if (o.state === 'disconnected') continue;
      const l = String(o.name || '').toLowerCase();
      if (looksLikeChocolate(l)) this.out = o;
      else if (l.includes('usb midi')) genericOut.push(o);
    }
    for (const i of access.inputs.values()) {
      if (i.state === 'disconnected') continue;
      const l = String(i.name || '').toLowerCase();
      if (looksLikeChocolate(l)) this.inp = i;
      else if (l.includes('usb midi')) genericIn.push(i);
    }
    if (!this.out && genericOut.length && genericIn.length) {
      for (const ic of genericIn) {
        try {
          await ic.open?.();
        } catch {
          /* ignore */
        }
      }
      for (const cand of genericOut) {
        try {
          await cand.open?.();
        } catch {
          /* ignore */
        }
        let found: Port | null = null;
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, 250);
          for (const ic of genericIn) {
            ic.onmidimessage = (ev) => {
              const d = ev.data;
              if (d.length >= 5 && d[0] === 0xf0 && d[1] === 0 && d[2] === 0x32 && d[3] === 0x45 && d[4] === 0x58) {
                found = ic;
                clearTimeout(timer);
                resolve();
              }
            };
          }
          try {
            cand.send?.(buildDiscoverySysex());
          } catch {
            clearTimeout(timer);
            resolve();
          }
        });
        for (const ic of genericIn) if (ic !== found) ic.onmidimessage = null;
        if (found) {
          this.out = cand;
          this.inp = found;
          break;
        }
      }
    }
    if (!this.out) {
      return { ok: false, message: 'Chocolate Plus not found. Plug it in by USB, set its side switch to U, close other MIDI programs, and try again.' };
    }
    try {
      await this.inp?.open?.();
    } catch {
      /* ignore */
    }
    if (this.inp) {
      this.inp.onmidimessage = (ev) => this.handle(ev.data);
    }
    try {
      await this.out.open?.();
      this.out.send?.(buildDiscoverySysex());
    } catch {
      /* ignore */
    }
    (access as unknown as { onstatechange: ((ev: { port?: Port & { state?: string } }) => void) | null }).onstatechange = (ev) => {
      const p = ev.port;
      if (p && (p as { state?: string }).state === 'disconnected' && (p.id === this.out?.id || p.id === this.inp?.id)) {
        this.release();
        this.onChange();
      }
    };
    this.onChange();
    return {
      ok: true,
      message: this.inp
        ? 'Chocolate Plus connected.'
        : 'Chocolate Plus connected, but its input port was not found, so writes cannot be confirmed.',
    };
  }

  private release(): void {
    if (this.inp) this.inp.onmidimessage = null;
    this.out = null;
    this.inp = null;
  }

  private handle(d: Uint8Array): void {
    this.rxCount++;
    const head = Array.from(d.slice(0, 8))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join(' ');
    this.lastRx = `len=${d.length} [${head}]`;
    if (d.length >= 4 && d[0] === 0xf0 && d[1] === 0x00 && d[2] === 0x32 && d[3] === 0x01) {
      this.acks++;
      for (const w of Array.from(this.waiters)) w();
      return;
    }
    this.onMessage(new Uint8Array(d));
  }

  private waitAck(baseline: number, ms: number): Promise<boolean> {
    if (this.acks > baseline) return Promise.resolve(true);
    return new Promise((resolve) => {
      const wake = () => {
        if (this.acks > baseline) {
          clearTimeout(timer);
          this.waiters.delete(wake);
          resolve(true);
        }
      };
      const timer = setTimeout(() => {
        this.waiters.delete(wake);
        resolve(this.acks > baseline);
      }, ms);
      this.waiters.add(wake);
    });
  }

  /** Sends every write and waits for the controller's confirmation of each one (3 tries). */
  async send(packets: Uint8Array[], onProgress: (p: Progress) => void): Promise<{ ok: boolean; failed: string[]; error?: string }> {
    if (!this.out) return { ok: false, failed: ['not connected'] };
    try {
      await this.out.open?.();
    } catch {
      /* ignore if already open */
    }
    const failed: string[] = [];
    for (let i = 0; i < packets.length; i++) {
      const label = describeAddr(decodeAddr(packets[i]));
      onProgress({ current: i + 1, total: packets.length, message: `Writing ${label}…` });
      try {
        if (!this.inp) {
          this.out.send?.(packets[i]);
          await sleep(40);
          continue;
        }
        let acked = false;
        for (let attempt = 0; attempt < 3 && !acked; attempt++) {
          const base = this.acks;
          this.out.send?.(packets[i]);
          acked = await this.waitAck(base, 400 * (attempt + 1));
          if (!acked) {
            await sleep(250);
            acked = this.acks > base;
          }
        }
        if (!acked && !failed.includes(label)) failed.push(label);
        await sleep(10);
      } catch (err) {
        this.release();
        this.onChange();
        return { ok: false, failed: [label], error: (err as Error).message };
      }
    }
    return { ok: failed.length === 0, failed };
  }
}
