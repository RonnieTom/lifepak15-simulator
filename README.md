# LIFEPAK 15 Monitor/Defibrillator Interactive Web Simulator

An interactive, educational web training simulator modeled after the **Physio-Control / Stryker LIFEPAK 15 (V4+)** Monitor/Defibrillator.

> **Educational Disclaimer:** This project is strictly for educational, simulation, and training purposes. It is **NOT** a medical device, is not affiliated with or endorsed by Stryker Corporation or Physio-Control, Inc., and must never be used for real patient diagnosis or treatment.

## Key Features

- **Authentic LIFEPAK 15 Front Panel & Non-Touchscreen LCD**
  - High-resolution faceplate with photo-mapped physical buttons, LED lenses, and bottom-right **SPEED DIAL** rotary encoder (scroll or drag to rotate, click center to press; keyboard arrows + `Enter` + `Esc` also supported).
  - Exact 1:1 boot screen, color monitor layout, pure Black & White **SunVue™** daylight mode with zero-flash switching, unified 2-column menus with right-side expanding dropdowns, charging progress bar, armed shock screen, and momentary shock delivery blackout.
  - Pure-vector manual Zoom (`75%–240%`) and drag-to-pan on blank areas.
  - Bilingual **Chinese / English (`中文` / `EN`)** interface & screen menus.
- **Physiologically Coupled Multi-Parameter Simulation**
  - 25 cardiac rhythms (NSR, Brady, Tachy, AFib, AFlutter, SVT, VT, Torsades, VF, Fine VF, Asystole, PEA, Mobitz I/II, Complete Heart Block, STEMI, Hyperkalemia, Hypothermia J-waves, WPW, Pericarditis, etc.) with Respiratory Sinus Arrhythmia (RSA), beat-to-beat HRV, and ~140ms pulse transit time (PTT) coupling.
  - Manual Defibrillation (2–360 J, 25 energy levels, internal paddles 50 J cap), SYNC Cardioversion (with R-on-T trap), AED Mode (SAS / cprMAX), Transcutaneous Pacer (40–170 ppm, 0–200 mA, 4:1 Pause), 12-Lead ECG with University of Glasgow style interpretation & wireless Transmit, NIBP, EtCO2 + 30s Apnea alarm, Invasive Pressures (IP1/IP2 + Zero), Masimo Rainbow (SpO2 / SpCO / SpMet), Temperature, CPR Metronome (30:2 / 15:2 / 10:1), User Test (10 J), Setup (`0000`), and Service (`5433`).
- **Realistic 100mm Thermal Strip Printer**
  - Slow constant-speed `25 mm/s` thermal paper extrusion directly out of the front printer slot, authentic red millimeter ECG grid with top/bottom white margins, 12-second continuous strip viewer, and PNG strip export.
- **Instructor Console, 10 Clinical Scenarios & Audio/Hardware QA Bench**
  - Switch seamlessly between **Practice (自由练习)**, **Clinical Scenarios (临床考核)**, and **QA Bench (硬件检测)**.

## Local Development

```bash
npm install
npm run dev
```

## Production Build

```bash
npm run build
```
