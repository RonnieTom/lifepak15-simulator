import { Co2Morphology, EcgLead, IpLabel, PatientState, RhythmId, StemiLocation } from '../types/lifepak';
import { RHYTHM_CATALOG, STEMI_REGIONS } from './constants';

const gauss = (x: number, mu: number, sigma: number) =>
  Math.exp(-((x - mu) * (x - mu)) / (2 * sigma * sigma));

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

// Lead gain/polarity factors for real-time monitor leads
export const LEAD_POLARITY: Record<EcgLead, number> = {
  Paddles: 1.0,
  I: 0.78,
  II: 1.0,
  III: 0.68,
  aVR: -0.72,
  aVL: 0.55,
  aVF: 0.84,
  V1: -0.52,
  V2: -0.22,
  V3: 0.45,
  V4: 0.92,
  V5: 1.04,
  V6: 0.82,
};

const LIMB_ANGLES: Partial<Record<EcgLead, number>> = {
  I: 0,
  II: 60,
  III: 120,
  aVR: -150,
  aVL: -30,
  aVF: 90,
};

const PRECORDIAL_PROFILES: Partial<Record<EcgLead, { r: number; s: number; t: number }>> = {
  V1: { r: 0.16, s: 0.95, t: -0.06 },
  V2: { r: 0.34, s: 1.02, t: 0.28 },
  V3: { r: 0.65, s: 0.66, t: 0.34 },
  V4: { r: 1.04, s: 0.38, t: 0.34 },
  V5: { r: 1.08, s: 0.18, t: 0.30 },
  V6: { r: 0.90, s: 0.08, t: 0.24 },
};

// Hypothermia Osborn J-wave amplitude scales below 33 C
export function osbornFactor(tempC: number, rhythm: RhythmId): number {
  if (rhythm === 'hypothermia') return Math.max(0.75, clamp01((34 - tempC) / 5));
  return clamp01((33 - tempC) / 5);
}

/**
 * Compute lead-specific ST shift (positive = elevation, negative = reciprocal depression)
 */
export function getLeadStOffset(rhythm: RhythmId, stemiLocation: StemiLocation, lead: EcgLead): number {
  if (rhythm === 'pericarditis') {
    return lead === 'aVR' ? -0.14 : 0.16;
  }
  if (rhythm !== 'stemi') return 0;
  const loc = stemiLocation === 'none' ? 'anterior' : stemiLocation;
  const region = STEMI_REGIONS[loc];
  if (!region) return 0;
  if (lead === 'Paddles' || lead === 'II') {
    // Make ST elevation clearly visible on default monitor lead II for inferior STEMI, mild for anterior
    if (region.stLeads.includes('II')) return 0.34;
    if (region.reciprocalLeads.includes('II')) return -0.14;
    return 0.22;
  }
  if (region.stLeads.includes(lead)) return 0.36;
  if (region.reciprocalLeads.includes(lead)) return -0.16;
  return 0;
}

/**
 * Synthesize instantaneous ECG voltage (roughly -1.0 .. +1.2 mV normalized)
 * @param rhythm cardiac rhythm id
 * @param phase 0..1 within current cardiac cycle
 * @param timeSec continuous clock seconds
 * @param beatCount integer beat counter (for Mobitz I/II dropped beats)
 * @param lead displayed ECG lead
 * @param stemiLocation regional STEMI zone
 * @param tempC patient core temp for Osborn J-wave
 */
export function sampleEcgWaveform(
  rhythm: RhythmId,
  phase: number,
  timeSec: number,
  beatCount: number,
  lead: EcgLead,
  stemiLocation: StemiLocation,
  tempC: number
): number {
  const polarity = LEAD_POLARITY[lead] ?? 1;
  const stShift = getLeadStOffset(rhythm, stemiLocation, lead);
  const osborn = osbornFactor(tempC, rhythm);

  const normalPQRST = (pPos = 0.16, prShift = 0, qrsWidth = 0.011, tAmp = 0.25, tWidth = 0.048) =>
    0.12 * gauss(phase, pPos, 0.026) -
    0.07 * gauss(phase, 0.295 + prShift, 0.008) +
    1.0 * gauss(phase, 0.33 + prShift, qrsWidth) -
    0.20 * gauss(phase, 0.372 + prShift, 0.012) +
    tAmp * gauss(phase, 0.56 + prShift, tWidth);

  let v = 0;

  switch (rhythm) {
    case 'sinus':
    case 'sinus_bradycardia':
    case 'sinus_tachycardia':
    case 'pea':
      v = normalPQRST() * polarity;
      break;

    case 'stemi':
      v =
        (0.11 * gauss(phase, 0.16, 0.022) -
          0.05 * gauss(phase, 0.30, 0.008) +
          0.98 * gauss(phase, 0.33, 0.010) -
          0.12 * gauss(phase, 0.365, 0.011) +
          0.22 * gauss(phase, 0.56, 0.048)) *
          polarity +
        stShift * gauss(phase, 0.445, 0.062);
      break;

    case 'first_degree_block':
      v = normalPQRST(0.07) * polarity;
      break;

    case 'mobitz_1': {
      const cycle = beatCount % 4;
      if (cycle === 3) {
        // Dropped QRS — P wave only!
        v = 0.12 * gauss(phase, 0.16, 0.022) * polarity;
      } else {
        v = normalPQRST(0.18 - cycle * 0.045) * polarity;
      }
      break;
    }

    case 'mobitz_2': {
      const dropped = beatCount % 3 === 2;
      if (dropped) {
        v = 0.12 * gauss(phase, 0.16, 0.022) * polarity;
      } else {
        v = normalPQRST(0.16) * polarity;
      }
      break;
    }

    case 'complete_heart_block': {
      // Independent atrial P wave at ~75 bpm (1.25 Hz) + slow wide ventricular escape
      const pPhase = (timeSec * 1.25) % 1;
      const pWave = 0.13 * gauss(pPhase, 0.5, 0.026);
      const escape =
        0.88 * gauss(phase, 0.35, 0.018) -
        0.22 * gauss(phase, 0.42, 0.02) +
        0.22 * gauss(phase, 0.62, 0.055);
      v = (escape + pWave) * polarity;
      break;
    }

    case 'junctional':
      v =
        (-0.06 * gauss(phase, 0.30, 0.008) +
          0.96 * gauss(phase, 0.33, 0.009) -
          0.17 * gauss(phase, 0.365, 0.011) +
          0.22 * gauss(phase, 0.55, 0.042)) *
        polarity;
      break;

    case 'idioventricular':
      v =
        (0.76 * gauss(phase, 0.34, 0.028) -
          0.42 * gauss(phase, 0.44, 0.032) +
          0.18 * gauss(phase, 0.64, 0.065)) *
        polarity;
      break;

    case 'atrial_fibrillation': {
      const fWave =
        0.042 * Math.sin(timeSec * 37.0) +
        0.03 * Math.sin(timeSec * 53.0) +
        0.018 * Math.sin(timeSec * 79.0);
      v =
        (0.98 * gauss(phase, 0.33, 0.009) -
          0.18 * gauss(phase, 0.368, 0.011) +
          0.22 * gauss(phase, 0.56, 0.042) +
          fWave) *
        polarity;
      break;
    }

    case 'atrial_flutter': {
      // 300 bpm sawtooth F waves (5 Hz)
      const flutterPhase = (timeSec * 5.0) % 1;
      const saw = -0.18 * (flutterPhase < 0.72 ? flutterPhase / 0.72 : (1 - flutterPhase) / 0.28) + 0.09;
      v =
        (0.92 * gauss(phase, 0.33, 0.009) -
          0.16 * gauss(phase, 0.368, 0.011) +
          saw) *
        polarity;
      break;
    }

    case 'svt':
      v =
        (1.0 * gauss(phase, 0.33, 0.010) -
          0.20 * gauss(phase, 0.375, 0.012) +
          0.22 * gauss(phase, 0.60, 0.05)) *
        polarity;
      break;

    case 'wpw':
      v =
        (0.11 * gauss(phase, 0.21, 0.022) +
          0.32 * gauss(phase, 0.295, 0.022) + // Delta wave slurring
          0.98 * gauss(phase, 0.34, 0.010) -
          0.18 * gauss(phase, 0.38, 0.012) +
          0.20 * gauss(phase, 0.56, 0.044)) *
        polarity;
      break;

    case 'pericarditis':
      v =
        (0.11 * gauss(phase, 0.16, 0.022) -
          0.07 * gauss(phase, 0.255, 0.032) + // PR depression
          0.98 * gauss(phase, 0.33, 0.009) -
          0.14 * gauss(phase, 0.365, 0.010) +
          0.22 * gauss(phase, 0.56, 0.044)) *
          polarity +
        stShift * gauss(phase, 0.46, 0.075);
      break;

    case 'hyperkalemia':
      v =
        (0.03 * gauss(phase, 0.16, 0.028) + // Flattened P
          0.86 * gauss(phase, 0.33, 0.019) - // Widened QRS
          0.22 * gauss(phase, 0.40, 0.022) +
          0.62 * gauss(phase, 0.56, 0.024)) * // Tall peaked tented T wave
        polarity;
      break;

    case 'hypothermia':
      v = normalPQRST() * polarity;
      break;

    case 'vt_pulse':
    case 'pulseless_vt':
      v =
        (0.76 * Math.sin(phase * Math.PI * 2) +
          0.18 * Math.sin(phase * Math.PI * 4 - 0.5) +
          0.10 * Math.sin(phase * Math.PI * 6)) *
        polarity;
      break;

    case 'torsades': {
      const envelope = 0.25 + 0.75 * Math.abs(Math.sin(timeSec * 1.15));
      v = Math.sin(timeSec * 22.0) * envelope * polarity;
      break;
    }

    case 'ventricular_fibrillation':
      v =
        (0.36 * Math.sin(14.3 * timeSec) +
          0.27 * Math.sin(25.9 * timeSec + 1.2) +
          0.19 * Math.sin(41.7 * timeSec + 2.4) +
          0.12 * Math.sin(63.1 * timeSec)) *
        Math.sign(polarity || 1);
      break;

    case 'fine_vf':
      v =
        (0.11 * Math.sin(17.1 * timeSec) +
          0.08 * Math.sin(31.4 * timeSec + 0.7) +
          0.06 * Math.sin(52.3 * timeSec)) *
        Math.sign(polarity || 1);
      break;

    case 'agonal':
      v =
        (0.82 * gauss(phase, 0.34, 0.052) -
          0.42 * gauss(phase, 0.48, 0.058) +
          0.12 * gauss(phase, 0.70, 0.10)) *
        polarity;
      break;

    case 'asystole':
      v = 0.012 * Math.sin(timeSec * 2.1);
      break;
  }

  // Osborn J-wave overlay for hypothermia on QRS rhythms
  if (osborn > 0 && RHYTHM_CATALOG[rhythm].hasQrs) {
    v += 0.32 * osborn * gauss(phase, 0.405, 0.022) * polarity;
  }

  return v;
}

/**
 * Sample transcutaneous paced waveform (sharp narrow stimulus spike + optional wide captured QRS)
 */
export function samplePacedBeat(pacePhase: number, captured: boolean, lead: EcgLead): number {
  const polarity = LEAD_POLARITY[lead] ?? 1;
  // Narrow pacing stimulus artifact spike at pacePhase ~ 0.08
  const spike = 1.25 * gauss(pacePhase, 0.08, 0.0032);
  if (!captured) return spike;
  // Wide LBBB-like captured QRS + discordant T wave
  const qrs =
    -0.52 * gauss(pacePhase, 0.15, 0.018) +
    0.85 * gauss(pacePhase, 0.23, 0.032) -
    0.34 * gauss(pacePhase, 0.48, 0.062);
  return spike + qrs * polarity;
}

/**
 * Add realistic electrical/mechanical artifacts
 */
export function sampleEcgArtifact(patient: PatientState, timeSec: number, acHz: 50 | 60): number {
  let a = 0;
  if (patient.artifacts.acInterference) {
    a += 0.16 * Math.sin(2 * Math.PI * acHz * timeSec);
  }
  if (patient.artifacts.muscleTremor) {
    a += 0.09 * Math.sin(timeSec * 113) + 0.07 * Math.sin(timeSec * 197) + 0.05 * (Math.random() - 0.5);
  }
  if (patient.artifacts.cprCompressions) {
    // 104/min broad sinusoidal chest compression wave
    a += 0.62 * Math.sin(2 * Math.PI * (104 / 60) * timeSec);
  }
  if (patient.artifacts.patientMotion) {
    a += 0.38 * Math.sin(timeSec * 7.4) + 0.22 * Math.sin(timeSec * 19.3);
  }
  return a;
}

/**
 * Sample 12-Lead diagnostic vector projection for accurate 12-lead paper strip
 */
export function sample12LeadPoint(
  lead: EcgLead,
  rhythm: RhythmId,
  stemiLocation: StemiLocation,
  tempC: number,
  phase: number,
  timeSec: number
): number {
  const meta = RHYTHM_CATALOG[rhythm];
  if (!meta.perfusing || rhythm === 'vt_pulse' || rhythm === 'torsades' || rhythm === 'complete_heart_block' || rhythm === 'atrial_flutter' || rhythm === 'hyperkalemia') {
    return sampleEcgWaveform(rhythm, phase, timeSec, Math.floor(timeSec), lead, stemiLocation, tempC);
  }

  let s = 0;
  const angle = LIMB_ANGLES[lead];
  if (angle !== undefined) {
    const proj = (deg: number) => Math.cos(((deg - angle) * Math.PI) / 180);
    if (rhythm !== 'atrial_fibrillation' && rhythm !== 'svt' && rhythm !== 'junctional') {
      const pPos = rhythm === 'first_degree_block' ? 0.08 : rhythm === 'wpw' ? 0.21 : 0.16;
      s += 0.13 * proj(55) * gauss(phase, pPos, 0.022);
    }
    if (rhythm === 'wpw') {
      s += 0.28 * proj(50) * gauss(phase, 0.295, 0.020);
    }
    s += -0.06 * proj(50) * gauss(phase, 0.305, 0.006);
    s += 1.18 * proj(50) * gauss(phase, 0.33, 0.009);
    s += -0.20 * proj(50) * gauss(phase, 0.365, 0.010);
    s += 0.29 * proj(45) * gauss(phase, 0.56, 0.045);
  } else {
    const p = PRECORDIAL_PROFILES[lead] ?? { r: 0.7, s: 0.5, t: 0.3 };
    if (rhythm !== 'atrial_fibrillation' && rhythm !== 'svt' && rhythm !== 'junctional') {
      s += 0.09 * gauss(phase, rhythm === 'first_degree_block' ? 0.08 : 0.16, 0.024);
    }
    if (rhythm === 'wpw') s += 0.25 * gauss(phase, 0.295, 0.02);
    s += p.r * gauss(phase, 0.335, 0.010);
    s -= p.s * gauss(phase, 0.365, 0.011);
    s += p.t * gauss(phase, 0.56, 0.050);
  }

  if (rhythm === 'atrial_fibrillation') {
    s += 0.032 * Math.sin(timeSec * 41) + 0.022 * Math.sin(timeSec * 67);
  }
  if (rhythm === 'pericarditis') {
    s -= 0.07 * gauss(phase, 0.255, 0.03);
  }

  const stShift = getLeadStOffset(rhythm, stemiLocation, lead);
  if (stShift !== 0) {
    s += stShift * gauss(phase, 0.455, 0.056);
  }

  const osborn = osbornFactor(tempC, rhythm);
  if (osborn > 0) {
    s += 0.3 * osborn * gauss(phase, 0.405, 0.022) * (LEAD_POLARITY[lead] ?? 1);
  }

  return s;
}

/**
 * Sample SpO2 Photoplethysmogram (0..1)
 */
export function samplePlethWaveform(phase: number, perfusing: boolean, systolic: number, hasPulse: boolean): number {
  if (!perfusing || !hasPulse || systolic < 30) {
    return 0.015 * (Math.random() - 0.5);
  }
  const perfusionGain = 0.2 + 0.8 * clamp01((systolic - 50) / 70);
  // Classic systolic peak + dicrotic notch
  const wave = 0.82 * gauss(phase, 0.22, 0.062) + 0.34 * gauss(phase, 0.46, 0.082);
  return clamp01(wave * perfusionGain);
}

/**
 * Sample EtCO2 Capnogram (normalized 0..1 relative to scale)
 */
export function sampleCapnogram(
  respPhase: number,
  etco2MmHg: number,
  scaleMmHg: number,
  morphology: Co2Morphology,
  respRate: number
): number {
  if (respRate <= 0 || morphology === 'apnea' || etco2MmHg <= 1) {
    return 0;
  }
  const peak = clamp01(etco2MmHg / scaleMmHg);
  if (morphology === 'sharkfin') {
    // Bronchospasm / COPD slow rising phase III slope
    if (respPhase < 0.14) return 0;
    if (respPhase < 0.64) {
      const t = (respPhase - 0.14) / 0.50;
      return peak * Math.pow(t, 0.55);
    }
    if (respPhase < 0.72) {
      return peak * (1 - (respPhase - 0.64) / 0.08);
    }
    return 0;
  }

  if (morphology === 'cpr') {
    // Low plateau box wave with mild compression notches
    const box =
      respPhase < 0.18
        ? 0
        : respPhase < 0.25
        ? ((respPhase - 0.18) / 0.07) * 0.88
        : respPhase < 0.58
        ? 0.88 + ((respPhase - 0.25) / 0.33) * 0.12
        : respPhase < 0.65
        ? 1.0 * (1 - (respPhase - 0.58) / 0.07)
        : 0;
    return peak * box;
  }

  // Standard healthy / hypoventilation square alveolar plateau
  if (respPhase < 0.15) return 0;
  if (respPhase < 0.21) return peak * ((respPhase - 0.15) / 0.06) * 0.88;
  if (respPhase < 0.62) return peak * (0.88 + ((respPhase - 0.21) / 0.41) * 0.12);
  if (respPhase < 0.68) return peak * (1 - (respPhase - 0.62) / 0.06);
  return 0;
}

/**
 * Sample Invasive Pressure waveform (0..1 normalized to channel height)
 */
export function sampleInvasivePressure(
  phase: number,
  label: IpLabel,
  perfusing: boolean,
  sys: number,
  dia: number,
  mean: number
): number {
  if (label === 'CVP' || label === 'ICP' || label === 'LAP') {
    // Low venous/cranial wave (a, c, v peaks)
    const base = clamp01((mean + 5) / 35);
    const ripple =
      0.16 * gauss(phase, 0.15, 0.045) +
      0.09 * gauss(phase, 0.34, 0.03) +
      0.14 * gauss(phase, 0.62, 0.06);
    return clamp01(base * 0.65 + ripple);
  }

  if (!perfusing) {
    return clamp01(12 / 200);
  }
  const scale = label === 'PA' ? 60 : 220;
  const wave =
    0.92 * gauss(phase, 0.20, 0.065) +
    0.42 * gauss(phase, 0.42, 0.095) + // dicrotic wave
    0.16 * gauss(phase, 0.64, 0.13);
  const mmHg = dia + (sys - dia) * Math.min(1, wave);
  return clamp01(mmHg / scale);
}

/**
 * Build an SVG path string for a 12-lead cell (used in Glasgow 12-Lead Report)
 */
export function build12LeadSvgPath(
  lead: EcgLead,
  rhythm: RhythmId,
  stemiLocation: StemiLocation,
  tempC: number,
  hr: number,
  width: number,
  height: number,
  durationSec = 2.5
): string {
  const midY = height * 0.54;
  const ampY = height * 0.34;
  const effectiveHr = hr > 0 ? hr : RHYTHM_CATALOG[rhythm].defaultHr || 72;
  const period = effectiveHr > 0 ? 60 / effectiveHr : 0.85;
  const samples = Math.round(durationSec * 96);
  const pts: string[] = [];

  for (let i = 0; i <= samples; i++) {
    const frac = i / samples;
    const t = frac * durationSec;
    const phase = period > 0 ? (t / period) % 1 : 0;
    const v = sample12LeadPoint(lead, rhythm, stemiLocation, tempC, phase, t);
    const x = (frac * width).toFixed(1);
    const y = (midY - v * ampY).toFixed(1);
    pts.push(`${x},${y}`);
  }
  return `M${pts.join(' L')}`;
}
