import {
  ActiveAlarm,
  AlarmLimits,
  DeviceState,
  EventLogEntry,
  PatientState,
  SetupConfig,
} from '../types/lifepak';
import {
  DEFAULT_ALARM_LIMITS,
  DEFAULT_SETUP,
  INTERNAL_PADDLES_MAX_ENERGY,
  MANUAL_ENERGY_LEVELS,
  RHYTHM_CATALOG,
} from './constants';

const SETUP_STORAGE_KEY = 'lifepak15_setup_v2';

export function loadSavedSetup(): SetupConfig {
  try {
    const raw = localStorage.getItem(SETUP_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETUP };
    return { ...DEFAULT_SETUP, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETUP };
  }
}

export function saveSetup(setup: SetupConfig) {
  try {
    localStorage.setItem(SETUP_STORAGE_KEY, JSON.stringify(setup));
  } catch {
    // ignore storage quota errors
  }
}

export function formatClock(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function formatElapsed(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(rem)}`;
}

export function createInitialPatient(): PatientState {
  return {
    name: 'DOE, JOHN',
    patientId: 'EMS-2026-015',
    age: 54,
    sex: 'M',
    rhythm: 'sinus',
    stemiLocation: 'anterior',
    heartRate: 74,
    spo2: 98,
    spco: 1.0,
    spmet: 0.6,
    systolic: 124,
    diastolic: 78,
    etco2: 37,
    respRate: 15,
    co2Morphology: 'normal',
    ip1Sys: 122,
    ip1Dia: 74,
    ip2Mean: 8,
    temperature: 36.8,
    impedance: 74,
    pacingThresholdMa: 60,
    epinephrineActive: false,
    amiodaroneActive: false,
    connections: {
      therapyAccessory: 'quik_combo',
      padsOnChest: true,
      ecgConnected: true,
      ecg12LeadAttached: true,
      looseEcgLead: null,
      spo2Connected: true,
      nibpConnected: true,
      co2Connected: true,
      ip1Connected: false,
      ip2Connected: false,
      tempConnected: true,
    },
    artifacts: {
      acInterference: false,
      muscleTremor: false,
      cprCompressions: false,
      patientMotion: false,
    },
  };
}

export function createInitialDevice(setupOverride?: SetupConfig): DeviceState {
  const setup = setupOverride ?? loadSavedSetup();
  return {
    powered: false,
    booting: false,
    powerOnAt: null,
    elapsedSec: 0,
    mode: setup.startupMode,
    sunVue: false,

    battery1: 94,
    battery2: 82,
    battery1Present: true,
    battery2Present: true,
    auxPowerConnected: false,
    activeBattery: 2, // LIFEPAK 15 draws from lowest-charge battery first!
    serviceFaultCode: null,
    printerPaperOut: false,
    printerDoorOpen: false,

    ecgLead: 'II',
    ecgGain: 1,
    ecgBandwidth: 'monitor',
    channel2: 'spo2',
    channel3: 'co2',
    channel2Lead: 'III',
    channel3Lead: 'V1',
    co2Scale: 50,
    co2Filled: false,
    ip1Label: 'ART',
    ip2Label: 'CVP',
    ip1Zeroed: false,
    ip2Zeroed: false,
    rainbowCycleIndex: 0,

    energyJoules: setup.manualDefaultEnergy,
    defibState: 'idle',
    chargeProgress: 0,
    chargedRemainingSec: 0,
    syncEnabled: false,
    shockCount: 0,
    aedShockIndex: 0,
    shockFlashTick: 0,
    syncHoldActive: false,

    aedPhase: 'idle',
    aedTimerSec: 0,
    aedCprRemainingSec: setup.cprIntervalSec,
    aedCprKind: 'cpr1',
    aedHasShocked: false,
    aedStackCount: 0,
    aedConsecutiveNsa: 0,
    aedMotionElapsedSec: 0,
    aedMotionBypassed: false,
    aedPromptRepeatSec: 0,
    aedPreShockRemainingSec: 0,
    aedInitialCprDone: false,
    aedDisarmReasonEn: '',
    aedDisarmReasonZh: '',
    aedCpssAlert: false,
    cpssConfirmSec: 0,
    cpssManualAnnounced: false,

    pacerActive: false,
    pacerMode: 'demand',
    pacerRate: 70,
    pacerCurrent: 0,
    pacerPaused: false,

    metronomeActive: false,
    metronomeProfile: 'adult_noairway',

    nibpMeasuring: false,
    nibpCuffPressure: 0,
    nibpAutoIntervalMin: 0,
    nibpNextAutoSec: 0,
    nibpInitialPressure: 160,
    lastNibp: null,

    alarmsEnabled: true,
    vfVtAlarmEnabled: true,
    alarmVolume: 7,
    alarmSilenceRemainingSec: 0,
    alarmSilenceTotalMin: 0,
    alarmLimits: { ...DEFAULT_ALARM_LIMITS },
    activeAlarms: [],
    apneaSeconds: 0,

    overlay: 'none',
    speedDialIndex: -1,
    statusMessageEn: 'READY',
    statusMessageZh: '就绪',
    eventToast: null,
    passcodeBuffer: '',
    passcodeTarget: null,
    passcodeError: false,

    twelveLeadAcquiringSec: 0,
    latest12Lead: null,
    stjLead: null,
    stjValueMm: null,
    transmitStatus: 'idle',
    userTestProgress: 0,
    userTestRunning: false,
    printingActive: false,
    eventLog: [],
    strips: [],
    trends: [],
    setup,
  };
}

export function getAllowedEnergyLevels(patient: PatientState): number[] {
  if (patient.connections.therapyAccessory === 'internal_paddles') {
    return MANUAL_ENERGY_LEVELS.filter((j) => j <= INTERNAL_PADDLES_MAX_ENERGY);
  }
  return [...MANUAL_ENERGY_LEVELS];
}

export function stepEnergy(currentJ: number, delta: 1 | -1, patient: PatientState): number {
  const levels = getAllowedEnergyLevels(patient);
  let idx = levels.findIndex((j) => j >= currentJ);
  if (idx < 0) idx = levels.length - 1;
  const nextIdx = Math.max(0, Math.min(levels.length - 1, idx + delta));
  return levels[nextIdx];
}

export function getChargeDurationSec(joules: number): number {
  // Realistic LIFEPAK 15 charge curve (<10s for 360J, ~4.5s for 200J, ~1.5s for <=20J)
  if (joules <= 20) return 1.5;
  if (joules <= 100) return 2.6;
  if (joules <= 200) return 4.2;
  if (joules <= 300) return 5.8;
  return 7.2;
}

export function hasTherapyContact(patient: PatientState): { ok: boolean; reasonEn: string; reasonZh: string } {
  const { therapyAccessory, padsOnChest } = patient.connections;
  if (therapyAccessory === 'none') {
    return { ok: false, reasonEn: 'CONNECT THERAPY CABLE', reasonZh: '请连接治疗电缆' };
  }
  if (therapyAccessory === 'test_load') {
    return { ok: true, reasonEn: 'TEST LOAD CONNECTED', reasonZh: '已接 50Ω 测试负载' };
  }
  if (!padsOnChest) {
    return { ok: false, reasonEn: 'CONNECT ELECTRODES', reasonZh: '请将电极片/除颤板贴合胸壁' };
  }
  if (patient.impedance < 10 || patient.impedance > 300) {
    return { ok: false, reasonEn: 'CHECK ELECTRODE CONTACT', reasonZh: '阻抗异常 — 请检查电极接触' };
  }
  return { ok: true, reasonEn: 'OK', reasonZh: '正常' };
}

/**
 * Official LIFEPAK 15 Shock Advisory System (SAS) contact validator:
 * SAS analysis strictly requires QUIK-COMBO therapy electrodes (or 50Ω test load),
 * NOT handheld hard paddles or internal paddles.
 */
export function hasAedElectrodeContact(patient: PatientState): { ok: boolean; reasonEn: string; reasonZh: string } {
  const { therapyAccessory, padsOnChest } = patient.connections;
  if (therapyAccessory === 'hard_paddles' || therapyAccessory === 'internal_paddles') {
    return {
      ok: false,
      reasonEn: 'CONNECT QUIK-COMBO ELECTRODES (AED)',
      reasonZh: 'AED 需使用 QUIK-COMBO 电极片（不能用硬板/心内板）',
    };
  }
  if (therapyAccessory === 'none' || (!padsOnChest && therapyAccessory !== 'test_load')) {
    return { ok: false, reasonEn: 'CONNECT ELECTRODES', reasonZh: '请连接并贴合 QUIK-COMBO 电极片' };
  }
  if (therapyAccessory !== 'test_load' && (patient.impedance < 10 || patient.impedance > 300)) {
    return { ok: false, reasonEn: 'CONNECT ELECTRODES (IMPEDANCE FAULT)', reasonZh: '阻抗异常 — 请检查电极片贴合' };
  }
  return { ok: true, reasonEn: 'OK', reasonZh: '正常' };
}

export function isEcgSignalValid(device: DeviceState, patient: PatientState): boolean {
  if (device.ecgLead === 'Paddles') {
    return (
      patient.connections.therapyAccessory !== 'none' &&
      (patient.connections.padsOnChest || patient.connections.therapyAccessory === 'test_load')
    );
  }
  if (!patient.connections.ecgConnected) return false;
  if (patient.connections.looseEcgLead) return false;
  if (['V1', 'V2', 'V3', 'V4', 'V5', 'V6'].includes(device.ecgLead) && !patient.connections.ecg12LeadAttached) {
    return false;
  }
  return true;
}

export function getPacingStatus(device: DeviceState, patient: PatientState): {
  deliveringPulses: boolean;
  captured: boolean;
  effectiveRate: number;
  leadsOk: boolean;
} {
  if (!device.pacerActive) {
    return { deliveringPulses: false, captured: false, effectiveRate: 0, leadsOk: true };
  }
  const padsOk =
    patient.connections.therapyAccessory === 'quik_combo' && patient.connections.padsOnChest;
  const ecgOk = patient.connections.ecgConnected && !patient.connections.looseEcgLead;
  if (!padsOk) {
    return { deliveringPulses: false, captured: false, effectiveRate: 0, leadsOk: false };
  }
  if (device.pacerMode === 'demand' && !ecgOk) {
    return { deliveringPulses: false, captured: false, effectiveRate: 0, leadsOk: false };
  }

  const targetRate = device.pacerPaused
    ? Math.max(10, Math.round(device.pacerRate / 4))
    : device.pacerRate;
  const meta = RHYTHM_CATALOG[patient.rhythm];
  const intrinsicHr = meta.hasQrs ? patient.heartRate : 0;
  const inhibited = device.pacerMode === 'demand' && intrinsicHr >= targetRate && !device.pacerPaused;

  if (inhibited) {
    return { deliveringPulses: false, captured: false, effectiveRate: intrinsicHr, leadsOk: true };
  }

  const captured =
    !device.pacerPaused &&
    device.pacerCurrent >= patient.pacingThresholdMa &&
    device.pacerCurrent > 0 &&
    patient.rhythm !== 'ventricular_fibrillation' &&
    patient.rhythm !== 'fine_vf';

  return {
    deliveringPulses: device.pacerCurrent > 0,
    captured,
    effectiveRate: targetRate,
    leadsOk: true,
  };
}

export function getDisplayedHr(device: DeviceState, patient: PatientState): {
  value: number | null;
  source: 'ecg' | 'spo2' | 'pacer' | 'none';
} {
  const pace = getPacingStatus(device, patient);
  if (pace.captured) {
    return { value: pace.effectiveRate, source: 'pacer' };
  }
  const meta = RHYTHM_CATALOG[patient.rhythm];
  const ecgOk = isEcgSignalValid(device, patient);
  if (ecgOk) {
    if (!meta.hasQrs) return { value: 0, source: 'ecg' };
    return { value: Math.round(patient.heartRate), source: 'ecg' };
  }
  if (patient.connections.spo2Connected && meta.perfusing && patient.heartRate > 0) {
    return { value: Math.round(patient.heartRate), source: 'spo2' };
  }
  return { value: null, source: 'none' };
}

export function computeActiveBattery(device: DeviceState): 1 | 2 | null {
  if (device.auxPowerConnected) {
    if (device.battery1Present && device.battery1 < 100) return 1;
    if (device.battery2Present && device.battery2 < 100) return 2;
    return device.battery1Present ? 1 : device.battery2Present ? 2 : null;
  }
  const b1 = device.battery1Present && device.battery1 > 0 ? device.battery1 : Infinity;
  const b2 = device.battery2Present && device.battery2 > 0 ? device.battery2 : Infinity;
  if (b1 === Infinity && b2 === Infinity) return null;
  // LIFEPAK 15 draws from the LOWEST charged battery first to maximize hot-swap efficiency
  return b1 <= b2 ? 1 : 2;
}

export function computeQuickSetLimits(patient: PatientState, margin: 'narrow' | 'wide'): AlarmLimits {
  const pct = margin === 'narrow' ? 0.15 : 0.25;
  const hr = patient.heartRate > 20 ? patient.heartRate : 75;
  const sys = patient.systolic > 40 ? patient.systolic : 120;
  const etco2 = patient.etco2 > 5 ? patient.etco2 : 35;
  const rr = patient.respRate > 4 ? patient.respRate : 14;
  return {
    hrLow: Math.max(30, Math.round((hr * (1 - pct)) / 5) * 5),
    hrHigh: Math.min(220, Math.round((hr * (1 + pct)) / 5) * 5),
    spo2Low: Math.max(85, Math.min(95, Math.round(patient.spo2 - (margin === 'narrow' ? 4 : 7)))),
    etco2Low: Math.max(15, Math.round(etco2 - (margin === 'narrow' ? 8 : 12))),
    etco2High: Math.min(75, Math.round(etco2 + (margin === 'narrow' ? 10 : 15))),
    rrLow: Math.max(6, Math.round(rr - 5)),
    rrHigh: Math.min(50, Math.round(rr + 10)),
    nibpSysLow: Math.max(70, Math.round((sys * (1 - pct)) / 5) * 5),
    nibpSysHigh: Math.min(230, Math.round((sys * (1 + pct)) / 5) * 5),
    tempLow: 35.0,
    tempHigh: 38.5,
    spcoHigh: 10,
    spmetHigh: 3.0,
  };
}

/**
 * Evaluate all Priority 1, 2, and 3 LIFEPAK 15 Alarms
 */
export function evaluateAlarms(device: DeviceState, patient: PatientState): ActiveAlarm[] {
  if (!device.powered || device.booting) return [];
  const alarms: ActiveAlarm[] = [];
  const meta = RHYTHM_CATALOG[patient.rhythm];
  const ecgOk = isEcgSignalValid(device, patient);
  const hrInfo = getDisplayedHr(device, patient);
  const lim = device.alarmLimits;

  // --- PRIORITY 1: Non-Silenceable Critical Arrhythmia Alarms ---
  if (
    device.vfVtAlarmEnabled &&
    device.mode !== 'aed' &&
    ecgOk &&
    (patient.rhythm === 'ventricular_fibrillation' ||
      patient.rhythm === 'fine_vf' ||
      patient.rhythm === 'pulseless_vt' ||
      patient.rhythm === 'torsades')
  ) {
    alarms.push({
      id: 'vf_vt',
      priority: 1,
      code: 'VF/VT',
      messageEn: 'CHECK PATIENT — VF/VT DETECTED',
      messageZh: '检查患者 — 检测到 VF/VT 致命心律',
      parameter: 'hr',
      nonSilenceable: true,
    });
  }

  if (ecgOk && patient.rhythm === 'asystole' && !getPacingStatus(device, patient).captured && device.mode !== 'aed') {
    alarms.push({
      id: 'asystole',
      priority: 1,
      code: 'ASYSTOLE',
      messageEn: 'CHECK PATIENT — ASYSTOLE',
      messageZh: '检查患者 — 心搏停止 (ASYSTOLE)',
      parameter: 'hr',
      nonSilenceable: true,
    });
  }

  // --- PRIORITY 2: Quick Set / Physiological Parameter Limit Violations ---
  if (device.alarmsEnabled && device.mode !== 'aed') {
    if (hrInfo.value !== null && hrInfo.value > 0) {
      if (hrInfo.value > lim.hrHigh) {
        alarms.push({
          id: 'hr_high',
          priority: 2,
          code: 'HR HIGH',
          messageEn: `ALARM HR HIGH (${hrInfo.value} > ${lim.hrHigh})`,
          messageZh: `心率过高报警 (${hrInfo.value} > ${lim.hrHigh})`,
          parameter: 'hr',
        });
      } else if (hrInfo.value < lim.hrLow) {
        alarms.push({
          id: 'hr_low',
          priority: 2,
          code: 'HR LOW',
          messageEn: `ALARM HR LOW (${hrInfo.value} < ${lim.hrLow})`,
          messageZh: `心率过低报警 (${hrInfo.value} < ${lim.hrLow})`,
          parameter: 'hr',
        });
      }
    }

    if (patient.connections.spo2Connected && meta.perfusing && patient.spo2 > 0 && patient.spo2 < lim.spo2Low) {
      alarms.push({
        id: 'spo2_low',
        priority: 2,
        code: 'SpO2 LOW',
        messageEn: `ALARM SpO2 LOW (${patient.spo2}% < ${lim.spo2Low}%)`,
        messageZh: `血氧过低报警 (${patient.spo2}% < ${lim.spo2Low}%)`,
        parameter: 'spo2',
      });
    }

    if (patient.connections.spo2Connected && patient.spco >= lim.spcoHigh) {
      alarms.push({
        id: 'spco_high',
        priority: 2,
        code: 'SpCO HIGH',
        messageEn: `ALARM SpCO HIGH (${patient.spco.toFixed(0)}% ≥ ${lim.spcoHigh}%)`,
        messageZh: `碳氧血红蛋白过高 (${patient.spco.toFixed(0)}% ≥ ${lim.spcoHigh}%)`,
        parameter: 'spo2',
      });
    }

    if (patient.connections.spo2Connected && patient.spmet >= lim.spmetHigh) {
      alarms.push({
        id: 'spmet_high',
        priority: 2,
        code: 'SpMet HIGH',
        messageEn: `ALARM SpMet HIGH (${patient.spmet.toFixed(1)}%)`,
        messageZh: `高铁血红蛋白过高 (${patient.spmet.toFixed(1)}%)`,
        parameter: 'spo2',
      });
    }

    if (patient.connections.co2Connected && patient.respRate > 0) {
      if (patient.etco2 > lim.etco2High) {
        alarms.push({
          id: 'co2_high',
          priority: 2,
          code: 'CO2 HIGH',
          messageEn: `ALARM EtCO2 HIGH (${patient.etco2} > ${lim.etco2High})`,
          messageZh: `EtCO2 过高报警 (${patient.etco2} > ${lim.etco2High})`,
          parameter: 'co2',
        });
      } else if (patient.etco2 > 0 && patient.etco2 < lim.etco2Low) {
        alarms.push({
          id: 'co2_low',
          priority: 2,
          code: 'CO2 LOW',
          messageEn: `ALARM EtCO2 LOW (${patient.etco2} < ${lim.etco2Low})`,
          messageZh: `EtCO2 过低报警 (${patient.etco2} < ${lim.etco2Low})`,
          parameter: 'co2',
        });
      }
    }

    if (device.lastNibp) {
      if (device.lastNibp.sys < lim.nibpSysLow) {
        alarms.push({
          id: 'nibp_low',
          priority: 2,
          code: 'NIBP LOW',
          messageEn: `ALARM NIBP SYS LOW (${device.lastNibp.sys})`,
          messageZh: `收缩压过低报警 (${device.lastNibp.sys})`,
          parameter: 'nibp',
        });
      } else if (device.lastNibp.sys > lim.nibpSysHigh) {
        alarms.push({
          id: 'nibp_high',
          priority: 2,
          code: 'NIBP HIGH',
          messageEn: `ALARM NIBP SYS HIGH (${device.lastNibp.sys})`,
          messageZh: `收缩压过高报警 (${device.lastNibp.sys})`,
          parameter: 'nibp',
        });
      }
    }

    if (
      patient.connections.tempConnected &&
      patient.temperature >= 24.8 &&
      patient.temperature <= 45.2 &&
      (patient.temperature < lim.tempLow || patient.temperature > lim.tempHigh)
    ) {
      alarms.push({
        id: 'temp_lim',
        priority: 2,
        code: 'TEMP',
        messageEn: `ALARM TEMP (${patient.temperature.toFixed(1)}°C)`,
        messageZh: `体温超限报警 (${patient.temperature.toFixed(1)}°C)`,
        parameter: 'temp',
      });
    }
  }

  // --- PRIORITY 3: Apnea (non-adjustable 30s), Technical, Leads, Battery, Service ---
  if (patient.connections.co2Connected && device.apneaSeconds >= 30) {
    alarms.push({
      id: 'apnea',
      priority: 2, // High urgency respiratory arrest alert
      code: 'APNEA',
      messageEn: 'ALARM APNEA — NO BREATH 30s',
      messageZh: '窒息报警 (APNEA) — 30秒无呼吸',
      parameter: 'co2',
    });
  }

  if (patient.connections.ecgConnected && patient.connections.looseEcgLead) {
    alarms.push({
      id: 'leads_off',
      priority: 3,
      code: 'LEADS OFF',
      messageEn: `ECG LEADS OFF (${patient.connections.looseEcgLead})`,
      messageZh: `心电导联脱落 (${patient.connections.looseEcgLead})`,
      parameter: 'hr',
    });
  }

  if (device.pacerActive && !getPacingStatus(device, patient).leadsOk) {
    alarms.push({
      id: 'pacer_leads',
      priority: 3,
      code: 'PACER',
      messageEn: 'PACING STOPPED — CHECK ELECTRODES / LEADS',
      messageZh: '起搏已暂停 — 请检查电极片与心电导联',
    });
  }

  if (
    patient.connections.tempConnected &&
    (patient.temperature < 24.8 || patient.temperature > 45.2)
  ) {
    alarms.push({
      id: 'temp_sensor',
      priority: 3,
      code: 'TEMP',
      messageEn: 'TEMP CHECK SENSOR',
      messageZh: '体温探头超范围 — CHECK SENSOR',
      parameter: 'temp',
    });
  }

  const maxBatt = Math.max(
    device.battery1Present ? device.battery1 : 0,
    device.battery2Present ? device.battery2 : 0
  );
  if (!device.auxPowerConnected && maxBatt <= 15) {
    alarms.push({
      id: 'low_batt',
      priority: 3,
      code: 'BATTERY',
      messageEn: maxBatt <= 5 ? 'REPLACE BATTERY IMMEDIATELY' : 'LOW BATTERY',
      messageZh: maxBatt <= 5 ? '电池耗尽 — 请立即更换电池' : '电池电量低 (LOW BATTERY)',
    });
  }

  if (device.serviceFaultCode) {
    alarms.push({
      id: 'service_fault',
      priority: 3,
      code: 'SERVICE',
      messageEn: `SERVICE INDICATOR ACTIVE (${device.serviceFaultCode})`,
      messageZh: `设备维护故障灯点亮 (${device.serviceFaultCode})`,
    });
  }

  return alarms.sort((a, b) => a.priority - b.priority);
}

export function createLogEntry(
  device: DeviceState,
  patient: PatientState,
  type: EventLogEntry['type'],
  labelEn: string,
  labelZh: string,
  details?: string
): EventLogEntry {
  const hrInfo = getDisplayedHr(device, patient);
  return {
    id: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: formatClock(),
    elapsedSec: device.elapsedSec,
    type,
    labelEn,
    labelZh,
    details,
    vitalsSnapshot: {
      hr: hrInfo.value,
      spo2: patient.connections.spo2Connected ? patient.spo2 : null,
      nibp: device.lastNibp ? `${device.lastNibp.sys}/${device.lastNibp.dia}` : '---/---',
      etco2: patient.connections.co2Connected ? patient.etco2 : null,
      rhythm: patient.rhythm,
    },
  };
}

/**
 * Evaluate clinical outcome when high-voltage shock is delivered
 */
export function evaluateShockOutcome(
  patient: PatientState,
  energyJoules: number,
  syncEnabled: boolean
): {
  nextPatient: PatientState;
  converted: boolean;
  rOnTTriggered: boolean;
  isTestLoad: boolean;
  summaryEn: string;
  summaryZh: string;
} {
  if (patient.connections.therapyAccessory === 'test_load') {
    return {
      nextPatient: patient,
      converted: false,
      rOnTTriggered: false,
      isTestLoad: true,
      summaryEn: `ENERGY DELIVERED (${energyJoules} J into 50Ω Test Load)`,
      summaryZh: `能量释放成功 (${energyJoules} J → 50Ω 测试负载)`,
    };
  }

  const meta = RHYTHM_CATALOG[patient.rhythm];

  // Shockable cardiac arrest rhythms (VF / fine VF / pVT / Torsades)
  if (meta.shockable) {
    const base =
      energyJoules >= 360 ? 0.86 : energyJoules >= 300 ? 0.74 : energyJoules >= 200 ? 0.62 : energyJoules >= 120 ? 0.45 : 0.18;
    const bonus = (patient.epinephrineActive ? 0.15 : 0) + (patient.amiodaroneActive ? 0.14 : 0);
    const converted = Math.random() < Math.min(0.95, base + bonus);
    if (converted) {
      return {
        nextPatient: {
          ...patient,
          rhythm: 'sinus',
          heartRate: 86,
          systolic: 98,
          diastolic: 62,
          spo2: Math.max(91, patient.spo2 || 92),
          etco2: 41,
          respRate: Math.max(12, patient.respRate || 12),
          co2Morphology: 'normal',
        },
        converted: true,
        rOnTTriggered: false,
        isTestLoad: false,
        summaryEn: `${energyJoules} J DELIVERED — ROSC / SINUS RHYTHM`,
        summaryZh: `已释放 ${energyJoules} J — 除颤转复成功 (ROSC 窦性心律)`,
      };
    }
    return {
      nextPatient: patient,
      converted: false,
      rOnTTriggered: false,
      isTestLoad: false,
      summaryEn: `${energyJoules} J DELIVERED — PERSISTENT ${meta.nameEn.toUpperCase()}`,
      summaryZh: `已释放 ${energyJoules} J — 仍维持 ${meta.nameZh}，请立即继续 CPR`,
    };
  }

  // Cardiovertible tachyarrhythmias (SVT, Afib, Aflutter, VT with pulse)
  if (meta.cardiovert) {
    if (syncEnabled) {
      const converted = energyJoules >= 50 ? Math.random() < 0.92 : Math.random() < 0.55;
      if (converted) {
        return {
          nextPatient: {
            ...patient,
            rhythm: 'sinus',
            heartRate: 78,
            systolic: Math.max(114, patient.systolic + 28),
            diastolic: Math.max(72, patient.diastolic + 16),
            spo2: Math.max(97, patient.spo2),
          },
          converted: true,
          rOnTTriggered: false,
          isTestLoad: false,
          summaryEn: `${energyJoules} J SYNC DELIVERED — CONVERTED TO SINUS`,
          summaryZh: `同步电复律 ${energyJoules} J 成功 — 已转复为窦性心律`,
        };
      }
      return {
        nextPatient: patient,
        converted: false,
        rOnTTriggered: false,
        isTestLoad: false,
        summaryEn: `${energyJoules} J SYNC DELIVERED — CONSIDER ESCALATING ENERGY`,
        summaryZh: `同步电复律 ${energyJoules} J 未转复 — 请考虑递增能量`,
      };
    } else {
      // Unsynchronized shock on perfusing tachycardia -> R-on-T VF trap!
      const rOnT = Math.random() < 0.78;
      if (rOnT) {
        return {
          nextPatient: {
            ...patient,
            rhythm: 'ventricular_fibrillation',
            heartRate: 0,
            systolic: 0,
            diastolic: 0,
            spo2: 0,
            etco2: 11,
            respRate: 0,
            co2Morphology: 'cpr',
          },
          converted: false,
          rOnTTriggered: true,
          isTestLoad: false,
          summaryEn: `WARNING: UNSYNC SHOCK TRIGGERED R-ON-T → VF!`,
          summaryZh: `警告：未开 SYNC 导致 R-on-T 诱发心室颤动 (VF)！`,
        };
      }
      return {
        nextPatient: patient,
        converted: false,
        rOnTTriggered: true,
        isTestLoad: false,
        summaryEn: `CAUTION: UNSYNC SHOCK ON TACHYARRHYTHMIA`,
        summaryZh: `警示：对有脉心动过速未开启 SYNC 同步电复律`,
      };
    }
  }

  // Healthy or non-shockable rhythm
  return {
    nextPatient: patient,
    converted: false,
    rOnTTriggered: false,
    isTestLoad: false,
    summaryEn: `${energyJoules} J DELIVERED (NON-SHOCKABLE RHYTHM)`,
    summaryZh: `已释放 ${energyJoules} J（非电击适应症心律）`,
  };
}
