# Chocolate Plus Configurator — User Manual & Tutorial

Plain-English guide. No MIDI knowledge needed.

---

## 1. What is this?

A small app that sets what your **M-Vave Chocolate Plus** footswitches do when they talk to your **Zoom MS-50G**. You pick the actions, click one button, and the Chocolate Plus is programmed. It also has a live **Footswitch test** to prove each switch does what you chose.

**It does not change your Zoom pedal.** It only changes the Chocolate Plus. (To edit tones and sync rigs, use Scene Studio instead.)

**Two ways to set up your footswitch:**
- **1 · Presets:** tap A–D to jump between patches. Hold A / B for previous / next patch.
- **2 · Stomp on/off:** each switch turns one effect in the patch on or off.

> **Heads up:** this overwrites the settings inside your Chocolate Plus. If you also use Scene Studio, click **Program Chocolate Plus** there afterwards to get your scene switching back. Whichever app you ran last wins.

---

## 2. What you need

- Zoom MS-50G running **MIDISTOMP** firmware (your Scene Studio firmware also works)
- M-Vave Chocolate Plus and a USB-C **data** cable
- A Windows computer with **Chrome or Edge**, and **Node.js 18+** installed
- On the MS-50G: **MIDI menu → CC RECEIVE = ON** (and **PC RECEIVE = ON** if you want to jump to patch numbers). MIDI CHANNEL = OMNI, or the same channel you choose in the app.

---

## 3. Start the app (first time)

1. **Unzip** `chocolate-plus-configurator.zip` (right-click → Extract All).
2. Open the folder and double-click **`Start-Chocolate-Configurator.bat`**.
3. A black window appears. The first time, it installs what it needs (takes a minute or two). **Keep this window open the whole time you use the app.**
4. After a few seconds your browser opens the app. If you see "refused to connect", wait a few seconds and press **F5**.

Next time, just double-click the same file.

---

## 4. Connect the Chocolate Plus

1. Plug the Chocolate Plus into the computer by USB.
2. Set its **side switch to U**.
3. Click **Connect** (top right). The badge turns green: "● Chocolate Plus connected".

If it isn't found: close other programs that use MIDI (Zoom Effect Manager, CubeSuite, other browser tabs of this app), try another USB port or cable, then click **Connect** again. Windows lets only one program use the Chocolate Plus at a time.

---

## 5. Tutorial A — Presets mode

**Goal:** tap A–D to go to patches 1–4, hold A for previous patch and B for next patch.

1. Click the **1 · Presets** tab.
2. Each switch card has **Tap** and **Hold** boxes. Pick an action from each drop-down:
   - **Go to patch number…** then type the patch (1–50)
   - **Previous patch / Next patch**
   - **Does nothing**
3. Leave **MIDI channel** at 1 unless you changed it on the pedal. Leave **PC START NO.** at 1 unless you changed it on the pedal.
4. Click **⚙ Configure Chocolate Plus** and wait for the green message: "The Chocolate Plus confirmed every setting."
5. Scroll to **Footswitch test** and press every switch (see section 7).

> **"Go to patch number" needs a one-time check first.** Until you run Discovery Test 1 (section 8), the app warns "Program Change not verified yet" and sends nothing for those taps. Previous / next patch works right away.

---

## 6. Tutorial B — Stomp on/off mode

**Goal:** tap each switch to turn one effect on, hold to turn it off.

1. Click the **2 · Stomp on/off** tab.
2. For each switch, choose:
   - **Turn effect ON** and pick **Effect 1–6**
   - **Turn effect OFF** and pick **Effect 1–6**
   - **Toggle effect on/off** (alternates ON and OFF on each short tap using step mode 1; Hold is disabled while Toggle is active)
3. **"Effect 1–6" means the position in the patch:** effect 1 is the first effect in the chain on the pedal's screen, effect 2 the second, and so on. It is the same for every patch, so the same switch controls whatever sits in that position.
4. Click **⚙ Configure Chocolate Plus**, then check with the **Footswitch test**.

*Behind the scenes:* effect 1–6 use CC 14, 24, 34, 44, 54, 64. A value of 0–63 is off and 64–127 is on.

---

## 7. The Footswitch test

It sits under the switch settings.

- Each switch shows a **Tap** box and a **Hold** box with the action you set.
- Press a switch. If it sends the right message, the box flashes and turns green with **OK ✓**.
- The counter shows progress, for example "5 of 8 checked ✓ all good".
- **⚠ Unexpected** means the switch sent something other than what you set. Click **Configure Chocolate Plus** again and retest.
- **VP-1 / expression pedal:** in the **VP-1 expression pedal** card tick the box, choose what you will assign it to (Volume = CC 7, Wah/pitch/filter = CC 11, any knob = CC 4, or a custom CC) and Configure. The Chocolate Plus only sends the CC; in Zoom Stage Deck open **VP-1 Pedal…**, press Learn and assign it to the knob you want. The card warns if the CC clashes with one a footswitch sends. In the test, sweep the pedal heel to toe. The bar should move 0–127 and say "full sweep ✓".
- **Clear test** resets the checkmarks. Changing any setting also resets them.
- The **Raw monitor** at the bottom lists every message the Chocolate Plus sends, for troubleshooting.

---

## 8. Discovery tab (do once, if you want patch numbers or a true toggle)

Two things depend on your exact Chocolate Plus, so the app tests them on your unit. Each test writes a test setting to **Switch A** only. Nothing is changed on the Zoom pedal.

### Test 1 — Which setting sends a Program Change?
1. Open **Discovery (test)**.
2. In Test 1, leave the type on **2** and click **Write test to Switch A**.
3. Press **Switch A**. Look at "What the switch sent".
4. If it shows **Program Change 4 / 5 / 6**, a **Save this** button appears. Click it.
5. If nothing shows or it shows something else, change the type number (0, 3, 4, 5…) and repeat.
6. Go back to **1 · Presets** and click **Configure Chocolate Plus**. "Go to patch number" now works.

### Test 2 — Verify which step mode toggles on/off
1. In Test 2, leave the mode on **1** and click **Write test to Switch A**.
2. Press **Switch A** several times.
3. If each press sends **one** message and the value alternates 127, 0, 127, 0…, a **Save this** button appears. Click it.
4. If your unit uses a different mode number, change the mode number (0, 2, 3…) or click **Find it automatically**.
5. Back in **Stomp on/off**, choose **Toggle effect on/off** and Configure.

### Test 3 — Other operating modes
Information only. It switches the whole controller to another mode so you can see what it sends. Nothing is saved. Click **Configure Chocolate Plus** on a mode tab afterwards to restore your settings.

**After any Discovery test, always click Configure Chocolate Plus on a mode tab** to put your real settings back.

---

## 9. Other settings

- **MIDI channel (1–16):** must match the pedal's MIDI CHANNEL, or the pedal must be on OMNI.
- **PC START NO.:** matches the same setting in the pedal's MIDI menu. Factory default is 1.
- **Custom CC…:** sends any CC and value you type. Use this for the tuner (CC 74 = 127, put it on **Hold**) and tap tempo (CC 82 = 127) **only if your pedal runs the Scene Studio firmware**. The plain MIDISTOMP firmware has no tuner or tap-tempo message.
- **Reset this mode:** puts the current tab back to its starting layout.
- Your choices are remembered in this browser, so they are there next time.

---

## 10. Troubleshooting

| Problem | What to do |
|---|---|
| Browser says **"refused to connect"** | The black window must stay open. Wait a few seconds and press F5. If the black window shows an error or closed, send it to your helper. |
| Black window says Node.js is not installed | Install Node.js from nodejs.org, then run the `.bat` again. |
| **Connect** can't find the Chocolate Plus | USB data cable, side switch on **U**, close other MIDI programs and extra tabs, try another USB port, click Connect again. |
| Red message: **"did not confirm … setting(s)"** | Unplug the Chocolate Plus USB, check side switch on U, replug, click **Connect**, then **Configure** again. |
| Footswitch test shows **Unexpected** | Click **Configure Chocolate Plus** and test again. Check the channel number matches what you configured. |
| A switch box never turns green | Press it harder or longer for **Hold**. Make sure its action isn't "Does nothing". Reconfigure. |
| Switches test OK but the **Zoom pedal does nothing** | On the pedal check **CC RECEIVE = ON**, **MIDI CHANNEL** (OMNI or matching), and **PC RECEIVE = ON** for patch numbers. Make sure the Chocolate Plus reaches the pedal (wired USB host, or MIDI-B in Host Mode). |
| **Go to patch** does nothing on the pedal | Some pedals ignore Program Change over USB. Use previous / next patch instead. |
| Expression works backwards (heel is loud, toe is quiet) | Tick **Reverse heel / toe** in the VP-1 card and click **Configure Chocolate Plus** (or flip the VP-1's own mode/polarity switch). Also check the VP-1's side minimum-volume knob if toe doesn't go all the way down. |
| Expression bar doesn't move | Use a **stereo TRS** cable (two black rings), expression pedal OUTPUT to the Chocolate Plus PEDAL jack, tick the expression box, Configure, then sweep. Try flipping the pedal's own mode switch. |
| "Program Change not verified yet" warning | Run Discovery Test 1 (section 8), or use previous / next patch. |
| My Scene Studio switching stopped working | You ran the configurator last. Open Scene Studio and click **Program Chocolate Plus**. |

---

## 11. Quick reference — what each action sends

| Action | MIDI message |
|---|---|
| Effect 1–6 ON | CC 14 / 24 / 34 / 44 / 54 / 64 = 127 |
| Effect 1–6 OFF | same CC = 0 |
| Previous patch | CC 80 = 127 |
| Next patch | CC 81 = 127 |
| Go to patch N | Program Change (after Discovery Test 1) |
| Tuner (Scene Studio firmware only) | CC 74 = 127 |
| Tap tempo (Scene Studio firmware only) | CC 82 = 127 |
