import { UiLanguage } from '../types/lifepak';

export interface Translations {
  appTitle: string;
  subtitle: string;
  disclaimerBadge: string;
  modeSandbox: string;
  modeScenario: string;
  modeQa: string;
  uiLangLabel: string;
  faceplateLangLabel: string;
  faceplateEn: string;
  faceplateZh: string;
  sunVue: string;
  volume: string;
  mute: string;
  unmute: string;
  resetSim: string;
  openInstructor: string;
  hideInstructor: string;
  openPrinter: string;
  disclaimerTitle: string;
  disclaimerLead: string;
  disclaimerPoint1Title: string;
  disclaimerPoint1Body: string;
  disclaimerPoint2Title: string;
  disclaimerPoint2Body: string;
  disclaimerPoint3Title: string;
  disclaimerPoint3Body: string;
  disclaimerAck: string;
  disclaimerShowAgain: string;

  // Hardware sections & tooltips
  connectorBayTitle: string;
  batteryBayTitle: string;
  auxPower: string;
  battery1: string;
  battery2: string;
  therapyPort: string;
  leadStandard: string;
  pouchesToggle: string;

  // Instructor Panel
  instructorTitle: string;
  tabPhysiology: string;
  tabConnections: string;
  tabDrugsAndCpr: string;
  tabFaults: string;
  rhythmSelect: string;
  stemiZone: string;
  heartRate: string;
  spo2Label: string;
  spcoLabel: string;
  spmetLabel: string;
  bpLabel: string;
  etco2Label: string;
  respRateLabel: string;
  co2ShapeLabel: string;
  tempLabel: string;
  impedanceLabel: string;
  captureThreshLabel: string;
  ip1Label: string;
  ip2Label: string;
  quickPresets: string;
  cprActiveBtn: string;
  motionArtifactBtn: string;
  acArtifactBtn: string;
  muscleArtifactBtn: string;

  // Scenarios
  scenariosTitle: string;
  startScenario: string;
  resetScenario: string;
  objectives: string;
  safetyAlerts: string;
  hint: string;
  score: string;
  completedBadge: string;

  // QA Bench
  qaTitle: string;
  qaAudioSection: string;
  qaSpo2Sweep: string;
  qaVoicePack: string;
  qaHardwareSection: string;
  qaAllLedTest: string;
  qaTriggerUserTest: string;
  qaTriggerServiceMode: string;
  qaTriggerSetupMode: string;

  // Reports
  printerTitle: string;
  noPrintsYet: string;
  printCurrentStrip: string;
  exportImage: string;
  browserPrint: string;
  close: string;
}

export const TRANSLATIONS: Record<UiLanguage, Translations> = {
  zh: {
    appTitle: 'LIFEPAK 15 V4 高保真模拟训练系统',
    subtitle: 'Stryker / Physio-Control 监护除颤仪 1:1 教学练习平台',
    disclaimerBadge: '仅限教学模拟 · 非医疗器械',
    modeSandbox: '自由沙盒练习',
    modeScenario: '临床情景考核 (10套)',
    modeQa: '音效与硬件测试台',
    uiLangLabel: '界面语言',
    faceplateLangLabel: '面板标注',
    faceplateEn: '真机英文',
    faceplateZh: '中文辅助',
    sunVue: 'SunVue 强光',
    volume: '总音量',
    mute: '静音',
    unmute: '取消静音',
    resetSim: '重置整机',
    openInstructor: '展开教官台',
    hideInstructor: '收起教官台',
    openPrinter: '热敏纸带 / 报告',
    disclaimerTitle: '官方免责声明与教学模拟须知',
    disclaimerLead: '在开始使用 LIFEPAK 15 模拟练习网站前，请仔细阅读并确认以下重要声明：',
    disclaimerPoint1Title: '1. 非真实医疗器械（Educational & Training Use Only）',
    disclaimerPoint1Body:
      '本网站为独立开发的医学教学与设备操作模拟软件，并非真实医疗器械，不具备任何临床诊断、生命体征监护或急救治疗能力。严禁将本软件用于任何真实患者的临床决策、诊断或急救处置。',
    disclaimerPoint2Title: '2. 临床操作规范与官方手册指引',
    disclaimerPoint2Body:
      '本模拟器不提供任何医疗建议，亦不替代当地医疗协议、AHA ACLS/PALS 或 ERC 复苏指南。操作真实 LIFEPAK 15 硬件前，必须完整阅读并遵守官方《LIFEPAK 15 Monitor/Defibrillator Operating Instructions》中的全部适应症、禁忌症、警告与注意事项。',
    disclaimerPoint3Title: '3. 知识产权与商标归属声明',
    disclaimerPoint3Body:
      'LIFEPAK®、LIFEPAK 15®、QUIK-COMBO®、REDI-PAK®、CODE SUMMARY™、CODE-STAT™、LIFENET®、SunVue™、ADAPTIV™、cprMAX™ 与 Shock Advisory System™ 为 Stryker Corporation / Physio-Control, Inc. 的注册商标或商标；Masimo® / Rainbow® SET 属 Masimo 所有；Microstream® / FilterLine® 属 Oridion / Medtronic 所有。本项目为独立非官方教学练习网站，与上述厂商无官方隶属或授权关系。',
    disclaimerAck: '我已阅读并理解上述免责声明，进入练习系统',
    disclaimerShowAgain: '查看免责声明',

    connectorBayTitle: '左侧传感器接口舱（点击插拔）',
    batteryBayTitle: '双锂电池仓与外接电源',
    auxPower: '外接 AC/DC 电源',
    battery1: '电池仓 1',
    battery2: '电池仓 2',
    therapyPort: '治疗电缆锁定口',
    leadStandard: '导联色标',
    pouchesToggle: '侧包配件',

    instructorTitle: '教官与患者生理仿真控制台',
    tabPhysiology: '心律与生命体征',
    tabConnections: '线缆与电极',
    tabDrugsAndCpr: 'CPR 与药物',
    tabFaults: '干扰与故障注入',
    rhythmSelect: '患者心律（25 种）',
    stemiZone: 'STEMI 梗死定位',
    heartRate: '心率 (HR)',
    spo2Label: '血氧饱和度 (SpO2)',
    spcoLabel: '碳氧血红蛋白 (SpCO)',
    spmetLabel: '高铁血红蛋白 (SpMet)',
    bpLabel: '无创血压 (Sys/Dia)',
    etco2Label: '呼末二氧化碳 (EtCO2)',
    respRateLabel: '呼吸频率 (RR)',
    co2ShapeLabel: 'CO2 波形形态',
    tempLabel: '核心体温 (TEMP)',
    impedanceLabel: '胸壁阻抗 (Ω)',
    captureThreshLabel: '起搏捕获阈值 (mA)',
    ip1Label: '有创压 P1 (ART)',
    ip2Label: '有创压 P2 (CVP/ICP)',
    quickPresets: '一键临床体征预设',
    cprActiveBtn: '模拟胸外按压 (CPR)',
    motionArtifactBtn: '患者体动干扰 (触发 AED 中断)',
    acArtifactBtn: '50/60Hz 工频干扰',
    muscleArtifactBtn: '肌电抖动伪差',

    scenariosTitle: '临床情景模拟与每日自检考核',
    startScenario: '载入此情景',
    resetScenario: '重置当前情景',
    objectives: '考核操作清单',
    safetyAlerts: '安全警示与违规记录',
    hint: '临床操作提示',
    score: '当前得分',
    completedBadge: '情景通关！',

    qaTitle: 'LIFEPAK 15 音效与硬件诊断测试台',
    qaAudioSection: '全量 29 项原版录音 & 硬件合成声效逐项试听',
    qaSpo2Sweep: 'SpO2 血氧变调脉搏音实时滑块扫频（50% → 100%）',
    qaVoicePack: 'AED 补充语音源',
    qaHardwareSection: '硬件指示灯、显示模式与隐藏菜单快捷测试',
    qaAllLedTest: '一键测试全部面板 LED（3秒）',
    qaTriggerUserTest: '执行每日自检 (OPTIONS → USER TEST)',
    qaTriggerServiceMode: '进入技师维护模式 (Service Mode · 5433)',
    qaTriggerSetupMode: '进入系统配置模式 (Setup Mode · 0000)',

    printerTitle: '100mm 热敏纸带 / 诊断报告浏览器',
    noPrintsYet: '暂无打印记录。按下机身左侧 PRINT、12-LEAD、CODE SUMMARY 或执行 USER TEST 即可生成真实 100mm 热敏报告。',
    printCurrentStrip: '打印当前心电条',
    exportImage: '下载纸带',
    browserPrint: '浏览器打印 / 存PDF',
    close: '关闭',
  },
  en: {
    appTitle: 'LIFEPAK 15 V4 High-Fidelity Simulator',
    subtitle: 'Stryker / Physio-Control Monitor/Defibrillator 1:1 Training Platform',
    disclaimerBadge: 'TRAINING SIMULATION ONLY · NOT A MEDICAL DEVICE',
    modeSandbox: 'Free Sandbox',
    modeScenario: 'Clinical Scenarios (10)',
    modeQa: 'Audio & Hardware QA Bench',
    uiLangLabel: 'Language',
    faceplateLangLabel: 'Panel Labels',
    faceplateEn: 'OEM English',
    faceplateZh: 'Bilingual Help',
    sunVue: 'SunVue Mode',
    volume: 'Master Vol',
    mute: 'Mute',
    unmute: 'Unmute',
    resetSim: 'Reset Device',
    openInstructor: 'Show Instructor',
    hideInstructor: 'Hide Instructor',
    openPrinter: 'Thermal Strips / Reports',
    disclaimerTitle: 'Official Educational Disclaimer & Trademark Notice',
    disclaimerLead: 'Please review and acknowledge the following legal and safety notices before using the LIFEPAK 15 Simulator:',
    disclaimerPoint1Title: '1. For Educational & Simulation Use Only — NOT a Medical Device',
    disclaimerPoint1Body:
      'This web application is an independent educational training simulator and is NOT a medical device. It provides no clinical diagnostic, patient monitoring, or therapeutic capability and must NEVER be used for real patient care.',
    disclaimerPoint2Title: '2. Clinical Judgment & Operating Instructions',
    disclaimerPoint2Body:
      'This simulator does not provide medical advice and does not replace local medical protocols, AHA ACLS/PALS, or ERC guidelines. Always consult the official Stryker LIFEPAK 15 Monitor/Defibrillator Operating Instructions for complete indications, contraindications, warnings, and cautions prior to clinical operation.',
    disclaimerPoint3Title: '3. Trademark Attribution',
    disclaimerPoint3Body:
      'LIFEPAK®, LIFEPAK 15®, QUIK-COMBO®, REDI-PAK®, CODE SUMMARY™, CODE-STAT™, LIFENET®, SunVue™, ADAPTIV™, cprMAX™, and Shock Advisory System™ are registered trademarks or trademarks of Stryker Corporation / Physio-Control, Inc. Masimo® and Rainbow® SET are trademarks of Masimo Corporation. Microstream® and FilterLine® are trademarks of Oridion / Medtronic. This project is not affiliated with, endorsed by, or sponsored by Stryker Corporation.',
    disclaimerAck: 'I Acknowledge & Enter Simulator',
    disclaimerShowAgain: 'Disclaimer',

    connectorBayTitle: 'Left Sensor Connector Bay (Click to Plug/Unplug)',
    batteryBayTitle: 'Dual Li-Ion Battery Wells & Aux Power',
    auxPower: 'External AC/DC Power',
    battery1: 'Battery Well 1',
    battery2: 'Battery Well 2',
    therapyPort: 'Therapy Connector Port',
    leadStandard: 'Lead Color Code',
    pouchesToggle: 'Side Pouches',

    instructorTitle: 'Instructor & Patient Physiology Console',
    tabPhysiology: 'Rhythm & Vitals',
    tabConnections: 'Cables & Leads',
    tabDrugsAndCpr: 'CPR & Drugs',
    tabFaults: 'Artifacts & Faults',
    rhythmSelect: 'Patient Rhythm (25 Rhythms)',
    stemiZone: 'STEMI Territory',
    heartRate: 'Heart Rate (HR)',
    spo2Label: 'Oxygen Saturation (SpO2)',
    spcoLabel: 'Carboxyhemoglobin (SpCO)',
    spmetLabel: 'Methemoglobin (SpMet)',
    bpLabel: 'NIBP (Sys / Dia)',
    etco2Label: 'End-Tidal CO2 (EtCO2)',
    respRateLabel: 'Respiratory Rate (RR)',
    co2ShapeLabel: 'Capnogram Morphology',
    tempLabel: 'Core Temp (TEMP)',
    impedanceLabel: 'Transthoracic Impedance (Ω)',
    captureThreshLabel: 'Pacing Capture Threshold (mA)',
    ip1Label: 'Invasive Pressure P1 (ART)',
    ip2Label: 'Invasive Pressure P2 (CVP/ICP)',
    quickPresets: 'One-Click Clinical Presets',
    cprActiveBtn: 'Simulate Chest Compressions (CPR)',
    motionArtifactBtn: 'Patient Motion (Triggers AED Interrupt)',
    acArtifactBtn: '50/60 Hz AC Interference',
    muscleArtifactBtn: 'Muscle Tremor Artifact',

    scenariosTitle: 'Clinical Training Scenarios & Daily Check',
    startScenario: 'Load Scenario',
    resetScenario: 'Restart Scenario',
    objectives: 'Evaluation Checklist',
    safetyAlerts: 'Safety Warnings & Violations',
    hint: 'Clinical Hint',
    score: 'Score',
    completedBadge: 'Scenario Completed!',

    qaTitle: 'LIFEPAK 15 Audio & Hardware Diagnostic Bench',
    qaAudioSection: 'All 29 OEM Recordings & Synthesized Hardware Tones',
    qaSpo2Sweep: 'Live SpO2 Pitch-Modulated Pulse Sweep (50% → 100%)',
    qaVoicePack: 'Supplemental AED Voice Pack',
    qaHardwareSection: 'LED Matrix, Display Modes & Hidden Mode Quick-Launch',
    qaAllLedTest: 'Flash All Hardware LEDs (3s)',
    qaTriggerUserTest: 'Run Daily User Test (OPTIONS → USER TEST)',
    qaTriggerServiceMode: 'Open Service Mode (Passcode 5433)',
    qaTriggerSetupMode: 'Open Setup Mode (Passcode 0000)',

    printerTitle: '100mm Thermal Strip & Diagnostic Report Viewer',
    noPrintsYet: 'No strips printed yet. Press PRINT, 12-LEAD, CODE SUMMARY, or run USER TEST to generate authentic 100mm thermal records.',
    printCurrentStrip: 'Print Live Strip',
    exportImage: 'Export Record',
    browserPrint: 'Print / Save PDF',
    close: 'Close',
  },
};

export const FACEPLATE_ZH_LABELS: Record<string, string> = {
  '12-LEAD': '12导联',
  TRANSMIT: '传输',
  'CODE SUMMARY': '代码摘要',
  PRINT: '打印',
  ON: '电源',
  CPR: '心肺复苏',
  ANALYZE: 'AED分析',
  LEAD: '导联',
  SIZE: '增益',
  SYNC: '同步',
  NIBP: '血压',
  ALARMS: '报警',
  OPTIONS: '选项',
  EVENT: '事件',
  'HOME SCREEN': '主屏',
  'ENERGY SELECT': '能量选择',
  CHARGE: '充电',
  SHOCK: '电击',
  PACER: '起搏',
  RATE: '频率',
  CURRENT: '电流',
  PAUSE: '4:1暂停',
  'SPEED DIAL': '飞梭旋钮',
};
