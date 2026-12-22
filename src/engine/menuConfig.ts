import {
  ChannelSource,
  DeviceState,
  EcgGain,
  EcgLead,
  IpLabel,
  MetronomeProfile,
  PatientState,
  UiLanguage,
} from '../types/lifepak';
import {
  ALARM_SILENCE_OPTIONS,
  CLINICAL_EVENTS,
  ECG_GAINS,
  ECG_LEADS_12,
  ECG_LEADS_3_4,
  METRONOME_PROFILES,
  NIBP_AUTO_INTERVALS,
  NIBP_INITIAL_PRESSURES,
} from './constants';

export interface LpMenuOption {
  value: string;
  label: string;
}

export interface LpMenuRow {
  id: string;
  label: string;
  value?: string;
  hasArrow?: boolean;
  options?: LpMenuOption[];
  selectedOptionValue?: string;
  disabled?: boolean;
}

export interface LpMenuSpec {
  title: string;
  rows: LpMenuRow[];
  footer?: string;
}

export const HOME_DIAL_ZONES = [
  'hr',
  'spo2',
  'co2',
  'art',
  'nibp',
  'ch1',
  'ch2',
  'ch3',
] as const;

export type HomeDialZone = (typeof HOME_DIAL_ZONES)[number];

const CHANNEL_SOURCES: { id: ChannelSource; en: string; zh: string }[] = [
  { id: 'spo2', en: 'SpO2', zh: 'SpO2 脉搏波' },
  { id: 'co2', en: 'CO2', zh: 'CO2 呼吸波' },
  { id: 'cascade', en: 'Cascade', zh: '级联心电' },
  { id: 'ecg_secondary', en: 'ECG Lead', zh: '副导联心电' },
  { id: 'ip1', en: 'P1 (ART)', zh: '有创压 P1 (ART)' },
  { id: 'ip2', en: 'P2 (CVP)', zh: '有创压 P2 (CVP)' },
  { id: 'st_trend', en: 'STJ Trend', zh: 'STJ 趋势' },
  { id: 'vital_trend', en: 'Vital Trend', zh: '生命体征趋势' },
  { id: 'off', en: 'Off', zh: '关闭' },
];

export function getChannelSourceLabel(src: ChannelSource, lang: UiLanguage = 'en'): string {
  const item = CHANNEL_SOURCES.find((c) => c.id === src);
  if (!item) return src;
  return lang === 'zh' ? item.zh : item.en;
}

export function cycleValue<T>(list: readonly T[], current: T, delta: 1 | -1): T {
  const idx = list.indexOf(current);
  const base = idx < 0 ? 0 : idx;
  return list[(base + delta + list.length) % list.length];
}

const HR_LOW_OPTS = [30, 35, 40, 45, 50, 55, 60, 65, 70, 80, 90, 100];
const HR_HIGH_OPTS = [90, 100, 110, 120, 130, 140, 150, 160, 170, 180, 200, 220];
const SPO2_LOW_OPTS = [75, 80, 85, 88, 90, 92, 94, 95, 96];
const ALARM_VOL_OPTS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const AGE_OPTS = [1, 5, 10, 18, 25, 30, 35, 40, 45, 50, 54, 60, 65, 70, 75, 80, 85, 90];

export function buildActiveMenuSpec(
  device: DeviceState,
  patient: PatientState,
  uiLang: UiLanguage = 'en'
): LpMenuSpec | null {
  const zh = uiLang === 'zh';
  const leadList = patient.connections.ecg12LeadAttached ? ECG_LEADS_12 : ECG_LEADS_3_4;

  switch (device.overlay) {
    case 'lead':
    case 'size':
      return {
        title: zh ? '通道 1' : 'Channel 1',
        rows: [
          {
            id: 'lead',
            label: zh ? '导联' : 'Lead',
            value: device.ecgLead === 'Paddles' && zh ? '除颤板' : device.ecgLead,
            hasArrow: true,
            selectedOptionValue: device.ecgLead,
            options: leadList.map((l) => ({
              value: l,
              label: l === 'Paddles' && zh ? '除颤板 (Paddles)' : l,
            })),
          },
          {
            id: 'size',
            label: zh ? '增益' : 'Size',
            value: device.ecgGain === 0.25 ? '0.25' : device.ecgGain.toFixed(1),
            hasArrow: true,
            selectedOptionValue: String(device.ecgGain),
            options: ECG_GAINS.map((g) => ({
              value: String(g),
              label: g === 0.25 ? '0.25' : g.toFixed(1),
            })),
          },
          {
            id: 'bandwidth',
            label: zh ? '滤波带宽' : 'Filter',
            value: device.ecgBandwidth === 'diagnostic' ? '0.05-150 Hz' : '0.5-40 Hz',
            hasArrow: true,
            selectedOptionValue: device.ecgBandwidth,
            options: [
              { value: 'monitor', label: zh ? '监护 0.5-40 Hz' : '0.5-40 Hz (Mon)' },
              { value: 'diagnostic', label: zh ? '诊断 0.05-150 Hz' : '0.05-150 Hz (Diag)' },
            ],
          },
          { id: 'close', label: zh ? '关闭菜单' : 'Close' },
        ],
      };

    case 'channel2':
    case 'channel3': {
      const ch = device.overlay === 'channel2' ? 2 : 3;
      const src = ch === 2 ? device.channel2 : device.channel3;
      const secLead = ch === 2 ? device.channel2Lead : device.channel3Lead;
      const rows: LpMenuRow[] = [
        {
          id: 'source',
          label: zh ? '波形来源' : 'Waveform',
          value: getChannelSourceLabel(src, uiLang),
          hasArrow: true,
          selectedOptionValue: src,
          options: CHANNEL_SOURCES.map((c) => ({ value: c.id, label: zh ? c.zh : c.en })),
        },
      ];
      if (src === 'ecg_secondary') {
        rows.push({
          id: 'sec_lead',
          label: zh ? '心电导联' : 'ECG Lead',
          value: secLead,
          hasArrow: true,
          selectedOptionValue: secLead,
          options: leadList.map((l) => ({ value: l, label: l })),
        });
      }
      if (src === 'co2') {
        rows.push({
          id: 'co2_scale',
          label: zh ? 'CO2 量程' : 'CO2 Scale',
          value: `0-${device.co2Scale}`,
          hasArrow: true,
          selectedOptionValue: String(device.co2Scale),
          options: [20, 50, 100].map((s) => ({ value: String(s), label: `0-${s} mmHg` })),
        });
        rows.push({
          id: 'co2_style',
          label: zh ? 'CO2 显示样式' : 'CO2 Display',
          value: device.co2Filled ? (zh ? '填充' : 'Filled') : zh ? '线条' : 'Line',
          hasArrow: true,
          selectedOptionValue: device.co2Filled ? 'filled' : 'line',
          options: [
            { value: 'line', label: zh ? '线条 (Line)' : 'Line' },
            { value: 'filled', label: zh ? '实心填充 (Filled)' : 'Filled' },
          ],
        });
      }
      if (src === 'ip1' || src === 'ip2') {
        const ipCh = src === 'ip1' ? 1 : 2;
        rows.push({
          id: 'ip_zero',
          label: zh
            ? `P${ipCh} 调零 (${ipCh === 1 ? device.ip1Label : device.ip2Label})`
            : `Zero P${ipCh} (${ipCh === 1 ? device.ip1Label : device.ip2Label})`,
          value: (ipCh === 1 ? device.ip1Zeroed : device.ip2Zeroed)
            ? zh
              ? '已调零'
              : 'DONE'
            : zh
            ? '按压执行'
            : 'PRESS',
        });
      }
      rows.push({ id: 'close', label: zh ? '关闭菜单' : 'Close' });
      return {
        title: zh ? `通道 ${ch}` : `Channel ${ch}`,
        rows,
      };
    }

    case 'alarms':
      return {
        title: zh ? '报警设置' : 'Alarms',
        rows: [
          {
            id: 'quick_set',
            label: zh ? '一键快捷报警限' : 'Quick Set',
            value: zh ? '启用' : 'Activate',
          },
          {
            id: 'silence',
            label: zh ? '报警静音' : 'Silence Alarms',
            value:
              device.alarmSilenceRemainingSec > 0
                ? `${Math.ceil(device.alarmSilenceRemainingSec / 60)} ${zh ? '分钟' : 'min'}`
                : zh
                ? '2 分钟'
                : '2 min',
            hasArrow: true,
            selectedOptionValue: String(
              device.alarmSilenceRemainingSec > 0 ? device.alarmSilenceTotalMin || 2 : 2
            ),
            options: ALARM_SILENCE_OPTIONS.map((m) => ({
              value: String(m),
              label: zh ? `${m} 分钟` : `${m} min`,
            })),
          },
          {
            id: 'alarms_toggle',
            label: zh ? '参数报警开关' : 'Alarms',
            value: device.alarmsEnabled ? (zh ? '开启' : 'ON') : zh ? '关闭' : 'OFF',
            hasArrow: true,
            selectedOptionValue: device.alarmsEnabled ? 'on' : 'off',
            options: [
              { value: 'on', label: zh ? '开启 (ON)' : 'ON' },
              { value: 'off', label: zh ? '关闭 (OFF)' : 'OFF' },
            ],
          },
          {
            id: 'vfvt_toggle',
            label: zh ? 'VF/VT 致命报警' : 'VF/VT Alarm',
            value: device.vfVtAlarmEnabled ? (zh ? '开启' : 'ON') : zh ? '关闭' : 'OFF',
            hasArrow: true,
            selectedOptionValue: device.vfVtAlarmEnabled ? 'on' : 'off',
            options: [
              { value: 'on', label: zh ? '开启 (ON)' : 'ON' },
              { value: 'off', label: zh ? '关闭 (OFF)' : 'OFF' },
            ],
          },
          {
            id: 'alarm_vol',
            label: zh ? '报警音量' : 'Alarm Volume',
            value: String(device.alarmVolume),
            hasArrow: true,
            selectedOptionValue: String(device.alarmVolume),
            options: ALARM_VOL_OPTS.map((v) => ({ value: String(v), label: String(v) })),
          },
          {
            id: 'hr_low',
            label: zh ? '心率下限' : 'HR Low',
            value: `${device.alarmLimits.hrLow} bpm`,
            hasArrow: true,
            selectedOptionValue: String(device.alarmLimits.hrLow),
            options: HR_LOW_OPTS.map((v) => ({ value: String(v), label: `${v} bpm` })),
          },
          {
            id: 'hr_high',
            label: zh ? '心率上限' : 'HR High',
            value: `${device.alarmLimits.hrHigh} bpm`,
            hasArrow: true,
            selectedOptionValue: String(device.alarmLimits.hrHigh),
            options: HR_HIGH_OPTS.map((v) => ({ value: String(v), label: `${v} bpm` })),
          },
          {
            id: 'spo2_low',
            label: zh ? '血氧下限' : 'SpO2 Low',
            value: `${device.alarmLimits.spo2Low} %`,
            hasArrow: true,
            selectedOptionValue: String(device.alarmLimits.spo2Low),
            options: SPO2_LOW_OPTS.map((v) => ({ value: String(v), label: `${v} %` })),
          },
          { id: 'close', label: zh ? '关闭菜单' : 'Close' },
        ],
        footer: zh ? 'VF/VT 致命心律报警不可被静音' : 'VF/VT alarm is never silenced',
      };

    case 'options':
      return {
        title: zh ? '选项菜单' : 'Options',
        rows: [
          { id: 'patient', label: zh ? '患者信息...' : 'Patient...', value: patient.name },
          {
            id: 'archives',
            label: zh ? '打印归档...' : 'Archives...',
            value: zh ? `${device.strips.length} 份` : `${device.strips.length} rec`,
          },
          {
            id: 'pacing_mode',
            label: zh ? '起搏模式' : 'Pacing Mode',
            value:
              device.pacerMode === 'demand'
                ? zh
                  ? '按需型'
                  : 'Demand'
                : zh
                ? '非按需型'
                : 'Non-Demand',
            hasArrow: true,
            selectedOptionValue: device.pacerMode,
            options: [
              { value: 'demand', label: zh ? '按需型 (Demand)' : 'Demand' },
              { value: 'nondemand', label: zh ? '非按需型 (Non-Demand)' : 'Non-Demand' },
            ],
          },
          {
            id: 'sunvue',
            label: zh ? '显示模式' : 'Display Mode',
            value: device.sunVue ? (zh ? '日间黑白' : 'SunVue') : zh ? '全彩模式' : 'Full Color',
            hasArrow: true,
            selectedOptionValue: device.sunVue ? 'bw' : 'color',
            options: [
              { value: 'color', label: zh ? '全彩显示' : 'Full Color' },
              { value: 'bw', label: zh ? 'SunVue 日间黑白' : 'SunVue (B&W)' },
            ],
          },
          {
            id: 'alarm_vol',
            label: zh ? '报警音量' : 'Alarm Volume',
            value: String(device.alarmVolume),
            hasArrow: true,
            selectedOptionValue: String(device.alarmVolume),
            options: ALARM_VOL_OPTS.map((v) => ({ value: String(v), label: String(v) })),
          },
          {
            id: 'temp_unit',
            label: zh ? '体温单位' : 'Temp Units',
            value: `°${device.setup.tempUnit}`,
            hasArrow: true,
            selectedOptionValue: device.setup.tempUnit,
            options: [
              { value: 'C', label: '°C (摄氏)' },
              { value: 'F', label: '°F (华氏)' },
            ],
          },
          {
            id: 'user_test',
            label: zh ? '每日自检 (User Test)' : 'User Test',
            value: zh ? '10 J 自检' : '10 J Self-Test',
          },
          { id: 'setup_mode', label: zh ? '系统设置...' : 'Setup Mode...', value: '0000' },
          { id: 'service_mode', label: zh ? '工程师维护...' : 'Service Mode...', value: '5433' },
          { id: 'close', label: zh ? '关闭菜单' : 'Close' },
        ],
      };

    case 'event':
      return {
        title: zh ? '事件标记' : 'Event',
        rows: CLINICAL_EVENTS.map((ev) => ({
          id: ev.id,
          label: zh ? ev.zh : ev.en,
          value: zh ? ev.en : undefined,
        })),
        footer: zh ? '旋转滚轮选择，按压立即写入抢救日志' : 'Turn speed dial · Press to log event',
      };

    case 'cpr':
      return {
        title: zh ? 'CPR 节拍器' : 'CPR Metronome',
        rows: [
          ...(Object.keys(METRONOME_PROFILES) as MetronomeProfile[]).map((k) => ({
            id: k,
            label: zh ? METRONOME_PROFILES[k].labelZh : METRONOME_PROFILES[k].labelEn,
            value:
              device.metronomeActive && device.metronomeProfile === k
                ? `${METRONOME_PROFILES[k].ratio} [${zh ? '运行中' : 'ON'}]`
                : METRONOME_PROFILES[k].ratio,
          })),
          {
            id: 'stop',
            label: zh ? '停止节拍器' : 'Stop Metronome',
            value: device.metronomeActive ? (zh ? '运行中' : 'ACTIVE') : zh ? '已关闭' : 'OFF',
          },
          { id: 'close', label: zh ? '关闭菜单' : 'Close' },
        ],
        footer: zh
          ? `当前按压频率：${device.setup.metronomeBpm} 次/分`
          : `Rate: ${device.setup.metronomeBpm} compressions/min`,
      };

    case 'nibp':
      return {
        title: zh ? '无创血压 NIBP' : 'NIBP',
        rows: [
          {
            id: 'nibp_start',
            label: device.nibpMeasuring
              ? zh
                ? '停止测量'
                : 'Stop'
              : zh
              ? '开始测量'
              : 'Start',
          },
          {
            id: 'nibp_auto',
            label: zh ? '测量间隔' : 'Interval',
            value:
              device.nibpAutoIntervalMin === 0
                ? zh
                  ? '关闭'
                  : 'Off'
                : `${device.nibpAutoIntervalMin} ${zh ? '分钟' : 'min'}`,
            hasArrow: true,
            selectedOptionValue: String(device.nibpAutoIntervalMin),
            options: NIBP_AUTO_INTERVALS.map((m) => ({
              value: String(m),
              label: m === 0 ? (zh ? '关闭 (Off)' : 'Off') : zh ? `${m} 分钟` : `${m} min`,
            })),
          },
          {
            id: 'nibp_init',
            label: zh ? '初始充气压' : 'Initial pressure',
            value: `${device.nibpInitialPressure} mmHg`,
            hasArrow: true,
            selectedOptionValue: String(device.nibpInitialPressure),
            options: [...NIBP_INITIAL_PRESSURES].reverse().map((p) => ({
              value: String(p),
              label: `${p} mmHg`,
            })),
          },
          { id: 'close', label: zh ? '关闭菜单' : 'Close' },
        ],
      };

    case 'ip1':
    case 'ip2': {
      const ch = device.overlay === 'ip1' ? 1 : 2;
      const curLbl = ch === 1 ? device.ip1Label : device.ip2Label;
      return {
        title: zh ? `有创压力 P${ch}` : `Invasive Pressure P${ch}`,
        rows: [
          {
            id: 'ip_zero',
            label: zh ? `P${ch} 校零` : `Zero P${ch}`,
            value: (ch === 1 ? device.ip1Zeroed : device.ip2Zeroed)
              ? zh
                ? '已校零'
                : 'ZEROED'
              : zh
              ? '按压执行'
              : 'PRESS',
          },
          {
            id: 'ip_label',
            label: zh ? '通道标签' : 'Label',
            value: curLbl,
            hasArrow: true,
            selectedOptionValue: curLbl,
            options: MENU_CYCLES.ipLabels.map((lbl) => ({ value: lbl, label: lbl })),
          },
          { id: 'close', label: zh ? '关闭菜单' : 'Close' },
        ],
      };
    }

    case 'twelve_lead_entry':
      return {
        title: zh ? '12 导联患者信息' : '12-Lead Patient',
        rows: [
          {
            id: 'acquire',
            label: zh ? '立即采集 12 导联 ECG' : 'Acquire 12-Lead ECG',
            value: zh ? '开始' : 'START',
          },
          {
            id: 'age',
            label: zh ? '年龄' : 'Age',
            value: zh ? `${patient.age} 岁` : `${patient.age} yrs`,
            hasArrow: true,
            selectedOptionValue: String(patient.age),
            options: Array.from(new Set([...AGE_OPTS, patient.age]))
              .sort((a, b) => a - b)
              .map((a) => ({ value: String(a), label: zh ? `${a} 岁` : `${a} yrs` })),
          },
          {
            id: 'sex',
            label: zh ? '性别' : 'Sex',
            value:
              patient.sex === 'M'
                ? zh
                  ? '男'
                  : 'Male'
                : patient.sex === 'F'
                ? zh
                  ? '女'
                  : 'Female'
                : zh
                ? '未指定'
                : 'Unspecified',
            hasArrow: true,
            selectedOptionValue: patient.sex,
            options: [
              { value: 'M', label: zh ? '男 (Male)' : 'Male' },
              { value: 'F', label: zh ? '女 (Female)' : 'Female' },
              { value: '-', label: zh ? '未指定' : 'Unspecified' },
            ],
          },
          {
            id: 'bw',
            label: zh ? '频响带宽' : 'Frequency Response',
            value: device.ecgBandwidth === 'diagnostic' ? '0.05-150 Hz' : '0.5-40 Hz',
            hasArrow: true,
            selectedOptionValue: device.ecgBandwidth,
            options: [
              { value: 'diagnostic', label: '0.05-150 Hz' },
              { value: 'monitor', label: '0.5-40 Hz' },
            ],
          },
          { id: 'close', label: zh ? '取消' : 'Cancel' },
        ],
      };

    case 'transmit':
      return {
        title: zh ? '12 导联无线传输' : 'Transmit',
        rows: [
          {
            id: 'tx_pci',
            label: zh ? '胸痛中心导管室 (PCI)' : 'PCI Cath Lab (STEMI)',
            value: device.transmitStatus === 'sending' ? (zh ? '发送中...' : 'SENDING...') : zh ? '发送' : 'SEND',
          },
          { id: 'tx_ed', label: zh ? '急诊抢救室基站' : 'Emergency Dept Base', value: zh ? '发送' : 'SEND' },
          { id: 'tx_lifenet', label: zh ? 'LIFENET 云端归档' : 'LIFENET / CODE-STAT', value: zh ? '发送' : 'SEND' },
          { id: 'close', label: zh ? '取消' : 'Cancel' },
        ],
        footer: zh ? `状态：${device.transmitStatus.toUpperCase()}` : `Status: ${device.transmitStatus.toUpperCase()}`,
      };

    case 'passcode':
      return {
        title:
          device.passcodeTarget === 'service'
            ? zh
              ? '维护模式密码 (5433)'
              : 'Service Passcode (5433)'
            : zh
            ? '系统设置密码 (0000)'
            : 'Setup Passcode (0000)',
        rows: [
          ...['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => ({
            id: `digit_${d}`,
            label: zh ? '输入数字' : 'Enter Digit',
            value: d,
          })),
          { id: 'pass_clear', label: zh ? '清空重输' : 'Clear', value: device.passcodeBuffer.padEnd(4, '_') },
          { id: 'close', label: zh ? '取消' : 'Cancel' },
        ],
        footer: device.passcodeError
          ? zh
            ? '密码错误 — 请重新输入'
            : 'INVALID PASSCODE — TRY AGAIN'
          : `${zh ? '已输入' : 'Entered'}: ${device.passcodeBuffer.padEnd(4, '•').split('').join(' ')}`,
      };

    case 'setup':
      return {
        title: zh ? '系统设置 (Setup · cprMAX™)' : 'Setup Mode (cprMAX™)',
        rows: [
          {
            id: 'startup',
            label: zh ? '开机默认模式' : 'Power-On Mode',
            value: device.setup.startupMode === 'aed' ? 'AED' : zh ? '手动模式' : 'MANUAL',
            hasArrow: true,
            selectedOptionValue: device.setup.startupMode,
            options: [
              { value: 'manual', label: zh ? '手动模式 (Manual)' : 'Manual' },
              { value: 'aed', label: zh ? 'AED 自动模式' : 'AED' },
            ],
          },
          {
            id: 'auto_analyze',
            label: zh ? 'AED 自动分析' : 'Auto Analyze',
            value:
              device.setup.cprMaxAutoAnalyzeMode === 'after_1st_shock'
                ? zh
                  ? '首击后自动'
                  : 'AFTER 1ST'
                : zh
                ? '关闭 (手动按)'
                : 'OFF',
            hasArrow: true,
            selectedOptionValue: device.setup.cprMaxAutoAnalyzeMode,
            options: [
              { value: 'off', label: zh ? '关闭 (每次按 ANALYZE)' : 'OFF (Push Analyze)' },
              { value: 'after_1st_shock', label: zh ? '首次电击后自动分析' : 'After 1st Shock' },
            ],
          },
          {
            id: 'initial_cpr',
            label: zh ? '初始 CPR 策略' : 'Initial CPR',
            value:
              device.setup.cprMaxInitialCprMode === 'cpr_first'
                ? zh
                  ? '先做 CPR'
                  : 'CPR FIRST'
                : device.setup.cprMaxInitialCprMode === 'analyze_first'
                ? zh
                  ? '先分析心律'
                  : 'ANALYZE 1ST'
                : zh
                ? '关闭'
                : 'OFF',
            hasArrow: true,
            selectedOptionValue: device.setup.cprMaxInitialCprMode,
            options: [
              { value: 'off', label: zh ? '关闭 (OFF)' : 'OFF' },
              { value: 'analyze_first', label: zh ? '先分析 (Analyze First)' : 'Analyze First' },
              { value: 'cpr_first', label: zh ? '先 CPR (CPR First)' : 'CPR First' },
            ],
          },
          {
            id: 'preshock_cpr',
            label: zh ? '电击前充电 CPR' : 'Pre-Shock CPR',
            value: device.setup.cprMaxPreShockCprSec === 0 ? (zh ? '关闭' : 'OFF') : `${device.setup.cprMaxPreShockCprSec} s`,
            hasArrow: true,
            selectedOptionValue: String(device.setup.cprMaxPreShockCprSec),
            options: [
              { value: '0', label: zh ? '关闭 (OFF)' : 'OFF' },
              { value: '15', label: zh ? '15 秒 (边充电边按压)' : '15 sec' },
              { value: '30', label: zh ? '30 秒 (边充电边按压)' : '30 sec' },
            ],
          },
          {
            id: 'stacked_shocks',
            label: zh ? '连续电击协议' : 'Stacked Shocks',
            value: device.setup.cprMaxStackedShocks ? (zh ? '开启 (3连击)' : 'ON (3)') : zh ? '关闭 (1次+CPR)' : 'OFF (1)',
            hasArrow: true,
            selectedOptionValue: device.setup.cprMaxStackedShocks ? 'on' : 'off',
            options: [
              { value: 'off', label: zh ? '关闭 (AHA 单次电击)' : 'OFF (1 Shock → CPR)' },
              { value: 'on', label: zh ? '开启 (最多 3 次连击)' : 'ON (3-Shock Stack)' },
            ],
          },
          {
            id: 'pulse_check',
            label: zh ? '脉搏检查语音' : 'Pulse Check',
            value:
              device.setup.cprMaxPulseCheck === 'never'
                ? zh
                  ? '从不'
                  : 'NEVER'
                : device.setup.cprMaxPulseCheck === 'after_second_nsa'
                ? zh
                  ? '第2次NSA后'
                  : '2ND NSA'
                : device.setup.cprMaxPulseCheck === 'always'
                ? zh
                  ? '总是'
                  : 'ALWAYS'
                : zh
                ? '每次NSA后'
                : 'EVERY NSA',
            hasArrow: true,
            selectedOptionValue: device.setup.cprMaxPulseCheck,
            options: [
              { value: 'never', label: zh ? '从不 (AHA 默认)' : 'Never' },
              { value: 'after_every_nsa', label: zh ? '每次不建议电击后' : 'After Every NSA' },
              { value: 'after_second_nsa', label: zh ? '连续第2次NSA后' : 'After 2nd NSA' },
              { value: 'always', label: zh ? '总是 (电击与NSA后)' : 'Always' },
            ],
          },
          {
            id: 'cpr_time1',
            label: zh ? 'CPR 倒计时 (Time 1)' : 'CPR Time 1',
            value: `${device.setup.cprIntervalSec} s`,
            hasArrow: true,
            selectedOptionValue: String(device.setup.cprIntervalSec),
            options: [15, 30, 60, 90, 120, 180].map((s) => ({
              value: String(s),
              label: s === 120 ? (zh ? '120 秒 (2 分钟标准)' : '120 sec (2 min)') : `${s} s`,
            })),
          },
          {
            id: 'cpr_time2',
            label: zh ? 'NSA 后 CPR (Time 2)' : 'CPR Time 2',
            value: `${device.setup.cprInterval2Sec} s`,
            hasArrow: true,
            selectedOptionValue: String(device.setup.cprInterval2Sec),
            options: [15, 30, 60, 90, 120, 180].map((s) => ({
              value: String(s),
              label: s === 120 ? (zh ? '120 秒 (2 分钟标准)' : '120 sec (2 min)') : `${s} s`,
            })),
          },
          {
            id: 'cpss_toggle',
            label: zh ? 'CPSS 持续骤停监测' : 'CPSS Surveillance',
            value: device.setup.cpssEnabled ? (zh ? '开启' : 'ON') : zh ? '关闭' : 'OFF',
            hasArrow: true,
            selectedOptionValue: device.setup.cpssEnabled ? 'on' : 'off',
            options: [
              { value: 'on', label: zh ? '开启 (自动侦测 VF/VT)' : 'ON (Background VF/VT)' },
              { value: 'off', label: zh ? '关闭 (OFF)' : 'OFF' },
            ],
          },
          {
            id: 'motion',
            label: zh ? 'cprMAX 移动检测' : 'cprMAX Motion Detect',
            value: device.setup.cprMaxMotionDetect ? (zh ? '开启 (≤10s)' : 'ON (≤10s)') : zh ? '关闭' : 'OFF',
            hasArrow: true,
            selectedOptionValue: device.setup.cprMaxMotionDetect ? 'on' : 'off',
            options: [
              { value: 'on', label: zh ? '开启 (最多暂停 10 秒)' : 'ON (Max 10s Pause)' },
              { value: 'off', label: zh ? '关闭 (OFF)' : 'OFF' },
            ],
          },
          {
            id: 'lead_color',
            label: zh ? '导联色标标准' : 'Lead Color Code',
            value: device.setup.leadColorStandard.toUpperCase(),
            hasArrow: true,
            selectedOptionValue: device.setup.leadColorStandard,
            options: [
              { value: 'aha', label: 'AHA (美标)' },
              { value: 'iec', label: 'IEC (欧标)' },
            ],
          },
          {
            id: 'ac_hz',
            label: zh ? '交流工频滤波' : 'AC Line Filter',
            value: `${device.setup.acFilterHz} Hz`,
            hasArrow: true,
            selectedOptionValue: String(device.setup.acFilterHz),
            options: [
              { value: '50', label: '50 Hz' },
              { value: '60', label: '60 Hz' },
            ],
          },
          {
            id: 'post_sync',
            label: zh ? '同步电击后状态' : 'After Sync Shock',
            value: device.setup.syncAfterShock === 'sync' ? (zh ? '保持同步' : 'SYNC') : zh ? '退回非同步' : 'ASYNC',
            hasArrow: true,
            selectedOptionValue: device.setup.syncAfterShock,
            options: [
              { value: 'async', label: zh ? '自动退回非同步' : 'Return to Async' },
              { value: 'sync', label: zh ? '保持 SYNC 同步' : 'Remain in Sync' },
            ],
          },
          {
            id: 'co2_unit',
            label: zh ? 'CO2 单位' : 'CO2 Units',
            value: device.setup.co2Unit,
            hasArrow: true,
            selectedOptionValue: device.setup.co2Unit,
            options: [
              { value: 'mmHg', label: 'mmHg' },
              { value: 'kPa', label: 'kPa' },
              { value: 'Vol%', label: 'Vol%' },
            ],
          },
          {
            id: 'temp_unit',
            label: zh ? '体温单位' : 'Temp Units',
            value: `°${device.setup.tempUnit}`,
            hasArrow: true,
            selectedOptionValue: device.setup.tempUnit,
            options: [
              { value: 'C', label: '°C' },
              { value: 'F', label: '°F' },
            ],
          },
          {
            id: 'metro_bpm',
            label: zh ? 'CPR 节拍频率' : 'CPR Metronome Rate',
            value: `${device.setup.metronomeBpm} BPM`,
            hasArrow: true,
            selectedOptionValue: String(device.setup.metronomeBpm),
            options: [100, 104, 110].map((b) => ({ value: String(b), label: `${b} BPM` })),
          },
          {
            id: 'qrs_tone',
            label: zh ? '心跳 / 脉搏音' : 'Pulse / QRS Tone',
            value:
              device.setup.qrsToneSource === 'auto'
                ? zh
                  ? '自动 SpO2'
                  : 'AUTO'
                : device.setup.qrsToneSource === 'qrs'
                ? 'QRS'
                : zh
                ? '关闭'
                : 'OFF',
            hasArrow: true,
            selectedOptionValue: device.setup.qrsToneSource,
            options: [
              { value: 'auto', label: zh ? '自动 (SpO2 变调)' : 'Auto (SpO2)' },
              { value: 'qrs', label: zh ? '仅 QRS 提示音' : 'QRS Beep Only' },
              { value: 'off', label: zh ? '关闭' : 'Off' },
            ],
          },
          { id: 'close', label: zh ? '保存并退出' : 'Save & Exit' },
        ],
        footer: zh ? '设置已自动保存至本地' : 'Settings persist automatically',
      };

    case 'service':
      return {
        title: zh ? '维护模式 (5433)' : 'Service Mode (5433)',
        rows: [
          { id: 'test_post', label: zh ? '音频测试：开机自检音' : 'Audio Test: POST Chime', value: zh ? '播放' : 'PLAY' },
          { id: 'test_p1', label: zh ? '音频测试：1 级危急报警' : 'Audio Test: Priority 1', value: zh ? '播放' : 'PLAY' },
          { id: 'test_p3', label: zh ? '音频测试：3 级提示音' : 'Audio Test: Priority 3', value: zh ? '播放' : 'PLAY' },
          { id: 'test_voice', label: zh ? '音频测试：AED 语音' : 'Audio Test: AED Voice', value: zh ? '播放' : 'PLAY' },
          { id: 'user_test', label: zh ? '执行 10J 内部自检' : 'Run Internal 10J Test', value: zh ? '运行' : 'RUN' },
          {
            id: 'clear_fault',
            label: zh ? '清除故障维护码' : 'Clear Service Log',
            value: device.serviceFaultCode ?? (zh ? '正常' : 'OK'),
          },
          { id: 'close', label: zh ? '退出维护模式' : 'Exit Service Mode' },
        ],
        footer: `SW V4.2.15 · ${zh ? '累计电击' : 'Shocks'}: ${device.shockCount}`,
      };

    case 'archives':
      return {
        title: zh ? `打印归档 (${device.strips.length})` : `Archives (${device.strips.length})`,
        rows: [
          ...device.strips.slice(0, 7).map((s) => ({
            id: `strip_${s.id}`,
            label: s.title,
            value: s.timestamp,
          })),
          { id: 'close', label: zh ? '关闭菜单' : 'Close' },
        ],
        footer: zh ? '按压滚轮打开对应热敏纸带' : 'Press speed dial to open thermal strip',
      };

    default:
      return null;
  }
}

export const MENU_CYCLES = {
  leads34: ECG_LEADS_3_4,
  leads12: ECG_LEADS_12,
  gains: ECG_GAINS,
  channelSources: CHANNEL_SOURCES.map((c) => c.id),
  co2Scales: [20, 50, 100] as const,
  silenceMins: ALARM_SILENCE_OPTIONS,
  nibpIntervals: NIBP_AUTO_INTERVALS,
  nibpInitials: NIBP_INITIAL_PRESSURES,
  ipLabels: ['P1', 'P2', 'ART', 'PA', 'CVP', 'ICP', 'LAP'] as IpLabel[],
};

export type LeadListType = EcgLead[];
export type GainListType = EcgGain[];
