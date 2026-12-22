import React, { useRef, useState } from 'react';
import { ChannelSource, DeviceState, EcgLead, FaceplateLanguage, PatientState, UiLanguage } from '../../types/lifepak';
import { METRONOME_PROFILES, RHYTHM_CATALOG } from '../../engine/constants';
import { formatClock, formatElapsed, getDisplayedHr, getPacingStatus } from '../../engine/deviceEngine';
import { buildActiveMenuSpec, HOME_DIAL_ZONES } from '../../engine/menuConfig';
import { useLifepakWaveforms } from './WaveformCanvas';

export interface ScreenCallbacks {
  onRWaveDetected: (source: 'ecg' | 'pacer') => void;
  onPacerPulse: () => void;
}

interface Lifepak15ScreenProps {
  device: DeviceState;
  patient: PatientState;
  uiLang: UiLanguage;
  faceplateLang: FaceplateLanguage;
  menuCursor: number;
  menuEditing: boolean;
  subMenuCursor: number;
  callbacks: ScreenCallbacks;
}

export const Lifepak15Screen: React.FC<Lifepak15ScreenProps> = ({
  device,
  patient,
  uiLang,
  faceplateLang,
  menuCursor,
  menuEditing,
  subMenuCursor,
  callbacks,
}) => {
  const ch1Ref = useRef<HTMLCanvasElement | null>(null);
  const ch2Ref = useRef<HTMLCanvasElement | null>(null);
  const ch3Ref = useRef<HTMLCanvasElement | null>(null);
  const signalBarRef = useRef<HTMLDivElement | null>(null);

  const [liveHr, setLiveHr] = useState<number | null>(null);
  const zh = uiLang === 'zh';

  useLifepakWaveforms(
    { ch1: ch1Ref, ch2: ch2Ref, ch3: ch3Ref },
    {
      device,
      patient,
      onRWaveDetected: callbacks.onRWaveDetected,
      onPacerPulse: callbacks.onPacerPulse,
      onSignalBarUpdate: (pct) => {
        if (signalBarRef.current) {
          signalBarRef.current.style.height = `${pct.toFixed(0)}%`;
        }
      },
      onLiveHrUpdate: setLiveHr,
    }
  );

  const fallbackHr = getDisplayedHr(device, patient);
  const displayedHr = liveHr !== null ? liveHr : fallbackHr.value;
  const pace = getPacingStatus(device, patient);
  const meta = RHYTHM_CATALOG[patient.rhythm];

  const formatCo2 = (mmHg: number) => {
    if (device.setup.co2Unit === 'kPa') return (mmHg * 0.1333).toFixed(1);
    if (device.setup.co2Unit === 'Vol%') return ((mmHg / 760) * 100).toFixed(1);
    return String(Math.round(mmHg));
  };

  const formatTemp = (c: number) => {
    if (!patient.connections.tempConnected) return '---';
    if (c < 24.8 || c > 45.2) return 'CHK';
    if (device.setup.tempUnit === 'F') return ((c * 9) / 5 + 32).toFixed(1);
    return c.toFixed(1);
  };

  const hasParamAlarm = (param: string) => device.activeAlarms.some((a) => a.parameter === param);
  const topAlarm = device.activeAlarms[0] ?? null;

  const activeHomeZone =
    device.overlay === 'none' && device.defibState === 'idle' && device.speedDialIndex >= 0
      ? HOME_DIAL_ZONES[
          ((device.speedDialIndex % HOME_DIAL_ZONES.length) + HOME_DIAL_ZONES.length) % HOME_DIAL_ZONES.length
        ]
      : null;

  const battLevel = (pct: number, present: boolean) => {
    if (!present) return 0;
    if (pct > 75) return 4;
    if (pct > 50) return 3;
    if (pct > 25) return 2;
    if (pct > 5) return 1;
    return 0;
  };

  const renderChannelTag = (src: ChannelSource, secLead: EcgLead) => {
    switch (src) {
      case 'spo2':
        return 'SpO2';
      case 'co2':
        return 'CO2';
      case 'cascade':
        return 'II';
      case 'ecg_secondary':
        return secLead;
      case 'ip1':
        return device.ip1Label;
      case 'ip2':
        return device.ip2Label;
      case 'st_trend':
        return 'STJ';
      case 'vital_trend':
        return 'TRND';
      default:
        return '';
    }
  };

  const renderTrendSvg = (kind: 'st_trend' | 'vital_trend') => {
    const pts = device.trends.slice(-24);
    const strokeMain = device.sunVue ? '#000000' : '#72e03b';
    if (pts.length < 2) {
      return <div className="lp-real-trend-empty">{kind === 'st_trend' ? 'STJ TREND' : 'VITAL TREND'}</div>;
    }
    const w = 260;
    const h = 58;
    const pathFor = (getter: (t: (typeof pts)[number]) => number | null, min: number, max: number) => {
      const coords: string[] = [];
      pts.forEach((p, idx) => {
        const v = getter(p);
        if (v === null) return;
        const x = (idx / Math.max(1, pts.length - 1)) * w;
        const y = h - Math.max(0, Math.min(1, (v - min) / (max - min))) * (h - 8) - 4;
        coords.push(`${x.toFixed(1)},${y.toFixed(1)}`);
      });
      return coords.length > 1 ? `M${coords.join(' L')}` : '';
    };
    return (
      <svg viewBox={`0 0 ${w} ${h}`} className="lp-real-trend-svg">
        <line x1="0" y1={h / 2} x2={w} y2={h / 2} stroke={device.sunVue ? '#888' : '#333'} strokeDasharray="3 3" />
        {kind === 'st_trend' ? (
          <path d={pathFor((t) => t.stj, -3, 5)} fill="none" stroke={device.sunVue ? '#000' : '#ef4444'} strokeWidth="1.6" />
        ) : (
          <>
            <path d={pathFor((t) => t.hr, 30, 200)} fill="none" stroke={strokeMain} strokeWidth="1.5" />
            <path d={pathFor((t) => t.spo2, 60, 100)} fill="none" stroke={device.sunVue ? '#000' : '#76c2ff'} strokeWidth="1.4" />
          </>
        )}
      </svg>
    );
  };

  // === 1. POWER OFF ===
  if (!device.powered) {
    return <div className="lp-real-lcd is-off" />;
  }

  // === 2. AUTHENTIC LIFEPAK 15 BOOT SPLASH ===
  if (device.booting) {
    return (
      <div className="lp-real-lcd is-booting">
        <div className="lp-boot-card">
          <img
            src="./logos/physio-control-logo.png"
            alt="Physio-Control"
            className="lp-boot-physio-img"
            draggable={false}
          />
          <div className="lp-boot-lp15">LIFEPAK 15</div>
          <div className="lp-boot-sub">MONITOR/DEFIBRILLATOR</div>
        </div>

        <div className="lp-boot-bottom">
          <div className="lp-boot-copy">
            <div className="lp-boot-selftest">Self Test in progress...</div>
            <div>© Physio-Control, Inc. 2016</div>
            <div>All Rights Reserved</div>
            <div>3313494-010</div>
          </div>
          <img
            src="./logos/masimo-set-rainbow.svg"
            alt="Masimo SET rainbow"
            className="lp-boot-masimo-img"
            draggable={false}
          />
        </div>
      </div>
    );
  }

  const menuSpec = buildActiveMenuSpec(device, patient, uiLang);

  // Layer 3 strict priority:
  //  1. Active HV defib (charging / armed) or blocking analysis / user test / 12-lead
  //  2. Open LIFEPAK 15 menu (CPR, Alarms, Options, Lead, Size, Event...) — NEVER blocked by passive AED!
  //  3. Passive AED guidance panel (Start CPR, Connect Electrodes, Push Analyze, Motion Detected)
  const hasBlockingDefibOrTest =
    device.defibState === 'charging' ||
    device.defibState === 'charged' ||
    device.overlay === 'user_test' ||
    device.overlay === 'twelve_lead_acquiring' ||
    (device.mode === 'aed' &&
      (device.aedPhase === 'analyzing' ||
        device.aedPhase === 'shock_advised_charging' ||
        device.aedPhase === 'pre_shock_cpr' ||
        device.aedPhase === 'disarming' ||
        device.aedPhase === 'shock_delivered'));

  const showMenuModal = !hasBlockingDefibOrTest && Boolean(menuSpec);

  const showAedPassiveModal =
    !hasBlockingDefibOrTest &&
    !showMenuModal &&
    device.mode === 'aed' &&
    (device.aedPhase === 'connect_electrodes' ||
      device.aedPhase === 'initial_cpr' ||
      device.aedPhase === 'motion_detected' ||
      device.aedPhase === 'no_shock_advised' ||
      device.aedPhase === 'cpr' ||
      device.aedPhase === 'push_analyze');

  const showProgressBox = hasBlockingDefibOrTest || showAedPassiveModal;

  const isPreShockCprView = device.mode === 'aed' && device.aedPhase === 'pre_shock_cpr';
  const isChargedArmedView = device.defibState === 'charged' && !isPreShockCprView;
  const isChargingBarView = device.defibState === 'charging' && !isPreShockCprView;

  // CPSS background surveillance active badge (official manual: OFF during active analysis or CPR!)
  const cpssActiveNow =
    device.setup.cpssEnabled &&
    device.defibState === 'idle' &&
    ((device.mode === 'aed' && device.aedPhase === 'push_analyze') ||
      (device.mode === 'manual' && device.vfVtAlarmEnabled));

  const currentChargedJ = Math.round((device.energyJoules * device.chargeProgress) / 100);
  const bottomNotice = device.eventToast
    ? device.eventToast
    : topAlarm
    ? zh && (faceplateLang === 'zh' || uiLang === 'zh')
      ? topAlarm.messageZh
      : topAlarm.messageEn
    : device.pacerActive
    ? zh
      ? `起搏 ${device.pacerMode === 'demand' ? '按需' : '非按需'} · ${device.pacerRate} 次/分 · ${device.pacerCurrent} mA · ${
          pace.captured ? '已夺获' : '未夺获'
        }`
      : `PACER ${device.pacerMode.toUpperCase()} · ${device.pacerRate} ppm · ${device.pacerCurrent} mA · ${
          pace.captured ? 'CAPTURED' : 'NO CAPTURE'
        }`
    : null;

  return (
    <div className={`lp-real-lcd ${device.sunVue ? 'is-bw' : ''}`}>
      {/* =====================================================================
          LAYER 1 (BASE): FULL-WIDTH TOP HEADER BAR (HR ♥ + CENTERED CLOCK)
          ===================================================================== */}
      <div
        className={`lp-topbar-full ${hasParamAlarm('hr') ? 'is-hr-alarm' : ''} ${
          activeHomeZone === 'hr' ? 'is-hr-dial-top' : ''
        }`}
      >
        <div className="lp-tb-hr-seg">
          <span>HR</span>
          <span className="lp-pblk-heart">♥</span>
        </div>
        <div className="lp-tb-right-seg">
          <div className="lp-rtop-badges">
            {device.syncEnabled && <span className="lp-rtop-tag">SYNC</span>}
            {cpssActiveNow && <span className="lp-rtop-tag">CPSS</span>}
            {device.pacerActive && (
              <span className="lp-rtop-tag">
                {device.pacerPaused
                  ? `PAUSE ${Math.max(10, Math.round(device.pacerRate / 4))}`
                  : `PACE ${device.pacerRate}/${device.pacerCurrent}mA`}
              </span>
            )}
            {device.metronomeActive && (
              <span className="lp-rtop-tag">CPR {METRONOME_PROFILES[device.metronomeProfile].ratio}</span>
            )}
            {device.alarmSilenceRemainingSec > 0 && (
              <span className="lp-rtop-tag">SIL {formatElapsed(device.alarmSilenceRemainingSec).slice(3)}</span>
            )}
          </div>
          <div className="lp-rtop-clock">{formatClock()}</div>
        </div>
      </div>

      {/* =====================================================================
          LAYER 1 (BASE BODY): 21.4% LEFT PARAMS | 78.6% RIGHT WAVE FIELD
          (Alarm limits sit INSIDE right field so amber-orange Speed Dial box
           wraps BOTH limits + waveform, 1:1 matching 滚轮选择 2.png!)
          ===================================================================== */}
      <div className="lp-main-grid">
        {/* === LEFT PARAMETER COLUMN (5 EQUAL 20% ROWS) === */}
        <div className="lp-col-left">
          {/* ROW 1: HR VALUE */}
          <div
            className={`lp-pblk is-hr is-first ${hasParamAlarm('hr') ? 'is-alarm-red' : ''} ${
              activeHomeZone === 'hr' ? 'is-dial-sel-hr' : ''
            }`}
          >
            <div className="lp-pblk-bd">
              <span className="lp-big-num">{displayedHr === null ? '---' : displayedHr}</span>
            </div>
          </div>

          {/* ROW 2: SpO2 / Masimo Rainbow */}
          <div
            className={`lp-pblk is-spo2 ${hasParamAlarm('spo2') ? 'is-alarm-red' : ''} ${
              activeHomeZone === 'spo2' ? 'is-dial-sel' : ''
            }`}
          >
            <div className="lp-pblk-hd">
              <span>
                {device.rainbowCycleIndex === 1
                  ? 'SpCO'
                  : device.rainbowCycleIndex === 2
                  ? 'SpMet'
                  : 'SpO2'}
              </span>
              <span>%</span>
            </div>
            <div className="lp-pblk-bd is-spo2-bd">
              <div className="lp-spo2-vertbar">
                <div ref={signalBarRef} />
              </div>
              <span className="lp-big-num">
                {!patient.connections.spo2Connected
                  ? '---'
                  : device.rainbowCycleIndex === 1
                  ? patient.spco.toFixed(0)
                  : device.rainbowCycleIndex === 2
                  ? patient.spmet.toFixed(1)
                  : meta.perfusing || pace.captured
                  ? patient.spo2
                  : '---'}
              </span>
            </div>
          </div>

          {/* ROW 3: CO2 */}
          <div
            className={`lp-pblk is-co2 ${hasParamAlarm('co2') ? 'is-alarm-red' : ''} ${
              activeHomeZone === 'co2' ? 'is-dial-sel' : ''
            }`}
          >
            <div className="lp-pblk-hd">
              <span>CO2</span>
              <span>{device.setup.co2Unit}</span>
            </div>
            <div className="lp-pblk-bd is-co2-bd">
              <span className="lp-rr-num">{patient.connections.co2Connected ? patient.respRate : '--'}</span>
              <span className="lp-big-num">
                {patient.connections.co2Connected && patient.co2Morphology !== 'apnea' && patient.respRate > 0
                  ? formatCo2(patient.etco2)
                  : '---'}
              </span>
            </div>
          </div>

          {/* ROW 4: ART / IP1 (or TEMP) */}
          <div
            className={`lp-pblk is-art ${hasParamAlarm('temp') && !patient.connections.ip1Connected ? 'is-alarm-red' : ''} ${
              activeHomeZone === 'art' ? 'is-dial-sel' : ''
            }`}
          >
            <div className="lp-pblk-hd">
              <span>{patient.connections.ip1Connected ? device.ip1Label : 'TEMP'}</span>
              <span>{patient.connections.ip1Connected ? 'mmHg' : `°${device.setup.tempUnit}`}</span>
            </div>
            <div className="lp-pblk-bd is-stack-bd">
              {patient.connections.ip1Connected ? (
                device.ip1Zeroed ? (
                  <>
                    <span className="lp-med-num">{patient.ip1Sys}</span>
                    <span className="lp-med-num">{patient.ip1Dia}</span>
                  </>
                ) : (
                  <>
                    <span className="lp-med-num">---</span>
                    <span className="lp-med-num">ZERO</span>
                  </>
                )
              ) : (
                <>
                  <span className="lp-med-num">{formatTemp(patient.temperature)}</span>
                  <span className="lp-sub-mini">
                    {device.stjLead && device.stjValueMm !== null
                      ? `STJ ${device.stjLead} ${device.stjValueMm >= 0 ? '+' : ''}${device.stjValueMm.toFixed(1)}`
                      : patient.connections.spo2Connected && patient.spco >= 5
                      ? `SpCO ${patient.spco.toFixed(0)}%`
                      : ''}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* ROW 5: NIBP */}
          <div
            className={`lp-pblk is-nibp ${hasParamAlarm('nibp') ? 'is-alarm-red' : ''} ${
              activeHomeZone === 'nibp' ? 'is-dial-sel' : ''
            }`}
          >
            <div className="lp-pblk-hd">
              <span>NIBP</span>
              <span>mmHg</span>
            </div>
            <div className="lp-pblk-bd is-nibp-bd">
              {device.nibpMeasuring ? (
                <div className="lp-nibp-vals">
                  <span className="lp-med-num">{device.nibpCuffPressure}</span>
                  <span className="lp-sub-mini">CUFF</span>
                </div>
              ) : device.lastNibp ? (
                <>
                  <div className="lp-nibp-meta">
                    <span className="lp-nibp-time">{device.lastNibp.time}</span>
                    <span className="lp-nibp-map">{device.lastNibp.map}</span>
                  </div>
                  <div className="lp-nibp-vals">
                    <span className="lp-med-num">{device.lastNibp.sys}</span>
                    <span className="lp-med-num">{device.lastNibp.dia}</span>
                  </div>
                </>
              ) : (
                <div className="lp-nibp-vals">
                  <span className="lp-med-num">---</span>
                  <span className="lp-med-num">---</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* === RIGHT WAVE FIELD (INCLUDES ALARM LIMITS ON LEFT + 3 ALIGNED WAVE CHANNELS) === */}
        <div className="lp-right-field">
          {/* 5-ROW ALARM LIMITS STRIP ALIGNED 1:1 WITH LEFT 5 PARAMETER ROWS */}
          <div className="lp-limits-float" aria-hidden="true">
            <div className="lp-lim-cell is-hr">
              <span>{device.alarmsEnabled ? device.alarmLimits.hrHigh : ''}</span>
              <span>{device.alarmsEnabled ? device.alarmLimits.hrLow : ''}</span>
            </div>
            <div className="lp-lim-cell is-spo2">
              <span>100</span>
              <span>{device.alarmLimits.spo2Low}</span>
            </div>
            <div className="lp-lim-cell is-co2">
              <span>{device.alarmLimits.etco2High}</span>
              <span>{device.alarmLimits.etco2Low}</span>
            </div>
            <div className="lp-lim-cell is-white">
              <span>200</span>
              <span>50</span>
              <span>150</span>
              <span>20</span>
            </div>
            <div className="lp-lim-cell is-white">
              <span>{device.alarmLimits.nibpSysHigh}</span>
              <span>{device.alarmLimits.nibpSysLow}</span>
              <span>150</span>
              <span>20</span>
            </div>
          </div>

          {/* 3 WAVEFORM CHANNELS (ORANGE HIGHLIGHT WRAPS BOTH LIMITS + WAVEFORM!) */}
          <div className="lp-col-waves">
            {/* CHANNEL 1: ECG (Aligned horizontally with HR 70!) */}
            <div className={`lp-wlane is-ch1 ${activeHomeZone === 'ch1' ? 'is-dial-sel' : ''}`}>
              <span className="lp-ch1-lead-id">
                {device.ecgLead} ×{device.ecgGain === 0.25 ? '0.25' : device.ecgGain.toFixed(1)}
              </span>
              <canvas ref={ch1Ref} className="q-canvas" />
            </div>

            {/* CHANNEL 2: SpO2 */}
            <div className={`lp-wlane is-ch2 ${activeHomeZone === 'ch2' ? 'is-dial-sel' : ''}`}>
              {device.channel2 === 'st_trend' || device.channel2 === 'vital_trend' ? (
                renderTrendSvg(device.channel2)
              ) : (
                <canvas ref={ch2Ref} className="q-canvas" />
              )}
              <span className="lp-wright-lbl is-spo2">{renderChannelTag(device.channel2, device.channel2Lead)}</span>
            </div>

            {/* CHANNEL 3: CO2 (HORIZONTAL TICK DASHES ONLY ON RIGHT — ALIGNED WITH WAVE!) */}
            <div className={`lp-wlane is-ch3 ${activeHomeZone === 'ch3' ? 'is-dial-sel' : ''}`}>
              {device.channel3 === 'st_trend' || device.channel3 === 'vital_trend' ? (
                renderTrendSvg(device.channel3)
              ) : (
                <canvas ref={ch3Ref} className="q-canvas" />
              )}
              {device.channel3 === 'co2' ? (
                <div className="lp-co2-scale" aria-hidden="true">
                  <div className="lp-co2-tick">
                    <span className="lp-co2-num">{device.co2Scale}</span>
                    <i className="lp-co2-dash" />
                  </div>
                  <div className="lp-co2-tick">
                    <i className="lp-co2-dash" />
                  </div>
                  <div className="lp-co2-tick">
                    <b className="lp-co2-lbl">CO2</b>
                    <i className="lp-co2-dash" />
                  </div>
                  <div className="lp-co2-tick">
                    <i className="lp-co2-dash" />
                  </div>
                  <div className="lp-co2-tick">
                    <i className="lp-co2-dash" />
                  </div>
                  <div className="lp-co2-tick">
                    <span className="lp-co2-num">0</span>
                    <i className="lp-co2-dash" />
                  </div>
                </div>
              ) : (
                <span className="lp-wright-lbl is-co2">{renderChannelTag(device.channel3, device.channel3Lead)}</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* =====================================================================
          LAYER 2 (INDEPENDENT TOP-RIGHT OVERLAY): 4 EQUAL SQUARE METALLIC ICONS
          ===================================================================== */}
      <div className="lp-icon-cluster-overlay">
        <div className={`lp-ic-sq ${device.transmitStatus === 'sending' ? 'is-tx' : ''}`}>
          <svg viewBox="0 0 24 24" className="lp-bt-svg">
            <circle cx="12" cy="12" r="9.2" fill="#2c75c9" />
            <path
              d="M8.6 8.4 L15.4 14.8 L12 18 L12 6 L15.4 9.2 L8.6 15.6"
              fill="none"
              stroke="#ffffff"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>

        <div className="lp-ic-sq">
          <svg viewBox="0 0 22 24" className="lp-batt-svg">
            <rect x="8" y="2" width="6" height="2" fill="#262a30" rx="0.4" />
            <rect x="4.5" y="4" width="13" height="17.8" fill="#ffffff" stroke="#262a30" strokeWidth="1.4" rx="1" />
            {[0, 1, 2, 3].map((idx) => {
              const lvl = battLevel(device.battery1, device.battery1Present);
              const lit = lvl >= 4 - idx;
              const active = device.activeBattery === 1;
              const fill = !lit
                ? '#e2e6ec'
                : device.battery1 <= 15
                ? '#dc2626'
                : active
                ? '#45c43a'
                : '#8d96a2';
              return <rect key={idx} x="6.2" y={5.7 + idx * 3.8} width="9.6" height="2.7" fill={fill} />;
            })}
          </svg>
        </div>

        <div className="lp-ic-sq">
          <svg viewBox="0 0 22 24" className="lp-batt-svg">
            <rect x="8" y="2" width="6" height="2" fill="#262a30" rx="0.4" />
            <rect x="4.5" y="4" width="13" height="17.8" fill="#ffffff" stroke="#262a30" strokeWidth="1.4" rx="1" />
            {[0, 1, 2, 3].map((idx) => {
              const lvl = battLevel(device.battery2, device.battery2Present);
              const lit = lvl >= 4 - idx;
              const active = device.activeBattery === 2;
              const fill = !lit
                ? '#e2e6ec'
                : device.battery2 <= 15
                ? '#dc2626'
                : active
                ? '#45c43a'
                : '#8d96a2';
              return <rect key={idx} x="6.2" y={5.7 + idx * 3.8} width="9.6" height="2.7" fill={fill} />;
            })}
          </svg>
        </div>

        <div className="lp-ic-sq is-energy-sq">
          <svg viewBox="0 0 18 14" className="lp-bolt-mini">
            <polygon points="10.5,0 3.5,8 8.5,8 7,14 14.5,6 9.5,6" fill="#111111" />
          </svg>
          <span>{device.energyJoules} J</span>
        </div>
      </div>

      {/* =====================================================================
          LAYER 3 (INDEPENDENT LOWER-RIGHT MODAL OVERLAY)
          Menus (with authentic RIGHT-SIDE EXPANDING SKY-BLUE SUBMENU!)
          / Charging Bar / AED Start CPR — NEVER changes appearance in White Mode!
          ===================================================================== */}
      {showProgressBox && (
        <div className="lp-lp15-box">
          <div className="lp-lp15-box-hd">
            {device.overlay === 'user_test'
              ? zh
                ? '每日自检 (User Test)'
                : 'User Test'
              : device.overlay === 'twelve_lead_acquiring'
              ? zh
                ? '12 导联心电图'
                : '12-Lead ECG'
              : device.mode === 'aed'
              ? 'AED'
              : zh
              ? '手动模式'
              : 'Manual mode'}
          </div>
          <div
            className={`lp-lp15-box-bd ${isChargedArmedView ? 'is-armed-view' : 'is-progress'}`}
          >
            {isPreShockCprView && (
              <div className="lp-aed-cpr-hero">
                <div className="lp-aed-cpr-lbl">
                  {zh ? '建议电击 · 边充电边按压 (Pre-Shock CPR)' : 'Shock Advised · Pre-Shock CPR'}
                </div>
                <div className="lp-aed-cpr-clock">{formatElapsed(device.aedPreShockRemainingSec).slice(3)}</div>
                <div className="lp-prog-line" style={{ width: '92%' }}>
                  <div className="lp-prog-track">
                    <div className="lp-prog-fill" style={{ width: `${device.chargeProgress}%` }} />
                  </div>
                  <span className="lp-prog-j">{currentChargedJ} J</span>
                </div>
                <div className="lp-prog-foot">
                  {zh ? '倒计时归零后清场电击 · 按滚轮取消' : 'Clear patient when timer ends · Dial to cancel'}
                </div>
              </div>
            )}

            {isChargingBarView && (
              <>
                <div className="lp-prog-title">
                  {zh
                    ? `正在充电至 ${device.energyJoules} J${device.syncEnabled ? ' (同步)' : ''}`
                    : `Charge to ${device.energyJoules} J${device.syncEnabled ? ' (SYNC)' : ''}`}
                </div>
                <div className="lp-prog-line">
                  <div className="lp-prog-track">
                    <div className="lp-prog-fill" style={{ width: `${device.chargeProgress}%` }} />
                  </div>
                  <span className="lp-prog-j">{currentChargedJ} J</span>
                </div>
                <div className="lp-prog-foot">
                  {zh ? '按压滚轮取消充电' : 'Press speed dial to cancel'}
                </div>
              </>
            )}

            {isChargedArmedView && (
              /* 1:1 EXACT MATCH TO REAL LIFEPAK 15 / QUBE15 ARMED SCREEN (NO FLASHING!) */
              <>
                <div className="lp-armed-top">
                  <div>
                    {zh
                      ? `${device.energyJoules} 焦耳就绪${device.syncEnabled ? ' (同步)' : ''}`
                      : `${device.energyJoules} J available${device.syncEnabled ? ' (SYNC)' : ''}`}
                  </div>
                  <div>
                    {device.syncEnabled
                      ? zh
                        ? '请按住电击键！'
                        : 'Hold SHOCK button!'
                      : zh
                      ? '请按电击键！'
                      : 'Press SHOCK button!'}
                  </div>
                </div>

                <div className="lp-armed-whitebox">
                  <svg viewBox="0 0 120 82" className="lp-armed-svg" aria-hidden="true">
                    {/* Wide black downward pointer triangle */}
                    <polygon points="36,4 84,4 60,18" fill="#000000" />
                    {/* Steady crisp red circle with bold white lightning bolt */}
                    <circle cx="60" cy="49" r="26" fill="#e61919" stroke="#520808" strokeWidth="1.8" />
                    <polygon
                      points="54,29 73,29 61,46 72,46 57,63 61,66 49,70 50,57 54,60 61,50 49,50"
                      fill="#ffffff"
                    />
                  </svg>
                </div>

                <div className="lp-prog-foot">
                  {zh
                    ? `按压滚轮取消 · ${device.chargedRemainingSec}s 后自动泄放`
                    : `Press speed dial to cancel · Auto-disarm ${device.chargedRemainingSec}s`}
                </div>
              </>
            )}

            {device.overlay === 'user_test' && (
              <>
                <div className="lp-prog-title">
                  {zh ? '正在执行每日自检...' : 'User Test in progress...'}
                </div>
                <div className="lp-prog-line">
                  <div className="lp-prog-track">
                    <div className="lp-prog-fill" style={{ width: `${device.userTestProgress}%` }} />
                  </div>
                  <span className="lp-prog-j">{device.userTestProgress}%</span>
                </div>
                <div className="lp-prog-foot">
                  {zh ? '正在测试内部 10 J 能量释放回路' : 'Testing internal 10 J energy delivery'}
                </div>
              </>
            )}

            {device.overlay === 'twelve_lead_acquiring' && (
              <>
                <div className="lp-prog-title">
                  {zh ? '正在采集 12 导联心电图...' : 'Acquiring 12-Lead ECG...'}
                </div>
                <div className="lp-prog-line">
                  <div className="lp-prog-track">
                    <div
                      className="lp-prog-fill"
                      style={{ width: `${Math.min(100, (1 - device.twelveLeadAcquiringSec / 4) * 100)}%` }}
                    />
                  </div>
                  <span className="lp-prog-j">{device.twelveLeadAcquiringSec}s</span>
                </div>
                <div className="lp-prog-foot">
                  {zh ? '请保持患者静止 — 格拉斯哥 12 导联分析' : 'Keep patient still — Glasgow 12-Lead'}
                </div>
              </>
            )}

            {device.defibState === 'idle' &&
              !isPreShockCprView &&
              device.overlay !== 'user_test' &&
              device.overlay !== 'twelve_lead_acquiring' &&
              device.mode === 'aed' && (
              <>
                {device.aedPhase === 'cpr' || device.aedPhase === 'initial_cpr' ? (
                  <div className="lp-aed-cpr-hero">
                    <div className="lp-aed-cpr-lbl">
                      {device.aedPhase === 'initial_cpr'
                        ? zh
                          ? '初始心肺复苏 (Initial CPR)'
                          : 'Initial CPR'
                        : zh
                        ? `开始心肺复苏 (${device.aedCprKind === 'cpr1' ? 'CPR 1' : 'CPR 2'})`
                        : `Start CPR (${device.aedCprKind === 'cpr1' ? 'CPR 1' : 'CPR 2'})`}
                    </div>
                    <div className="lp-aed-cpr-clock">{formatElapsed(device.aedCprRemainingSec).slice(3)}</div>
                    <div className="lp-prog-foot">
                      {device.aedPhase !== 'initial_cpr' &&
                      device.setup.cprMaxAutoAnalyzeMode === 'after_1st_shock' &&
                      device.aedHasShocked
                        ? zh
                          ? '倒计时结束后自动重新分析 · 按 HOME 退出'
                          : 'Auto-Analyze at 00:00 · Press HOME to exit'
                        : zh
                        ? '倒计时结束后按 ANALYZE · 按 HOME 退出'
                        : 'Push ANALYZE at 00:00 · Press HOME to exit'}
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="lp-prog-title">
                      {device.aedPhase === 'connect_electrodes' &&
                        (zh ? '请连接 QUIK-COMBO 除颤电极片' : 'Connect QUIK-COMBO Electrodes')}
                      {device.aedPhase === 'analyzing' &&
                        (zh ? '正在分析心律 — 请保持远离' : 'Analyzing Now — Stand Clear')}
                      {device.aedPhase === 'motion_detected' &&
                        (zh
                          ? `检测到移动 — 请停止移动 (${Math.max(0, 10 - device.aedMotionElapsedSec)}s)`
                          : `Motion Detected — Stop Motion (${Math.max(0, 10 - device.aedMotionElapsedSec)}s)`)}
                      {device.aedPhase === 'shock_advised_charging' &&
                        (zh ? '建议电击 — 正在准备充电...' : 'Shock Advised — Preparing Charge...')}
                      {device.aedPhase === 'shock_delivered' &&
                        (zh
                          ? `电击已完成 (连续电击 ${device.aedStackCount}/3)`
                          : `Shock Delivered (Stack ${device.aedStackCount}/3)`)}
                      {device.aedPhase === 'disarming' &&
                        (zh
                          ? device.aedDisarmReasonZh || '正在内部安全泄放...'
                          : device.aedDisarmReasonEn || 'DISARMING — NO SHOCK DELIVERED')}
                      {device.aedPhase === 'no_shock_advised' && (zh ? '不建议电击' : 'No Shock Advised')}
                      {device.aedPhase === 'push_analyze' &&
                        (device.aedCpssAlert
                          ? zh
                            ? 'CPSS 告警：检查患者！无脉搏请按 ANALYZE'
                            : 'CHECK PATIENT — IF NO PULSE, PUSH ANALYZE'
                          : zh
                          ? '请按 ANALYZE 键开始心律分析'
                          : 'Push ANALYZE to Evaluate Rhythm')}
                    </div>
                    {device.aedPhase === 'analyzing' && (
                      <div className="lp-prog-line">
                        <div className="lp-prog-track">
                          <div
                            className="lp-prog-fill"
                            style={{ width: `${Math.min(100, ((6 - device.aedTimerSec) / 6) * 100)}%` }}
                          />
                        </div>
                        <span className="lp-prog-j">{device.aedTimerSec}s</span>
                      </div>
                    )}
                    {device.aedPhase === 'motion_detected' && (
                      <div className="lp-prog-line">
                        <div className="lp-prog-track">
                          <div
                            className="lp-prog-fill"
                            style={{ width: `${Math.min(100, (device.aedMotionElapsedSec / 10) * 100)}%` }}
                          />
                        </div>
                        <span className="lp-prog-j">{Math.max(0, 10 - device.aedMotionElapsedSec)}s</span>
                      </div>
                    )}
                    <div className="lp-prog-foot">
                      {zh
                        ? `已电击：${device.shockCount} 次 · ${
                            device.setup.cprMaxAutoAnalyzeMode === 'after_1st_shock' ? '首击后自动分析' : '手动按 ANALYZE'
                          } · HOME 退出`
                        : `Shocks: ${device.shockCount} · ${
                            device.setup.cprMaxAutoAnalyzeMode === 'after_1st_shock' ? 'Auto-Analyze ON' : 'Push Analyze'
                          } · HOME exits`}
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {showMenuModal && menuSpec && (
        <div className="lp-lp15-box">
          <div className="lp-lp15-box-hd">{menuSpec.title}</div>
          {(() => {
            const total = menuSpec.rows.length;
            const safeCur = ((menuCursor % total) + total) % total;
            const activeRow = menuSpec.rows[safeCur];
            const isSplitExpanded = Boolean(menuEditing && activeRow?.options && activeRow.options.length > 0);
            const maxVis = 6;
            const start = Math.max(0, Math.min(total - maxVis, safeCur - Math.floor(maxVis / 2)));
            const visible = menuSpec.rows.slice(start, start + maxVis);
            const visCurIdx = safeCur - start;

            const opts = isSplitExpanded ? activeRow.options! : [];
            const maxSubVis = 6;
            const safeSub = opts.length > 0 ? ((subMenuCursor % opts.length) + opts.length) % opts.length : 0;
            const subStart = Math.max(0, Math.min(opts.length - maxSubVis, safeSub - Math.floor(maxSubVis / 2)));
            const subVisible = opts.slice(subStart, subStart + maxSubVis);

            // Anchor right-side dropdown directly beside the selected row (clamped so it never overflows the box!)
            const anchorRow = Math.max(0, Math.min(visCurIdx, maxVis - subVisible.length));

            return (
              <div className="lp-lp15-box-bd is-menu">
                <div className="lp-menu-stage">
                  {/* SINGLE UNIFIED 2-COLUMN TABLE (50% Label | 50% Value) WITH CONTINUOUS GRIDLINES */}
                  <div className="lp-menu-table">
                    {visible.map((row, idx) => {
                      const realIdx = start + idx;
                      const selected = realIdx === safeCur;
                      return (
                        <div
                          key={row.id}
                          className={`lp-mrow ${selected ? 'is-sel' : ''} ${
                            selected && isSplitExpanded ? 'is-expanded-parent' : ''
                          }`}
                        >
                          <div className="lp-mcell-lbl">{row.label}</div>
                          <div className="lp-mcell-val">
                            {row.hasArrow && <span className="lp-mrow-arrow">▶</span>}
                            <span className="lp-mrow-vtxt">{row.value ?? ''}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* ROW-ANCHORED RIGHT-SIDE EXPANDED SUBMENU OVERLAY (菜单选择展开.jpg & 2.png 1:1!) */}
                  {isSplitExpanded && subVisible.length > 0 && (
                    <div
                      className="lp-menu-subcol"
                      style={{ top: `calc(${anchorRow} * var(--lp-mrow-h))` }}
                    >
                      {subVisible.map((opt, oIdx) => {
                        const realOIdx = subStart + oIdx;
                        const active = realOIdx === safeSub;
                        return (
                          <div key={opt.value} className={`lp-subopt ${active ? 'is-active' : ''}`}>
                            <span className="lp-subopt-arrow">{active ? '▶' : ''}</span>
                            <span className="lp-subopt-txt">{opt.label}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
          {menuSpec.footer && <div className="lp-lp15-box-ft">{menuSpec.footer}</div>}
        </div>
      )}

      {/* =====================================================================
          LAYER 4 (INDEPENDENT BOTTOM NOTIFICATION OVERLAY — RIGHT WAVE COLUMN ONLY!)
          ===================================================================== */}
      {bottomNotice && (
        <div
          className={`lp-rbot-overlay ${
            topAlarm?.priority === 1 ? 'is-p1' : topAlarm?.priority === 2 ? 'is-p2' : ''
          }`}
        >
          {bottomNotice}
        </div>
      )}

      {device.shockFlashTick > 0 && <div key={device.shockFlashTick} className="q-shock-flash" />}
    </div>
  );
};
