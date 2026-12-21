import { EcgLead, PatientState, TwelveLeadReport } from '../types/lifepak';
import { RHYTHM_CATALOG, STEMI_REGIONS } from './constants';

const TWELVE_LEADS: EcgLead[] = ['I', 'II', 'III', 'aVR', 'aVL', 'aVF', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6'];

const BASE_STJ: Record<string, number> = {
  I: 0.0,
  II: -0.1,
  III: -0.1,
  aVR: 0.0,
  aVL: 0.0,
  aVF: -0.1,
  V1: 0.3,
  V2: 0.6,
  V3: 0.5,
  V4: 0.2,
  V5: -0.1,
  V6: -0.1,
};

/**
 * Generates a realistic University of Glasgow 12-Lead ECG Analysis Program report
 * matching Stryker / Physio-Control LIFEPAK 15 100mm thermal format.
 */
export function generateGlasgow12LeadReport(
  patient: PatientState,
  bandwidth: 'monitor' | 'diagnostic',
  nowStr: string
): TwelveLeadReport {
  const meta = RHYTHM_CATALOG[patient.rhythm];
  const hr = meta.perfusing ? Math.max(20, Math.round(patient.heartRate)) : meta.defaultHr || 0;
  const rrSec = hr > 0 ? 60 / hr : 0.85;

  let prMs: number | null = 162;
  let qrsMs = 88;
  let qtMs = Math.round(395 * Math.sqrt(Math.min(1.3, Math.max(0.55, rrSec))));
  let pAxis: number | null = 54;
  let qrsAxis = 48;
  let tAxis = 42;

  const stjMm: Record<string, number> = {};
  for (const l of TWELVE_LEADS) {
    stjMm[l] = Number(((BASE_STJ[l] ?? 0) + (Math.random() - 0.5) * 0.2).toFixed(1));
  }

  let category: TwelveLeadReport['category'] = 'NORMAL ECG';
  let criticalAlert: string | null = null;
  const statements: string[] = [];

  switch (patient.rhythm) {
    case 'sinus':
      statements.push('Sinus rhythm', 'Normal ECG');
      break;
    case 'sinus_bradycardia':
      category = 'BORDERLINE ECG';
      statements.push('Sinus bradycardia', 'Otherwise normal ECG');
      break;
    case 'sinus_tachycardia':
      category = 'BORDERLINE ECG';
      statements.push('Sinus tachycardia');
      break;
    case 'stemi': {
      category = 'ABNORMAL ECG';
      const loc = patient.stemiLocation === 'none' ? 'anterior' : patient.stemiLocation;
      const reg = STEMI_REGIONS[loc];
      for (const l of reg.stLeads) stjMm[l] = Number((2.6 + Math.random() * 1.4).toFixed(1));
      for (const l of reg.reciprocalLeads) stjMm[l] = Number((-1.4 - Math.random() * 0.8).toFixed(1));
      criticalAlert = '*** ACUTE MI SUSPECTED ***';
      statements.push(
        'Sinus rhythm',
        `ST elevation in ${reg.stLeads.join(', ')}`,
        `Reciprocal ST depression in ${reg.reciprocalLeads.join(', ')}`,
        `Acute ${reg.labelEn} myocardial infarction / STEMI`,
        '*** MEETING ST ELEVATION MI CRITERIA ***'
      );
      break;
    }
    case 'first_degree_block':
      prMs = 248;
      category = 'BORDERLINE ECG';
      statements.push('Sinus rhythm', 'First degree AV block (PR > 200 ms)');
      break;
    case 'mobitz_1':
      prMs = 236;
      category = 'ABNORMAL ECG';
      statements.push('Second degree AV block, Mobitz Type I (Wenckebach)');
      break;
    case 'mobitz_2':
      prMs = 174;
      qrsMs = 124;
      category = 'ABNORMAL ECG';
      statements.push('Second degree AV block, Mobitz Type II', 'High-grade conduction abnormality');
      break;
    case 'complete_heart_block':
      prMs = null;
      pAxis = null;
      qrsMs = 138;
      category = 'ABNORMAL ECG';
      criticalAlert = '*** COMPLETE HEART BLOCK ***';
      statements.push('Third degree (complete) AV block', 'Ventricular escape rhythm', 'Consider immediate transcutaneous pacing');
      break;
    case 'junctional':
      prMs = null;
      pAxis = null;
      category = 'ABNORMAL ECG';
      statements.push('Junctional escape rhythm');
      break;
    case 'idioventricular':
      prMs = null;
      pAxis = null;
      qrsMs = 148;
      category = 'ABNORMAL ECG';
      statements.push('Idioventricular rhythm', 'Wide QRS complex');
      break;
    case 'atrial_fibrillation':
      prMs = null;
      pAxis = null;
      category = 'ABNORMAL ECG';
      statements.push('Atrial fibrillation with rapid ventricular response');
      break;
    case 'atrial_flutter':
      prMs = null;
      pAxis = null;
      category = 'ABNORMAL ECG';
      statements.push('Atrial flutter with 2:1 AV conduction');
      break;
    case 'svt':
      prMs = null;
      pAxis = null;
      category = 'ABNORMAL ECG';
      statements.push('Supraventricular tachycardia (narrow QRS)', 'Regular rapid ventricular rate');
      break;
    case 'wpw':
      prMs = 96;
      qrsMs = 128;
      category = 'ABNORMAL ECG';
      statements.push('Sinus rhythm', 'Wolff-Parkinson-White (WPW) pattern', 'Short PR interval with Delta wave');
      break;
    case 'pericarditis':
      category = 'ABNORMAL ECG';
      for (const l of ['I', 'II', 'aVF', 'V2', 'V3', 'V4', 'V5', 'V6']) stjMm[l] = Number((1.4 + Math.random() * 0.5).toFixed(1));
      stjMm.aVR = -1.2;
      statements.push('Sinus rhythm', 'Diffuse concave ST elevation with PR depression', 'Consider acute pericarditis');
      break;
    case 'hyperkalemia':
      prMs = 210;
      qrsMs = 136;
      category = 'ABNORMAL ECG';
      criticalAlert = '*** HYPERKALEMIA SUSPECTED ***';
      statements.push('Tall peaked T waves in precordial leads', 'Prolonged QRS duration', 'Consider severe hyperkalemia');
      break;
    case 'hypothermia':
      qrsMs = 114;
      qtMs = 492;
      category = 'ABNORMAL ECG';
      statements.push('Sinus bradycardia', 'Prominent Osborn (J) waves', 'Prolonged QT interval — consistent with hypothermia');
      break;
    case 'vt_pulse':
    case 'pulseless_vt':
      prMs = null;
      pAxis = null;
      qrsMs = 166;
      qrsAxis = -110;
      category = 'ABNORMAL ECG';
      criticalAlert = '*** VENTRICULAR TACHYCARDIA ***';
      statements.push('Wide complex tachycardia', 'Ventricular tachycardia');
      break;
    case 'torsades':
      prMs = null;
      pAxis = null;
      qrsMs = 172;
      qtMs = 540;
      category = 'ABNORMAL ECG';
      criticalAlert = '*** POLYMORPHIC VT / TORSADES ***';
      statements.push('Polymorphic ventricular tachycardia (Torsades de Pointes)');
      break;
    case 'ventricular_fibrillation':
    case 'fine_vf':
      prMs = null;
      pAxis = null;
      qrsMs = 0;
      category = 'ABNORMAL ECG';
      criticalAlert = '*** VENTRICULAR FIBRILLATION ***';
      statements.push('Ventricular fibrillation', 'Immediate defibrillation indicated');
      break;
    case 'pea':
      category = 'ABNORMAL ECG';
      statements.push('Slow organized electrical rhythm', 'Correlate with clinical pulse (PEA)');
      break;
    case 'agonal':
      prMs = null;
      pAxis = null;
      qrsMs = 180;
      category = 'ABNORMAL ECG';
      statements.push('Agonal / dying heart rhythm');
      break;
    case 'asystole':
      prMs = null;
      pAxis = null;
      qrsMs = 0;
      qtMs = 0;
      category = 'ABNORMAL ECG';
      criticalAlert = '*** ASYSTOLE ***';
      statements.push('Ventricular standstill / Asystole', 'Verify lead connections');
      break;
  }

  const qtcMs = qtMs > 0 ? Math.round(qtMs / Math.sqrt(Math.max(0.4, rrSec))) : 0;

  let maxStLead = 'V2';
  let maxStValue = 0;
  for (const [k, v] of Object.entries(stjMm)) {
    if (Math.abs(v) > Math.abs(maxStValue)) {
      maxStValue = v;
      maxStLead = k;
    }
  }

  return {
    id: `12L-${Date.now()}`,
    timestamp: nowStr,
    patientName: patient.name || 'UNKNOWN',
    patientId: patient.patientId || 'ID-0001',
    age: patient.age,
    sex: patient.sex,
    rhythmId: patient.rhythm,
    stemiLocation: patient.stemiLocation,
    temperature: patient.temperature,
    measurements: {
      hr,
      prMs,
      qrsMs,
      qtMs,
      qtcMs,
      pAxis,
      qrsAxis,
      tAxis,
      stjMm,
      maxStLead,
      maxStValue,
    },
    category,
    criticalAlert,
    statements,
    transmitted: false,
    bandwidthLabel: bandwidth === 'diagnostic' ? '0.05-150 Hz' : '0.5-40 Hz',
  };
}
