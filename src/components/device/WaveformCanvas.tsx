import React, { useEffect, useRef } from 'react';
import { DeviceState, EcgLead, PatientState } from '../../types/lifepak';
import { RHYTHM_CATALOG } from '../../engine/constants';
import {
  sampleCapnogram,
  sampleEcgArtifact,
  sampleEcgWaveform,
  sampleInvasivePressure,
  samplePacedBeat,
  samplePlethWaveform,
} from '../../engine/ecgEngine';
import { getPacingStatus, isEcgSignalValid } from '../../engine/deviceEngine';

interface WaveformStripEngineProps {
  device: DeviceState;
  patient: PatientState;
  onRWaveDetected: (source: 'ecg' | 'pacer') => void;
  onPacerPulse: () => void;
  onSignalBarUpdate: (pct: number) => void;
  onLiveHrUpdate: (bpm: number | null) => void;
}

interface ColSample {
  valid: boolean;
  y: number; // 0..1 normalized vertical position (0=top, 1=bottom)
  dashed: boolean;
  filled: boolean;
  syncMarker: boolean;
  paceMarker: boolean;
}

/**
 * Fixed high-resolution sweep channel with per-column ring history.
 * - Fixed internal resolution (960 x 240) so Zoom/Pan NEVER clears or blurs traces.
 * - Instant zero-flash repaint when switching SunVue™ B&W <-> Full Color.
 * - Crisp thin 1:1 clinical stroke matching real LIFEPAK 15 LCD.
 */
class SweepChannel {
  static readonly INTERNAL_W = 960;
  static readonly INTERNAL_H = 240;

  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  col = 0; // floating horizontal column 0..INTERNAL_W
  lastIntCol = -1;
  lastY: number | null = null;
  history: ColSample[];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.canvas.width = SweepChannel.INTERNAL_W;
    this.canvas.height = SweepChannel.INTERNAL_H;
    this.ctx = canvas.getContext('2d')!;
    this.history = Array.from({ length: SweepChannel.INTERNAL_W }, () => ({
      valid: false,
      y: 0.54,
      dashed: false,
      filled: false,
      syncMarker: false,
      paceMarker: false,
    }));
  }

  clearAll() {
    this.ctx.clearRect(0, 0, SweepChannel.INTERNAL_W, SweepChannel.INTERNAL_H);
    for (let i = 0; i < this.history.length; i++) {
      this.history[i].valid = false;
      this.history[i].syncMarker = false;
      this.history[i].paceMarker = false;
    }
    this.col = 0;
    this.lastIntCol = -1;
    this.lastY = null;
  }

  /**
   * Instantaneously re-render the entire existing trace in a new color (ZERO flicker / ZERO reset!)
   */
  repaintHistory(color: string, syncColor: string, paceColor: string, lineWidth = 2.3) {
    const { ctx, history } = this;
    const W = SweepChannel.INTERNAL_W;
    const H = SweepChannel.INTERNAL_H;
    ctx.clearRect(0, 0, W, H);

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    let inPath = false;
    for (let x = 0; x < W; x++) {
      const s = history[x];
      if (!s.valid) {
        if (inPath) {
          ctx.stroke();
          inPath = false;
        }
        continue;
      }
      const py = s.y * H;

      if (s.dashed) {
        if (inPath) {
          ctx.stroke();
          inPath = false;
        }
        if (x % 26 < 10) {
          ctx.beginPath();
          ctx.moveTo(x, py);
          ctx.lineTo(x + 1, py);
          ctx.stroke();
        }
      } else if (s.filled) {
        if (inPath) {
          ctx.stroke();
          inPath = false;
        }
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.65;
        ctx.fillRect(x, py, 1.4, H - py);
        ctx.globalAlpha = 1;
        ctx.fillRect(x, py - 1, 1.4, 2.2);
      } else {
        if (!inPath) {
          ctx.beginPath();
          ctx.moveTo(x, py);
          inPath = true;
        } else {
          ctx.lineTo(x, py);
        }
      }
    }
    if (inPath) ctx.stroke();
    ctx.restore();

    // Re-draw markers
    for (let x = 0; x < W; x++) {
      const s = history[x];
      if (!s.valid) continue;
      if (s.syncMarker) this.drawSyncTriangle(x, syncColor);
      if (s.paceMarker) this.drawPaceLine(x, paceColor);
    }
  }

  private drawSyncTriangle(x: number, color: string) {
    const { ctx } = this;
    ctx.fillStyle = color;
    const sz = 9;
    ctx.beginPath();
    ctx.moveTo(x - sz, 4);
    ctx.lineTo(x + sz, 4);
    ctx.lineTo(x, 4 + sz * 1.5);
    ctx.closePath();
    ctx.fill();
  }

  private drawPaceLine(x: number, color: string) {
    const { ctx } = this;
    const H = SweepChannel.INTERNAL_H;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.0;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(x, 6);
    ctx.lineTo(x, H - 6);
    ctx.stroke();
    ctx.restore();
  }

  drawSubStep(
    dt: number,
    value: number,
    color: string,
    opts: {
      dashed?: boolean;
      filled?: boolean;
      sweepSec?: number;
      baselineY?: number;
      ampScale?: number;
      syncMarkerColor?: string;
      drawSyncMarker?: boolean;
      drawPaceMarker?: boolean;
      paceMarkerColor?: string;
      lineWidth?: number;
    } = {}
  ) {
    const { ctx } = this;
    const W = SweepChannel.INTERNAL_W;
    const H = SweepChannel.INTERNAL_H;
    const sweepSec = opts.sweepSec ?? 3.9;
    const dx = (W / sweepSec) * dt;
    const nextCol = this.col + dx;

    const baseline = opts.baselineY ?? 0.58;
    const amp = opts.ampScale ?? 0.36;

    const yNorm = opts.dashed
      ? opts.filled
        ? 0.96
        : baseline
      : opts.filled
      ? 0.96 - Math.max(0.01, Math.min(0.92, value)) * 0.84
      : Math.max(0.04, Math.min(0.96, baseline - value * amp));

    const py = yNorm * H;
    const eraseCols = 34;

    // Clear sweep-bar gap ahead of cursor
    const clearStart = Math.floor(nextCol);
    for (let i = 0; i < eraseCols; i++) {
      const idx = (clearStart + i) % W;
      this.history[idx].valid = false;
      this.history[idx].syncMarker = false;
      this.history[idx].paceMarker = false;
    }
    if (clearStart + eraseCols <= W) {
      ctx.clearRect(clearStart, 0, eraseCols, H);
    } else {
      ctx.clearRect(clearStart, 0, W - clearStart, H);
      ctx.clearRect(0, 0, (clearStart + eraseCols) - W, H);
    }

    if (nextCol >= W) {
      this.col = nextCol - W;
      this.lastIntCol = Math.floor(this.col);
      this.lastY = py;
      return;
    }

    const prevX = this.col;
    const prevY = this.lastY ?? py;
    const lw = opts.lineWidth ?? 2.3;

    // Record into ring history for every spanned integer pixel column
    const c0 = Math.max(0, Math.floor(prevX));
    const c1 = Math.min(W - 1, Math.floor(nextCol));
    for (let cx = c0; cx <= c1; cx++) {
      const t = c1 > c0 ? (cx - c0) / (c1 - c0) : 1;
      const interpY = (prevY + (py - prevY) * t) / H;
      const cell = this.history[cx];
      cell.valid = true;
      cell.y = interpY;
      cell.dashed = !!opts.dashed;
      cell.filled = !!opts.filled;
      if (cx === c1) {
        if (opts.drawSyncMarker) cell.syncMarker = true;
        if (opts.drawPaceMarker) cell.paceMarker = true;
      }
    }

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (opts.dashed) {
      if (Math.floor(nextCol) % 26 < 10) {
        ctx.beginPath();
        ctx.moveTo(prevX, py);
        ctx.lineTo(nextCol, py);
        ctx.stroke();
      }
    } else if (opts.filled) {
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.65;
      ctx.fillRect(prevX, py, Math.max(1.6, nextCol - prevX + 0.8), H - py);
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.moveTo(prevX, prevY);
      ctx.lineTo(nextCol, py);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(prevX, prevY);
      ctx.lineTo(nextCol, py);
      ctx.stroke();
    }
    ctx.restore();

    if (opts.drawSyncMarker) {
      this.drawSyncTriangle(nextCol, opts.syncMarkerColor ?? '#ffffff');
    }
    if (opts.drawPaceMarker) {
      this.drawPaceLine(nextCol, opts.paceMarkerColor ?? '#ffffff');
    }

    this.col = nextCol;
    this.lastIntCol = c1;
    this.lastY = py;
  }
}

export function useLifepakWaveforms(
  refs: {
    ch1: React.RefObject<HTMLCanvasElement | null>;
    ch2: React.RefObject<HTMLCanvasElement | null>;
    ch3: React.RefObject<HTMLCanvasElement | null>;
  },
  props: WaveformStripEngineProps
) {
  const deviceRef = useRef(props.device);
  const patientRef = useRef(props.patient);
  const cbRef = useRef({
    onRWaveDetected: props.onRWaveDetected,
    onPacerPulse: props.onPacerPulse,
    onSignalBarUpdate: props.onSignalBarUpdate,
    onLiveHrUpdate: props.onLiveHrUpdate,
  });

  deviceRef.current = props.device;
  patientRef.current = props.patient;
  cbRef.current = {
    onRWaveDetected: props.onRWaveDetected,
    onPacerPulse: props.onPacerPulse,
    onSignalBarUpdate: props.onSignalBarUpdate,
    onLiveHrUpdate: props.onLiveHrUpdate,
  };

  useEffect(() => {
    let s1: SweepChannel | null = null;
    let s2: SweepChannel | null = null;
    let s3: SweepChannel | null = null;

    let raf = 0;
    let prevTime = performance.now();
    let clockSec = 0;
    let ecgPhase = 0;
    let beatCount = 0;
    let pacePhase = 0;
    let respPhase = 0;
    let rrScale = 1; // beat-to-beat physiological HRV / AFib irregularity factor

    // Real Pulse Transit Time (PTT) queue: stores recent mechanical cardiac contractions (clockSec)
    // so SpO2 pleth & ART pressure waves rise ~180ms AFTER each actual perfusing QRS / captured pace!
    const pulseTriggerTimes: number[] = [];
    // Rolling R-R timestamps for true live HR calculation (just like a real monitor!)
    const rWaveTimestamps: number[] = [];
    let lastHrEmitSec = 0;
    let prevRhythm = patientRef.current.rhythm;

    let wasPowered = false;
    let prevSunVue = deviceRef.current.sunVue;
    let prevCh2 = deviceRef.current.channel2;
    let prevCh3 = deviceRef.current.channel3;

    const cascadeBuf: number[] = new Array(1150).fill(0);
    let cascadeIdx = 0;

    const ensureChannel = (
      current: SweepChannel | null,
      el: HTMLCanvasElement | null
    ): SweepChannel | null => {
      if (!el) return null;
      if (current && current.canvas === el) return current;
      return new SweepChannel(el);
    };

    const getPalette = (sunVue: boolean) =>
      sunVue
        ? {
            ecg: '#000000',
            ecg2: '#000000',
            pleth: '#000000',
            co2: '#000000',
            ip1: '#000000',
            ip2: '#000000',
            sync: '#000000',
            pace: '#000000',
          }
        : {
            ecg: '#72e03b',
            ecg2: '#72e03b',
            pleth: '#76c2ff',
            co2: '#f09b38',
            ip1: '#ffffff',
            ip2: '#d580ff',
            sync: '#ffffff',
            pace: '#ffffff',
          };

    const colorForSource = (src: DeviceState['channel2'], c: ReturnType<typeof getPalette>) => {
      if (src === 'spo2') return c.pleth;
      if (src === 'co2') return c.co2;
      if (src === 'ip1') return c.ip1;
      if (src === 'ip2') return c.ip2;
      return c.ecg;
    };

    const tick = (now: number) => {
      const frameDt = Math.min(0.05, Math.max(0.004, (now - prevTime) / 1000));
      prevTime = now;

      const d = deviceRef.current;
      const p = patientRef.current;

      s1 = ensureChannel(s1, refs.ch1.current);
      s2 = ensureChannel(s2, refs.ch2.current);
      s3 = ensureChannel(s3, refs.ch3.current);

      if (!d.powered || d.booting) {
        if (wasPowered) {
          s1?.clearAll();
          s2?.clearAll();
          s3?.clearAll();
          rWaveTimestamps.length = 0;
          pulseTriggerTimes.length = 0;
          cbRef.current.onSignalBarUpdate(0);
          cbRef.current.onLiveHrUpdate(null);
          wasPowered = false;
        }
        raf = requestAnimationFrame(tick);
        return;
      }

      const colors = getPalette(d.sunVue);

      if (!wasPowered) {
        s1?.clearAll();
        s2?.clearAll();
        s3?.clearAll();
        wasPowered = true;
        prevSunVue = d.sunVue;
      } else if (prevSunVue !== d.sunVue) {
        // ZERO-FLASH INSTANT COLOR/B&W REPAINT — NEVER CLEARS OR RESTARTS WAVEFORMS!
        prevSunVue = d.sunVue;
        s1?.repaintHistory(colors.ecg, colors.sync, colors.pace, 3.8);
        s2?.repaintHistory(colorForSource(d.channel2, colors), colors.sync, colors.pace, 3.7);
        s3?.repaintHistory(colorForSource(d.channel3, colors), colors.sync, colors.pace, 3.5);
      }

      if (prevCh2 !== d.channel2) {
        s2?.clearAll();
        prevCh2 = d.channel2;
      }
      if (prevCh3 !== d.channel3) {
        s3?.clearAll();
        prevCh3 = d.channel3;
      }

      if (prevRhythm !== p.rhythm) {
        prevRhythm = p.rhythm;
        rWaveTimestamps.length = 0;
      }

      const meta = RHYTHM_CATALOG[p.rhythm];
      const pace = getPacingStatus(d, p);
      const ecgOk = isEcgSignalValid(d, p);
      const baseHr = p.heartRate > 0 ? p.heartRate : meta.defaultHr;
      const rr = p.respRate > 0 && p.co2Morphology !== 'apnea' ? p.respRate : 0;

      // 4x sub-stepping (~240 Hz sampling) for crisp sharp QRS R-peaks & pacing spikes!
      const SUB_STEPS = 4;
      const subDt = frameDt / SUB_STEPS;
      let latestPlethVal = 0;

      for (let step = 0; step < SUB_STEPS; step++) {
        clockSec += subDt;

        // Advance respiratory phase
        if (rr > 0) {
          respPhase = (respPhase + subDt / (60 / rr)) % 1;
        }

        // Respiratory Sinus Arrhythmia (RSA) — physiological HR acceleration during inspiration!
        const rsaMod =
          !meta.irregular &&
          rr > 0 &&
          (p.rhythm === 'sinus' ||
            p.rhythm === 'sinus_bradycardia' ||
            p.rhythm === 'sinus_tachycardia' ||
            p.rhythm === 'stemi' ||
            p.rhythm === 'first_degree_block')
            ? 1 + 0.032 * Math.sin(respPhase * Math.PI * 2)
            : 1;

        const effHr = baseHr > 0 ? baseHr * rrScale * rsaMod : 0;

        const prevEcgPhase = ecgPhase;
        if (effHr > 0) {
          ecgPhase += subDt / (60 / effHr);
          if (ecgPhase >= 1) {
            ecgPhase %= 1;
            beatCount += 1;
            if (meta.irregular) {
              // Authentic irregularly irregular R-R intervals in Atrial Fibrillation
              rrScale = 0.66 + Math.random() * 0.72;
            } else {
              // Subtle realistic beat-to-beat physiological HRV (±1.8%)
              rrScale = 0.982 + Math.random() * 0.036;
            }
          }
        }

        const prevPacePhase = pacePhase;
        let paceSpikeTriggered = false;
        if (pace.deliveringPulses && pace.effectiveRate > 0) {
          pacePhase += subDt / (60 / pace.effectiveRate);
          if (pacePhase >= 1) pacePhase %= 1;
          if (prevPacePhase < 0.08 && pacePhase >= 0.08) {
            paceSpikeTriggered = true;
            cbRef.current.onPacerPulse();
          }
        } else {
          pacePhase = 0;
        }

        // Detect real R-waves & trigger physiological mechanical pulse transit (PTT)
        let rWaveNow = false;
        if (pace.captured) {
          if (prevPacePhase < 0.22 && pacePhase >= 0.22) {
            rWaveNow = true;
            rWaveTimestamps.push(clockSec);
            pulseTriggerTimes.push(clockSec);
            cbRef.current.onRWaveDetected('pacer');
          }
        } else if (meta.hasQrs && effHr > 0 && prevEcgPhase < 0.33 && ecgPhase >= 0.33) {
          const droppedMobitz =
            (p.rhythm === 'mobitz_1' && beatCount % 4 === 3) ||
            (p.rhythm === 'mobitz_2' && beatCount % 3 === 2);
          if (!droppedMobitz) {
            rWaveNow = true;
            rWaveTimestamps.push(clockSec);
            // ONLY perfusing rhythms produce a mechanical SpO2/ART pulse wave (PEA does NOT!)
            if (meta.perfusing) {
              pulseTriggerTimes.push(clockSec);
            }
            cbRef.current.onRWaveDetected('ecg');
          }
        }

        // Trim queues
        while (rWaveTimestamps.length > 7) rWaveTimestamps.shift();
        while (pulseTriggerTimes.length > 0 && clockSec - pulseTriggerTimes[0] > 1.8) {
          pulseTriggerTimes.shift();
        }

        // Subtle respiratory baseline sway on real skin electrodes
        const respWander = rr > 0 ? 0.022 * Math.sin(respPhase * Math.PI * 2) : 0;

        const computeEcg = (lead: EcgLead) => {
          const artifact = sampleEcgArtifact(p, clockSec, d.setup.acFilterHz);
          let base = 0;
          if (pace.deliveringPulses) {
            if (pace.captured) {
              base = samplePacedBeat(pacePhase, true, lead);
            } else {
              base =
                sampleEcgWaveform(p.rhythm, ecgPhase, clockSec, beatCount, lead, p.stemiLocation, p.temperature) +
                samplePacedBeat(pacePhase, false, lead);
            }
          } else {
            base = sampleEcgWaveform(p.rhythm, ecgPhase, clockSec, beatCount, lead, p.stemiLocation, p.temperature);
          }
          return (base + respWander + artifact) * d.ecgGain;
        };

        // CHANNEL 1: Primary ECG
        const ch1Val = ecgOk ? computeEcg(d.ecgLead) : 0;
        const delayedCascadeVal = cascadeBuf[cascadeIdx];
        cascadeBuf[cascadeIdx] = ch1Val;
        cascadeIdx = (cascadeIdx + 1) % cascadeBuf.length;

        s1?.drawSubStep(subDt, ch1Val, colors.ecg, {
          dashed: !ecgOk,
          sweepSec: 3.9,
          baselineY: 0.45,
          ampScale: 0.37,
          drawSyncMarker: d.syncEnabled && ecgOk && !pace.captured && rWaveNow,
          syncMarkerColor: colors.sync,
          drawPaceMarker: paceSpikeTriggered && ecgOk,
          paceMarkerColor: colors.pace,
          lineWidth: 3.8,
        });

        // Compute pulse-coupled Pleth & IP1 from actual recent mechanical heartbeats (with 170ms PTT delay!)
        const plethPerfusing = pace.captured || meta.perfusing;
        const plethSys = pace.captured ? Math.max(95, p.systolic + 25) : p.systolic;
        const expectedBeatDur = effHr > 15 ? 60 / effHr : 0.85;

        let plethVal = 0;
        if (p.connections.spo2Connected && plethPerfusing && pulseTriggerTimes.length > 0) {
          for (let i = 0; i < pulseTriggerTimes.length; i++) {
            const elapsed = clockSec - pulseTriggerTimes[i] - 0.14; // 140ms pulse transit time
            if (elapsed >= 0 && elapsed < expectedBeatDur * 1.15) {
              const localPhase = elapsed / Math.min(1.1, Math.max(0.38, expectedBeatDur));
              if (localPhase <= 1) {
                plethVal = Math.max(plethVal, samplePlethWaveform(localPhase, true, plethSys, true));
              }
            }
          }
        }
        latestPlethVal = plethVal;

        const co2Val = p.connections.co2Connected
          ? sampleCapnogram(respPhase, p.etco2, d.co2Scale, p.co2Morphology, rr)
          : 0;

        let ip1Phase = 0;
        let ip1HasBeat = false;
        if (pulseTriggerTimes.length > 0) {
          const lastBeat = pulseTriggerTimes[pulseTriggerTimes.length - 1];
          const el = clockSec - lastBeat - 0.08;
          if (el >= 0 && el < expectedBeatDur * 1.2) {
            ip1Phase = Math.min(1, el / Math.max(0.38, expectedBeatDur));
            ip1HasBeat = true;
          }
        }
        const ip1Val = p.connections.ip1Connected
          ? sampleInvasivePressure(
              ip1Phase,
              d.ip1Label,
              plethPerfusing && ip1HasBeat,
              p.ip1Sys,
              p.ip1Dia,
              Math.round((p.ip1Sys + 2 * p.ip1Dia) / 3)
            )
          : 0;
        const ip2Val = p.connections.ip2Connected
          ? sampleInvasivePressure(ecgPhase, d.ip2Label, plethPerfusing, 26, 10, p.ip2Mean)
          : 0;

        const drawAux = (
          sweep: SweepChannel | null,
          source: DeviceState['channel2'],
          secLead: EcgLead
        ) => {
          if (!sweep || source === 'off' || source === 'st_trend' || source === 'vital_trend') return;
          if (source === 'cascade') {
            sweep.drawSubStep(subDt, delayedCascadeVal, colors.ecg, {
              dashed: !ecgOk,
              sweepSec: 3.9,
              baselineY: 0.62,
              ampScale: 0.48,
              lineWidth: 3.6,
            });
          } else if (source === 'ecg_secondary') {
            const v = ecgOk ? computeEcg(secLead) : 0;
            sweep.drawSubStep(subDt, v, colors.ecg2, {
              dashed: !ecgOk,
              sweepSec: 3.9,
              baselineY: 0.62,
              ampScale: 0.48,
              lineWidth: 3.6,
            });
          } else if (source === 'spo2') {
            sweep.drawSubStep(subDt, plethVal, colors.pleth, {
              dashed: !p.connections.spo2Connected,
              sweepSec: 3.9,
              baselineY: 0.72,
              ampScale: 0.42,
              lineWidth: 3.7,
            });
          } else if (source === 'co2') {
            sweep.drawSubStep(subDt, co2Val, colors.co2, {
              dashed: !p.connections.co2Connected,
              filled: d.co2Filled,
              baselineY: 0.68,
              ampScale: 0.54,
              sweepSec: 8.6,
              lineWidth: 3.5,
            });
          } else if (source === 'ip1') {
            sweep.drawSubStep(subDt, ip1Val, colors.ip1, {
              dashed: !p.connections.ip1Connected,
              sweepSec: 3.9,
              baselineY: 0.88,
              ampScale: 0.76,
              lineWidth: 3.5,
            });
          } else if (source === 'ip2') {
            sweep.drawSubStep(subDt, ip2Val, colors.ip2, {
              dashed: !p.connections.ip2Connected,
              sweepSec: 3.9,
              baselineY: 0.88,
              ampScale: 0.76,
              lineWidth: 3.5,
            });
          }
        };

        drawAux(s2, d.channel2, d.channel2Lead);
        drawAux(s3, d.channel3, d.channel3Lead);
      }

      // Live vertical SpO2 perfusion index bar driven by real arterial pulse height
      cbRef.current.onSignalBarUpdate(
        p.connections.spo2Connected ? Math.max(0, Math.min(100, latestPlethVal * 108)) : 0
      );

      // Update live beat-to-beat measured HR every ~0.45s
      if (clockSec - lastHrEmitSec >= 0.45) {
        lastHrEmitSec = clockSec;
        if (!ecgOk && !(p.connections.spo2Connected && meta.perfusing)) {
          cbRef.current.onLiveHrUpdate(null);
        } else if (pace.captured) {
          cbRef.current.onLiveHrUpdate(pace.effectiveRate);
        } else if (!meta.hasQrs) {
          cbRef.current.onLiveHrUpdate(0);
        } else if (rWaveTimestamps.length >= 2) {
          const last = rWaveTimestamps[rWaveTimestamps.length - 1];
          if (clockSec - last > 3.5) {
            cbRef.current.onLiveHrUpdate(0);
          } else {
            const count = Math.min(5, rWaveTimestamps.length - 1);
            const span = last - rWaveTimestamps[rWaveTimestamps.length - 1 - count];
            const bpm = span > 0 ? Math.round((count / span) * 60) : baseHr;
            cbRef.current.onLiveHrUpdate(Math.max(15, Math.min(280, bpm)));
          }
        } else {
          cbRef.current.onLiveHrUpdate(Math.round(baseHr));
        }
      }

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [refs.ch1, refs.ch2, refs.ch3]);
}
