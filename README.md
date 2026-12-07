# Chocolate Plus Configurator for Zoom MS-50G

A browser-based WebMIDI configurator for programming the **M-Vave Chocolate Plus** MIDI foot controller to operate a **Zoom MS-50G** running **MIDISTOMP** (or Scene Studio) firmware.

Choose what each footswitch and optional expression pedal should send, write the configuration directly to the Chocolate Plus over USB WebMIDI, and verify every tap, hold, and sweep in the built-in live **Footswitch test**—without modifying your Zoom pedal or needing Scene Studio open.

> **Full user manual & troubleshooting:** See [`choco-config/docs/MANUAL.md`](choco-config/docs/MANUAL.md) or [`Chocolate-Plus-Configurator-Manual.pdf`](Chocolate-Plus-Configurator-Manual.pdf).

---

## Features

- **1 · Presets mode** — Configure switches **A–D** to jump to patch numbers (`1–50` via Program Change after one-time Discovery verification) and hold **A / B** to step **Previous patch** (`CC 80`) / **Next patch** (`CC 81`). Supports matching the MS-50G's **PC START NO.** (`1` or `0`).
- **2 · Stomp on/off mode** — Map switches **A–D** to effect slots **1–6** along the patch (`CC 14, 24, 34, 44, 54, 64`):
  - **Toggle effect on/off**: Each short tap alternates ON (`127`) and OFF (`0`) using step mode `1` (Bank A / Bank B).
  - **Tap = ON / Hold = OFF**: Assign independent tap and hold actions per switch, or use one-click buttons to switch all four footswitches between toggle and tap/hold layouts.
  - **Custom CC**: Send any MIDI CC (`0–127`) and value (`0–127`).
- **VP-1 Expression Pedal (`PEDAL` jack)** — Enable TRS expression pedal output with presets for Volume (`CC 7`), Wah / pitch / filter sweep (`CC 11`), Foot controller (`CC 4`), or a custom CC, plus **Reverse heel / toe** polarity flipping and automatic footswitch CC collision warnings.
- **Live Footswitch Test & Raw Monitor** — Real-time test grid that marks each Tap and Hold green (`OK ✓`) as matching MIDI messages arrive, tracks expression pedal sweep (`0–127`), flags unexpected messages, and logs raw incoming MIDI events.
- **Discovery (test) tab** — Probes your specific Chocolate Plus unit to learn which slot entry type sends **Program Change** and verifies or auto-detects which step mode alternates Bank A/B on consecutive presses.
- **Persistent Settings** — Mode configurations and learned hardware parameters are saved in browser `localStorage`.

---

## Requirements

- **Pedal**: Zoom MS-50G running **MIDISTOMP** firmware (or Scene Studio firmware) with:
  - `MIDI → CC RECEIVE = ON`
  - `MIDI → PC RECEIVE = ON` (if using *Go to patch number*)
  - `MIDI → MIDI CHANNEL = OMNI` (or matching the channel selected in the app)
- **Controller**: M-Vave Chocolate Plus connected via a **USB-C data cable** with its **side switch set to `U`**.
- **Computer & Browser**: **Node.js 18+** and **Google Chrome** or **Microsoft Edge** (WebMIDI with SysEx support).
- **Exclusive MIDI access**: Close other MIDI applications (Zoom Effect Manager, CubeSuite, other browser tabs using the device) before connecting.

---

## Quick Start

### Windows (One-Click Launcher)

1. Clone or download this repository.
2. Open the [`choco-config/`](choco-config) folder and double-click **`Start-Chocolate-Configurator.bat`**.
   - On first run, it runs `npm install` automatically. Keep the console window open while using the app.
3. Wait a few seconds for your browser to open `http://127.0.0.1:5174` (press **F5** if the dev server is still starting).
4. Plug in the Chocolate Plus (side switch on **`U`**) and click **Connect**.

### Command Line (Any OS with Node.js 18+)

```bash
cd choco-config
npm install
npm run dev
```

Open `http://127.0.0.1:5174` in **Chrome** or **Edge**, then click **Connect**.

---

## MIDI Quick Reference

| Action | MIDI Message | Notes |
|---|---|---|
| Effect 1–6 ON | `CC 14 / 24 / 34 / 44 / 54 / 64 = 127` | Slot position in the MS-50G patch |
| Effect 1–6 OFF | `CC 14 / 24 / 34 / 44 / 54 / 64 = 0` | Slot position in the MS-50G patch |
| Previous patch | `CC 80 = 127` | Works immediately |
| Next patch | `CC 81 = 127` | Works immediately |
| Go to patch `N` | `Program Change` | Requires Discovery Test 1; some MS-50G units ignore PC over USB |
| Tuner | `CC 74 = 127` | Custom CC — Scene Studio firmware only |
| Tap tempo | `CC 82 = 127` | Custom CC — Scene Studio firmware only |

> **Note:** Writing a configuration overwrites the Chocolate Plus internal settings (Advanced Custom `09 49` SysEx format). If you also use Scene Studio, re-program the Chocolate Plus from Scene Studio when switching back.

---

## Repository Structure

```text
.
├── Chocolate-Plus-Configurator-Manual.pdf   # Printable PDF user manual
└── choco-config/                            # React + TypeScript + Vite WebMIDI app
    ├── Start-Chocolate-Configurator.bat     # Windows one-click install & launch script
    ├── README.md                            # App quick notes
    ├── docs/
    │   └── MANUAL.md                        # Full plain-English manual & troubleshooting
    ├── package.json
    └── src/
        ├── App.tsx                          # Main UI (Presets, Stomp, Discovery, Raw monitor)
        ├── FootswitchTest.tsx               # Live switch & expression pedal verification UI
        ├── chocolate.ts                     # M-Vave Chocolate Plus 09 49 SysEx encoder & address map
        ├── config.ts                        # Action mapping, packet builder, expectations, VP-1 checks
        ├── midi.ts                          # WebMIDI connection, discovery SysEx, ACK verification
        └── __tests__/
            ├── config.test.ts               # Unit tests for SysEx encoding & config generation
            └── midi.test.ts                 # Unit tests for ChocolateLink WebMIDI handling
```

---

## Development & Tests

From `choco-config/`:

```bash
npm run dev     # Start local Vite dev server at http://127.0.0.1:5174
npm run build   # Type-check with TypeScript and build production bundle
npm test        # Run Vitest unit tests
```
