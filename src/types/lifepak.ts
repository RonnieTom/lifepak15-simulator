export type UiLanguage = 'zh' | 'en';
export type FaceplateLanguage = 'en' | 'zh';
export type AppMode = 'sandbox' | 'scenario' | 'qa';

export type RhythmId =
  | 'sinus'
  | 'sinus_bradycardia'
  | 'sinus_tachycardia'
  | 'stemi'
  | 'first_degree_block'
  | 'mobitz_1'
  | 'mobitz_2'
  | 'complete_heart_block'
  | 'junctional'
  | 'idioventricular'
  | 'atrial_fibrillation'
  | 'atrial_flutter'
  | 'svt'
  | 'wpw'
  | 'pericarditis'
  | 'hyperkalemia'
  | 'hypothermia'
  | 'vt_pulse'
  | 'torsades'
  | 'pulseless_vt'
  | 'ventricular_fibrillation'
  | 'fine_vf'
  | 'pea'
  | 'agonal'
  | 'asystole';

export type StemiLocation = 'anterior' | 'inferior' | 'lateral' | 'posterior' | 'none';
export type Co2Morphology = 'normal' | 'sharkfin' | 'cpr' | 'hypoventilation' | 'apnea';
export type EcgLead =
  | 'Paddles'
  | 'I'
  | 'II'
  | 'III'
  | 'aVR'
  | 'aVL'
  | 'aVF'
  | 'V1'
  | 'V2'
  | 'V3'
  | 'V4'
  | 'V5'
  | 'V6';

export type EcgGain = 0.25 | 0.5 | 1 | 1.5 | 2 | 2.5 | 3 | 4;
export type EcgBandwidth = 'monitor' | 'diagnostic';
export type LeadColorStandard = 'aha' | 'iec';
export type TherapyAccessory = 'quik_combo' | 'hard_paddles' | 'internal_paddles' | 'test_load' | 'none';
export type IpLabel = 'P1' | 'P2' | 'ART' | 'PA' | 'CVP' | 'ICP' | 'LAP';
export type ChannelSource =
  | 'ecg_secondary'
  | 'cascade'
  | 'spo2'
  | 'co2'
  | 'ip1'
  | 'ip2'
  | 'st_trend'
  | 'vital_trend'
  | 'off';

export type MetronomeProfile =
  | 'adult_noairway'
  | 'adult_airway'
  | 'youth_noairway'
  | 'youth_airway';

export type OperatingMode = 'monitor' | 'manual' | 'aed' | 'pacer' | 'setup' | 'service';
export type AedPhase =
  | 'idle'
  | 'connect_electrodes'
  | 'initial_cpr'
  | 'push_analyze'
  | 'analyzing'
  | 'motion_detected'
  | 'pre_shock_cpr'
  | 'shock_advised_charging'
  | 'push_to_shock'
  | 'disarming'
  | 'shock_delivered'
  | 'no_shock_advised'
  | 'cpr';

export type InitialCprMode = 'off' | 'analyze_first' | 'cpr_first';
export type AutoAnalyzeMode = 'off' | 'after_1st_shock';
export type PulseCheckMode = 'never' | 'after_second_nsa' | 'after_every_nsa' | 'always';

export type ActiveOverlay =
  | 'none'
  | 'lead'
  | 'size'
  | 'channel2'
  | 'channel3'
  | 'alarms'
  | 'options'
  | 'event'
  | 'cpr'
  | 'nibp'
  | 'ip1'
  | 'ip2'
  | 'twelve_lead_entry'
  | 'twelve_lead_acquiring'
  | 'transmit'
  | 'user_test'
  | 'passcode'
  | 'setup'
  | 'service'
  | 'archives';

export interface RhythmMeta {
  id: RhythmId;
  nameEn: string;
  nameZh: string;
  category: 'normal' | 'block' | 'supraventricular' | 'ischemia' | 'lethal' | 'arrest';
  perfusing: boolean;
  shockable: boolean;
  cardiovert: boolean;
  hasQrs: boolean;
  defaultHr: number;
  irregular?: boolean;
  descriptionZh: string;
  descriptionEn: string;
}

export interface PatientConnections {
  therapyAccessory: TherapyAccessory;
  padsOnChest: boolean;
  ecgConnected: boolean;
  ecg12LeadAttached: boolean;
  looseEcgLead: string | null; // e.g., 'LA' or null
  spo2Connected: boolean;
  nibpConnected: boolean;
  co2Connected: boolean;
  ip1Connected: boolean;
  ip2Connected: boolean;
  tempConnected: boolean;
}

export interface PatientArtifacts {
  acInterference: boolean; // 50/60 Hz
  muscleTremor: boolean;
  cprCompressions: boolean;
  patientMotion: boolean; // triggers AED motion detection!
}

export interface PatientState {
  name: string;
  patientId: string;
  age: number;
  sex: 'M' | 'F' | '-';
  rhythm: RhythmId;
  stemiLocation: StemiLocation;
  heartRate: number;
  spo2: number;
  spco: number; // % carboxyhemoglobin (Masimo Rainbow)
  spmet: number; // % methemoglobin (Masimo Rainbow)
  systolic: number;
  diastolic: number;
  etco2: number; // mmHg
  respRate: number;
  co2Morphology: Co2Morphology;
  ip1Sys: number;
  ip1Dia: number;
  ip2Mean: number;
  temperature: number; // Celsius
  impedance: number; // Ohms (10-300 normal 50-110)
  pacingThresholdMa: number; // mA needed for electrical+mechanical capture
  epinephrineActive: boolean;
  amiodaroneActive: boolean;
  connections: PatientConnections;
  artifacts: PatientArtifacts;
}

export interface AlarmLimits {
  hrLow: number;
  hrHigh: number;
  spo2Low: number;
  etco2Low: number;
  etco2High: number;
  rrLow: number;
  rrHigh: number;
  nibpSysLow: number;
  nibpSysHigh: number;
  tempLow: number;
  tempHigh: number;
  spcoHigh: number;
  spmetHigh: number;
}

export interface ActiveAlarm {
  id: string;
  priority: 1 | 2 | 3; // 1 = VF/VT critical, 2 = QuickSet vital violation, 3 = Advisory/LeadsOff/Battery/Apnea
  code: string;
  messageEn: string;
  messageZh: string;
  parameter?: string;
  nonSilenceable?: boolean;
}

export interface SetupConfig {
  startupMode: 'manual' | 'aed';
  manualDefaultEnergy: number;
  aedEnergyProtocol: [number, number, number];
  cprMaxInitialCpr: boolean;
  cprMaxInitialCprMode: InitialCprMode;
  cprMaxInitialCprSec: number;
  cprMaxPreShockCpr: boolean;
  cprMaxPreShockCprSec: 0 | 15 | 30;
  cprMaxAutoAnalyze: boolean;
  cprMaxAutoAnalyzeMode: AutoAnalyzeMode;
  cprMaxStackedShocks: boolean;
  cprMaxPulseCheck: PulseCheckMode;
  cprMaxMotionDetect: boolean;
  cpssEnabled: boolean;
  cprIntervalSec: number;
  cprInterval2Sec: number;
  metronomeBpm: 100 | 104 | 110;
  syncAfterShock: 'async' | 'sync';
  leadColorStandard: LeadColorStandard;
  acFilterHz: 50 | 60;
  tempUnit: 'C' | 'F';
  co2Unit: 'mmHg' | 'kPa' | 'Vol%';
  alarmQuickSetMargin: 'narrow' | 'wide';
  voicePack: 'us_synth' | 'cr2_real';
  qrsToneSource: 'auto' | 'qrs' | 'off';
  pacerToneEnabled: boolean;
  keyClickEnabled: boolean;
  manualAccessFromAed: 'direct' | 'confirm';
}

export interface EventLogEntry {
  id: string;
  timestamp: string;
  elapsedSec: number;
  type: 'power' | 'event' | 'shock' | 'aed' | 'pacer' | 'alarm' | 'nibp' | '12lead' | 'transmit' | 'test';
  labelEn: string;
  labelZh: string;
  details?: string;
  vitalsSnapshot?: {
    hr: number | null;
    spo2: number | null;
    nibp: string;
    etco2: number | null;
    rhythm: RhythmId;
  };
}

export interface TwelveLeadMeasurements {
  hr: number;
  prMs: number | null;
  qrsMs: number;
  qtMs: number;
  qtcMs: number;
  pAxis: number | null;
  qrsAxis: number;
  tAxis: number;
  stjMm: Record<string, number>;
  maxStLead: string;
  maxStValue: number;
}

export interface TwelveLeadReport {
  id: string;
  timestamp: string;
  patientName: string;
  patientId: string;
  age: number;
  sex: 'M' | 'F' | '-';
  rhythmId: RhythmId;
  stemiLocation: StemiLocation;
  temperature: number;
  measurements: TwelveLeadMeasurements;
  category: 'NORMAL ECG' | 'BORDERLINE ECG' | 'ABNORMAL ECG';
  criticalAlert: string | null; // e.g. "*** ACUTE MI SUSPECTED ***"
  statements: string[];
  transmitted: boolean;
  bandwidthLabel: string;
}

export interface ThermalStrip {
  id: string;
  kind: 'strip' | '12lead' | 'code_summary' | 'user_test';
  timestamp: string;
  title: string;
  rhythmId: RhythmId;
  hr: number | null;
  lead: EcgLead;
  gain: EcgGain;
  speedMmSec: 25 | 12.5;
  spo2: number | null;
  etco2: number | null;
  nibp: string;
  twelveLead?: TwelveLeadReport;
  userTestResult?: {
    passed: boolean;
    checks: { name: string; status: 'PASS' | 'FAIL'; detail: string }[];
  };
  events?: EventLogEntry[];
  totalShocks?: number;
  powerOnTime?: string;
}

export interface TrendPoint {
  elapsedSec: number;
  hr: number | null;
  spo2: number | null;
  etco2: number | null;
  sys: number | null;
  dia: number | null;
  stj: number;
}

export interface DeviceState {
  powered: boolean;
  booting: boolean;
  powerOnAt: number | null;
  elapsedSec: number;
  mode: OperatingMode;
  sunVue: boolean;

  // Power & Battery
  battery1: number; // 0-100
  battery2: number; // 0-100
  battery1Present: boolean;
  battery2Present: boolean;
  auxPowerConnected: boolean;
  activeBattery: 1 | 2 | null;
  serviceFaultCode: string | null;
  printerPaperOut: boolean;
  printerDoorOpen: boolean;

  // Display & Channels
  ecgLead: EcgLead;
  ecgGain: EcgGain;
  ecgBandwidth: EcgBandwidth;
  channel2: ChannelSource;
  channel3: ChannelSource;
  channel2Lead: EcgLead;
  channel3Lead: EcgLead;
  co2Scale: 20 | 50 | 100;
  co2Filled: boolean;
  ip1Label: IpLabel;
  ip2Label: IpLabel;
  ip1Zeroed: boolean;
  ip2Zeroed: boolean;
  rainbowCycleIndex: 0 | 1 | 2; // 0=SpO2, 1=SpCO, 2=SpMet highlight

  // Defib & Sync
  energyJoules: number;
  defibState: 'idle' | 'charging' | 'charged' | 'disarming';
  chargeProgress: number; // 0..100
  chargedRemainingSec: number; // counts down from 60
  syncEnabled: boolean;
  shockCount: number;
  aedShockIndex: number; // 0, 1, 2 for 200->300->360
  shockFlashTick: number;
  syncHoldActive: boolean;

  // AED / SAS / cprMAX™ / CPSS state
  aedPhase: AedPhase;
  aedTimerSec: number;
  aedCprRemainingSec: number;
  aedCprKind: 'initial' | 'cpr1' | 'cpr2';
  aedHasShocked: boolean;
  aedStackCount: number;
  aedConsecutiveNsa: number;
  aedMotionElapsedSec: number;
  aedMotionBypassed: boolean;
  aedPromptRepeatSec: number;
  aedPreShockRemainingSec: number;
  aedInitialCprDone: boolean;
  aedDisarmReasonEn: string;
  aedDisarmReasonZh: string;
  aedCpssAlert: boolean;
  cpssConfirmSec: number;
  cpssManualAnnounced: boolean;

  // Pacing
  pacerActive: boolean;
  pacerMode: 'demand' | 'nondemand';
  pacerRate: number; // 40-170
  pacerCurrent: number; // 0-200
  pacerPaused: boolean; // 4:1 slow rate while held

  // CPR Metronome
  metronomeActive: boolean;
  metronomeProfile: MetronomeProfile;

  // NIBP
  nibpMeasuring: boolean;
  nibpCuffPressure: number;
  nibpAutoIntervalMin: number; // 0 = OFF
  nibpNextAutoSec: number;
  nibpInitialPressure: number;
  lastNibp: { sys: number; dia: number; map: number; time: string } | null;

  // Alarms
  alarmsEnabled: boolean;
  vfVtAlarmEnabled: boolean;
  alarmVolume: number; // 1..10 (never 0!)
  alarmSilenceRemainingSec: number;
  alarmSilenceTotalMin: number;
  alarmLimits: AlarmLimits;
  activeAlarms: ActiveAlarm[];
  apneaSeconds: number;

  // Navigation & Overlays
  overlay: ActiveOverlay;
  speedDialIndex: number;
  statusMessageEn: string;
  statusMessageZh: string;
  eventToast: string | null;
  passcodeBuffer: string;
  passcodeTarget: 'setup' | 'service' | null;
  passcodeError: boolean;

  // 12-Lead, Printing & Logs
  twelveLeadAcquiringSec: number;
  latest12Lead: TwelveLeadReport | null;
  stjLead: string | null;
  stjValueMm: number | null;
  transmitStatus: 'idle' | 'connecting' | 'sending' | 'sent' | 'failed';
  userTestProgress: number; // 0-100
  userTestRunning: boolean;
  printingActive: boolean;
  eventLog: EventLogEntry[];
  strips: ThermalStrip[];
  trends: TrendPoint[];
  setup: SetupConfig;
}
