# Chocolate Plus Configurator (for Zoom MS-50G running MIDISTOMP)

A small, separate app. Plug in the M-Vave Chocolate Plus, click **Connect**, choose what each footswitch does, click **Configure**. It does not touch your Zoom pedal and does not need Scene Studio.

📖 **Full user manual and tutorial: [`docs/MANUAL.md`](docs/MANUAL.md)**

## Start it
1. Install Node.js 18+ once.
2. Double-click `Start-Chocolate-Configurator.bat` (first run installs what it needs). Use Chrome or Edge.
3. Plug in the Chocolate Plus by USB, **side switch on U**, and click **Connect**.

## The two modes
**1 · Presets** — Tap A–D to go to a patch number. Hold A / B for previous / next patch (works today). *"Go to patch number" needs the Discovery tab first* (see below).

**2 · Stomp on/off** — Each switch controls one effect slot (1–6, counted along the patch). Use **Toggle effect on/off** (alternates ON and OFF on each short tap using step mode 1), or tap = ON / hold = OFF.

Effect slots use the MIDISTOMP firmware's CCs: effect 1 = CC 14, 2 = 24, 3 = 34, 4 = 44, 5 = 54, 6 = 64 (0–63 off, 64–127 on). Previous/next patch are CC 80 / CC 81.

## Footswitch test
Under the switch settings there is a live test. Tap and hold each switch: each cell turns green and names the action you set, and anything else shows as "Unexpected". If an expression pedal is enabled, a bar shows its position and the range you swept.

## Discovery tab (do this once)
Two things depend on your exact Chocolate Plus and aren't known in advance:
- **Which setting makes it send a Program Change** (for "Go to patch number"). Run Test 1: write a type, press Switch A, and if it shows a Program Change, click **Save this**.
- **Which switch mode alternates on / off on each press** (for a real toggle). Run Test 2 the same way.

After either test, go back to a mode tab and click **Configure Chocolate Plus** to restore your real settings.

## Notes
- Your pedal must have **CC RECEIVE** on (and **PC RECEIVE** on for patch numbers). Earlier tests on one MS-50G showed it ignoring Program Change sent over USB, so "Go to patch number" may not work on every pedal even once the controller sends it. If it doesn't, use previous/next patch.
- The tuner and tap tempo have no CC in the plain MIDISTOMP firmware, so they are not offered.
- If Configure says the Chocolate Plus "did not confirm", unplug its USB, side switch on U, replug, click Connect, try again.
- Your settings are remembered in the browser.
