import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildDiscoverySysex, buildWrite } from '../chocolate';
import { ChocolateLink } from '../midi';

describe('ChocolateLink', () => {
  const origNav = globalThis.navigator;

  afterEach(() => {
    Object.defineProperty(globalThis, 'navigator', { value: origNav, configurable: true });
  });

  it('opens both input and output ports and sends discovery sysex on connect', async () => {
    const outOpen = vi.fn().mockResolvedValue(undefined);
    const inpOpen = vi.fn().mockResolvedValue(undefined);
    const sent: number[][] = [];
    const outPort = { id: 'out-1', name: 'FootCtrlPlus', state: 'connected', open: outOpen, send: (d: Uint8Array) => sent.push(Array.from(d)), onmidimessage: null };
    const inpPort = { id: 'in-1', name: 'FootCtrlPlus', state: 'connected', open: inpOpen, onmidimessage: null };

    Object.defineProperty(globalThis, 'navigator', {
      value: {
        requestMIDIAccess: async () => ({
          outputs: new Map([['out-1', outPort]]),
          inputs: new Map([['in-1', inpPort]]),
        }),
      },
      configurable: true,
    });

    const link = new ChocolateLink();
    const res = await link.connect();
    expect(res.ok).toBe(true);
    expect(inpOpen).toHaveBeenCalledTimes(1);
    expect(outOpen).toHaveBeenCalledTimes(1);
    expect(sent).toEqual([Array.from(buildDiscoverySysex())]);
  });

  it('reports send errors cleanly without throwing', async () => {
    const outPort = {
      id: 'out-1',
      name: 'Chocolate Plus',
      state: 'connected',
      open: async () => {},
      send: (d: Uint8Array) => {
        if (d[3] === 0x09) throw new Error('Port disconnected');
      },
      onmidimessage: null,
    };
    const inpPort = { id: 'in-1', name: 'Chocolate Plus', state: 'connected', open: async () => {}, onmidimessage: null };

    Object.defineProperty(globalThis, 'navigator', {
      value: {
        requestMIDIAccess: async () => ({
          outputs: new Map([['out-1', outPort]]),
          inputs: new Map([['in-1', inpPort]]),
        }),
      },
      configurable: true,
    });

    const link = new ChocolateLink();
    await link.connect();
    const res = await link.send([buildWrite(0, 3)], () => {});
    expect(res.ok).toBe(false);
    expect(res.error).toBe('Port disconnected');
    expect(link.connected).toBe(false);
  });
});
