import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActiveOverlay,
  AppMode,
  AutoAnalyzeMode,
  ChannelSource,
  DeviceState,
  EcgGain,
  EcgLead,
  FaceplateLanguage,
  InitialCprMode,
  IpLabel,
  MetronomeProfile,
  PatientState,
  PulseCheckMode,
  SetupConfig,
  ThermalStrip,
  UiLanguage,
} from './types/lifepak';
import {
  CLINICAL_EVENTS,
  INTERNAL_PADDLES_DEFAULT_ENERGY,
  INTERNAL_PADDLES_MAX_ENERGY,
  METRONOME_PROFILES,
  PACER_CURRENT_MAX,
  PACER_CURRENT_MIN,
  PACER_RATE_MAX,
  PACER_RATE_MIN,
  PASSCODE_SERVICE,
  PASSCODE_SETUP,
  RHYTHM_CATALOG,
} from './engine/constants';
import {
  computeActiveBattery,
  computeQuickSetLimits,
  createInitialDevice,
  createInitialPatient,
  evaluateAlarms,
  evaluateShockOutcome,
  formatClock,
  getChargeDurationSec,
  getDisplayedHr,
  getPacingStatus,
  hasAedElectrodeContact,
  hasTherapyContact,
  isEcgSignalValid,
  saveSetup,
  stepEnergy,
} from './engine/deviceEngine';
import { buildActiveMenuSpec, cycleValue, HOME_DIAL_ZONES, MENU_CYCLES } from './engine/menuConfig';
import { generateGlasgow12LeadReport } from './engine/glasgow12Lead';
import { audioEngine } from './engine/audioEngine';
import {
  CLINICAL_SCENARIOS,
  ClinicalScenario,
  INITIAL_SCENARIO_FLAGS,
  ScenarioFlags,
} from './engine/scenarios';
import { TopBar } from './components/TopBar';
import { DisclaimerModal } from './components/DisclaimerModal';
import { HardwareButtonHandlers, Lifepak15Chassis } from './components/device/Lifepak15Chassis';
import { ThermalPrinterModal } from './components/reports/ThermalPrinterModal';
import { InstructorPanel } from './components/instructor/InstructorPanel';
import { ScenarioPanel } from './components/instructor/ScenarioPanel';
import { QaTestBench } from './components/instructor/QaTestBench';

export const App: React.FC = () => {
  const [uiLang, setUiLang] = useState<UiLanguage>(() => {
    try {
      const v = localStorage.getItem('lp15_ui_lang');
      return v === 'en' || v === 'zh' ? v : 'zh';
    } catch {
      return 'zh';
    }
  });
  const [faceplateLang, setFaceplateLang] = useState<FaceplateLanguage>(() => {
    try {
      const v = localStorage.getItem('lp15_fp_lang');
      return v === 'en' || v === 'zh' ? v : 'en';
    } catch {
      return 'en';
    }
  });
  const [mode, setMode] = useState<AppMode>('sandbox');
  const [disclaimerOpen, setDisclaimerOpen] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('lp15_disclaimer_ok') !== '1';
    } catch {
      return true;
    }
  });

  const [device, setDevice] = useState<DeviceState>(() => createInitialDevice());
  const [patient, setPatient] = useState<PatientState>(() => createInitialPatient());
  const [showConnectorBay, setShowConnectorBay] = useState(false);
  const [showRightPanel, setShowRightPanel] = useState(true);
  const [printerOpen, setPrinterOpen] = useState(false);
  const [selectedStripId, setSelectedStripId] = useState<string | null>(null);

  // Speed Dial menu cursor & right-side expanded submenu state
  const [menuCursor, setMenuCursor] = useState(0);
  const [menuEditing, setMenuEditing] = useState(false);
  const [subMenuCursor, setSubMenuCursor] = useState(0);

  // Manual Zoom & Drag-to-Pan viewport state
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });

  // Visual hardware feedback
  const [syncLedFlash, setSyncLedFlash] = useState(0);
  const [speakerPulse, setSpeakerPulse] = useState(false);
  const [lastAudioEvent, setLastAudioEvent] = useState('');
  const [allLedsTest, setAllLedsTest] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(0.78);

  // Scenarios state
  const [activeScenarioId, setActiveScenarioId] = useState<string>(CLINICAL_SCENARIOS[0].id);
  const [scenarioFlags, setScenarioFlags] = useState<ScenarioFlags>({ ...INITIAL_SCENARIO_FLAGS });
  const [safetyAlerts, setSafetyAlerts] = useState<string[]>([]);

  const deviceRef = useRef(device);
  const patientRef = useRef(patient);
  const uiLangRef = useRef(uiLang);
  const menuCursorRef = useRef(menuCursor);
  const menuEditingRef = useRef(menuEditing);
  const subMenuCursorRef = useRef(subMenuCursor);
  deviceRef.current = device;
  patientRef.current = patient;
  uiLangRef.current = uiLang;
  menuCursorRef.current = menuCursor;
  menuEditingRef.current = menuEditing;
  subMenuCursorRef.current = subMenuCursor;

  const chargeIntervalRef = useRef<number | null>(null);
  const nibpTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const printStopTimerRef = useRef<number | null>(null);
  const aedTimersRef = useRef<number[]>([]);

  const clearAedTimers = useCallback(() => {
    aedTimersRef.current.forEach((id) => clearTimeout(id));
    aedTimersRef.current = [];
  }, []);

  const scheduleAed = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      aedTimersRef.current = aedTimersRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    aedTimersRef.current.push(id);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('lp15_ui_lang', uiLang);
    } catch {
      // ignore
    }
  }, [uiLang]);

  useEffect(() => {
    try {
      localStorage.setItem('lp15_fp_lang', faceplateLang);
    } catch {
      // ignore
    }
  }, [faceplateLang]);

  useEffect(() => {
    audioEngine.setVoicePack(device.setup.voicePack);
  }, [device.setup.voicePack]);

  useEffect(() => {
    let pulseTimer: number | null = null;
    audioEngine.setActivityListener((label) => {
      setLastAudioEvent(label);
      setSpeakerPulse(true);
      if (pulseTimer) clearTimeout(pulseTimer);
      pulseTimer = window.setTimeout(() => setSpeakerPulse(false), 180);
    });
    return () => {
      audioEngine.setActivityListener(null);
      audioEngine.stopAll();
      clearAedTimers();
      if (pulseTimer) clearTimeout(pulseTimer);
    };
  }, [clearAedTimers]);

  const flashEventToast = useCallback((text: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setDevice((d) => ({ ...d, eventToast: `${text}   ${formatClock()}` }));
    toastTimerRef.current = window.setTimeout(() => {
      setDevice((d) => ({ ...d, eventToast: null }));
    }, 4500);
  }, []);

  const appendLog = useCallback(
    (
      type: DeviceState['eventLog'][number]['type'],
      labelEn: string,
      labelZh: string,
      details?: string
    ) => {
      setDevice((d) => {
        const p = patientRef.current;
        const hrInfo = getDisplayedHr(d, p);
        const entry = {
          id: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: formatClock(),
          elapsedSec: d.elapsedSec,
          type,
          labelEn,
          labelZh,
          details,
          vitalsSnapshot: {
            hr: hrInfo.value,
            spo2: p.connections.spo2Connected ? p.spo2 : null,
            nibp: d.lastNibp ? `${d.lastNibp.sys}/${d.lastNibp.dia}` : '---/---',
            etco2: p.connections.co2Connected ? p.etco2 : null,
            rhythm: p.rhythm,
          },
        };
        return { ...d, eventLog: [entry, ...d.eventLog].slice(0, 120) };
      });
    },
    []
  );

  const stopPrintingNow = useCallback(() => {
    if (printStopTimerRef.current !== null) {
      clearTimeout(printStopTimerRef.current);
      printStopTimerRef.current = null;
    }
    audioEngine.stopPrinterFeed();
    setDevice((prev) => ({ ...prev, printingActive: false }));
  }, []);

  const pushStrip = useCallback(
    (strip: ThermalStrip, openModal = false, feedDurationSec = 5.2) => {
      const d = deviceRef.current;
      if (d.printerPaperOut || d.printerDoorOpen) {
        audioEngine.playPriority3Burst(d.alarmVolume);
        setDevice((prev) => ({
          ...prev,
          statusMessageEn: d.printerDoorOpen ? 'PRINTER DOOR OPEN' : 'CHECK PRINTER — OUT OF PAPER',
          statusMessageZh: d.printerDoorOpen ? '打印机纸仓门未关闭' : '打印机缺纸 — 请装入 100mm 热敏纸',
        }));
        return;
      }
      if (printStopTimerRef.current !== null) {
        clearTimeout(printStopTimerRef.current);
        printStopTimerRef.current = null;
      }
      audioEngine.playPrinterFeed(feedDurationSec);
      setDevice((prev) => ({
        ...prev,
        printingActive: true,
        strips: [strip, ...prev.strips].slice(0, 40),
      }));
      setSelectedStripId(strip.id);
      if (openModal) {
        setTimeout(() => setPrinterOpen(true), 1200);
      }
      printStopTimerRef.current = window.setTimeout(() => {
        printStopTimerRef.current = null;
        setDevice((prev) => ({ ...prev, printingActive: false }));
      }, Math.round(feedDurationSec * 1000));
    },
    []
  );

  const openMenu = useCallback((ov: ActiveOverlay, initialCursor = 0, editing = false, initialSub = 0) => {
    setMenuCursor(initialCursor);
    setMenuEditing(editing);
    setSubMenuCursor(initialSub);
    setDevice((d) => ({ ...d, overlay: ov }));
  }, []);

  const closeMenus = useCallback(() => {
    setMenuEditing(false);
    setMenuCursor(0);
    setSubMenuCursor(0);
    setDevice((d) => ({ ...d, overlay: 'none', speedDialIndex: -1 }));
  }, []);

  const clearChargeTimer = useCallback(() => {
    if (chargeIntervalRef.current !== null) {
      clearInterval(chargeIntervalRef.current);
      chargeIntervalRef.current = null;
    }
  }, []);

  const disarmDefib = useCallback(
    (silent = false) => {
      clearChargeTimer();
      clearAedTimers();
      audioEngine.stopVoicePrompt();
      if (!silent) audioEngine.playDisarmDump();
      else {
        audioEngine.stopChargingTone();
        audioEngine.stopReadyTone();
      }
      setDevice((d) => ({
        ...d,
        defibState: 'idle',
        chargeProgress: 0,
        chargedRemainingSec: 0,
        syncHoldActive: false,
        aedPhase:
          d.mode === 'aed' && (d.aedPhase === 'push_to_shock' || d.aedPhase === 'shock_advised_charging')
            ? 'push_analyze'
            : d.aedPhase,
        statusMessageEn: silent ? d.statusMessageEn : 'DISARMED — ENERGY DUMPED INTERNALLY',
        statusMessageZh: silent ? d.statusMessageZh : '已内部泄放解除充电',
      }));
    },
    [clearAedTimers, clearChargeTimer]
  );

  const exitAedToManual = useCallback(
    (msgEn = 'MANUAL MODE — READY', msgZh = '已退出 AED，返回手动监护模式') => {
      clearAedTimers();
      clearChargeTimer();
      const wasCharged =
        deviceRef.current.defibState === 'charging' || deviceRef.current.defibState === 'charged';
      audioEngine.stopVoicePrompt();
      audioEngine.stopMetronome();
      if (wasCharged) {
        audioEngine.playDisarmDump();
      } else {
        audioEngine.stopChargingTone();
        audioEngine.stopReadyTone();
      }
      setMenuEditing(false);
      setMenuCursor(0);
      setSubMenuCursor(0);
      setDevice((d) => ({
        ...d,
        mode: 'manual',
        aedPhase: 'idle',
        aedTimerSec: 0,
        aedPreShockRemainingSec: 0,
        aedCpssAlert: false,
        cpssConfirmSec: 0,
        aedDisarmReasonEn: '',
        aedDisarmReasonZh: '',
        defibState: 'idle',
        chargeProgress: 0,
        chargedRemainingSec: 0,
        syncHoldActive: false,
        metronomeActive: false,
        overlay: 'none',
        speedDialIndex: -1,
        statusMessageEn: msgEn,
        statusMessageZh: msgZh,
      }));
    },
    [clearAedTimers, clearChargeTimer]
  );

  // Forward ref so AED sub-helpers can cleanly invoke analysis without circular deps
  const startAedAnalysisCycleRef = useRef<(reason: 'manual_press' | 'auto_analyze' | 'motion_resume') => void>(() => {});

  const beginAedCpr = useCallback(
    (kind: 'initial' | 'cpr1' | 'cpr2', afterShock: boolean, doPulseCheck: boolean, fromNsa: boolean) => {
      clearAedTimers();
      clearChargeTimer();
      audioEngine.stopChargingTone();
      audioEngine.stopReadyTone();
      const d = deviceRef.current;
      const durSec =
        kind === 'initial'
          ? d.setup.cprMaxInitialCprSec
          : kind === 'cpr1'
          ? d.setup.cprIntervalSec
          : d.setup.cprInterval2Sec;

      setDevice((prev) => ({
        ...prev,
        mode: 'aed',
        defibState: 'idle',
        chargeProgress: 0,
        chargedRemainingSec: 0,
        aedPhase: fromNsa ? 'no_shock_advised' : kind === 'initial' ? 'initial_cpr' : 'cpr',
        aedCprKind: kind,
        aedCprRemainingSec: durSec,
        aedPreShockRemainingSec: 0,
        aedCpssAlert: false,
        cpssConfirmSec: 0,
        aedPromptRepeatSec: 0,
        metronomeActive: true,
        statusMessageEn:
          kind === 'initial'
            ? `INITIAL CPR — ${durSec}s`
            : fromNsa
            ? 'NO SHOCK ADVISED — START CPR'
            : 'SHOCK DELIVERED — START CPR',
        statusMessageZh:
          kind === 'initial'
            ? `初始 CPR 倒计时 — ${durSec} 秒`
            : fromNsa
            ? '不建议电击 — 请开始心肺复苏'
            : '电击已完成 — 请立即开始心肺复苏',
      }));

      let metroDelayMs = 1700;
      if (afterShock) {
        scheduleAed(() => {
          if (deviceRef.current.powered && deviceRef.current.mode === 'aed') {
            audioEngine.playAedPrompt('shock_delivered');
          }
        }, 380);
        if (doPulseCheck) {
          scheduleAed(() => {
            if (deviceRef.current.powered && deviceRef.current.mode === 'aed') {
              audioEngine.playAedPrompt('check_for_pulse');
            }
          }, 1650);
          scheduleAed(() => {
            if (deviceRef.current.powered && deviceRef.current.mode === 'aed') {
              audioEngine.playAedPrompt('no_pulse_start_cpr');
            }
          }, 3150);
          metroDelayMs = 4650;
        } else {
          scheduleAed(() => {
            if (deviceRef.current.powered && deviceRef.current.mode === 'aed') {
              audioEngine.playAedPrompt('no_pulse_start_cpr');
            }
          }, 1650);
          metroDelayMs = 3250;
        }
      } else if (fromNsa) {
        audioEngine.playAedPrompt('no_shock_advised');
        scheduleAed(() => {
          setDevice((cur) =>
            cur.powered && cur.mode === 'aed' && cur.aedPhase === 'no_shock_advised'
              ? { ...cur, aedPhase: 'cpr' }
              : cur
          );
        }, 1650);
        if (doPulseCheck) {
          scheduleAed(() => {
            if (deviceRef.current.powered && deviceRef.current.mode === 'aed') {
              audioEngine.playAedPrompt('check_for_pulse');
            }
          }, 1800);
          scheduleAed(() => {
            if (deviceRef.current.powered && deviceRef.current.mode === 'aed') {
              audioEngine.playAedPrompt('no_pulse_start_cpr');
            }
          }, 3350);
          metroDelayMs = 4850;
        } else {
          scheduleAed(() => {
            if (deviceRef.current.powered && deviceRef.current.mode === 'aed') {
              audioEngine.playAedPrompt('no_pulse_start_cpr');
            }
          }, 1800);
          metroDelayMs = 3400;
        }
      } else {
        // Initial CPR First
        audioEngine.playAedPrompt('no_pulse_start_cpr');
        metroDelayMs = 1800;
      }

      scheduleAed(() => {
        const cur = deviceRef.current;
        if (
          cur.powered &&
          cur.mode === 'aed' &&
          (cur.aedPhase === 'cpr' || cur.aedPhase === 'initial_cpr') &&
          cur.metronomeActive
        ) {
          audioEngine.startMetronome(cur.metronomeProfile, cur.setup.metronomeBpm);
        }
      }, metroDelayMs);
    },
    [clearAedTimers, clearChargeTimer, scheduleAed]
  );

  const beginAedDisarm = useCallback(
    (
      reasonEn: string,
      reasonZh: string,
      nextAction: 'push_analyze' | 'nsa_cpr' | 'connect_electrodes'
    ) => {
      clearChargeTimer();
      clearAedTimers();
      audioEngine.stopVoicePrompt();
      audioEngine.stopMetronome();
      audioEngine.playDisarmDump();
      appendLog('aed', `AED DISARM: ${reasonEn}`, `AED 自动/手动泄放：${reasonZh}`);

      if (nextAction === 'connect_electrodes') {
        audioEngine.playAedPrompt('connect_electrodes');
        setDevice((prev) => ({
          ...prev,
          defibState: 'idle',
          chargeProgress: 0,
          chargedRemainingSec: 0,
          syncHoldActive: false,
          metronomeActive: false,
          aedPhase: 'connect_electrodes',
          aedPreShockRemainingSec: 0,
          aedPromptRepeatSec: 0,
          aedDisarmReasonEn: reasonEn,
          aedDisarmReasonZh: reasonZh,
          statusMessageEn: reasonEn,
          statusMessageZh: reasonZh,
        }));
        return;
      }

      setDevice((prev) => ({
        ...prev,
        defibState: 'idle',
        chargeProgress: 0,
        chargedRemainingSec: 0,
        syncHoldActive: false,
        metronomeActive: false,
        aedPhase: 'disarming',
        aedPreShockRemainingSec: 0,
        aedDisarmReasonEn: reasonEn,
        aedDisarmReasonZh: reasonZh,
        statusMessageEn: reasonEn,
        statusMessageZh: reasonZh,
      }));

      scheduleAed(() => {
        if (deviceRef.current.powered && deviceRef.current.mode === 'aed') {
          audioEngine.playAedPrompt('no_shock_delivered');
        }
      }, 280);

      scheduleAed(() => {
        const cur = deviceRef.current;
        if (!cur.powered || cur.mode !== 'aed' || cur.aedPhase !== 'disarming') return;
        if (nextAction === 'nsa_cpr') {
          const nextNsa = cur.aedConsecutiveNsa + 1;
          const doPulse =
            cur.setup.cprMaxPulseCheck === 'always' ||
            cur.setup.cprMaxPulseCheck === 'after_every_nsa' ||
            (cur.setup.cprMaxPulseCheck === 'after_second_nsa' && nextNsa >= 2);
          setDevice((st) => ({ ...st, aedConsecutiveNsa: nextNsa, aedStackCount: 0 }));
          beginAedCpr('cpr2', false, doPulse, true);
        } else {
          setDevice((st) => ({
            ...st,
            aedPhase: 'push_analyze',
            aedPromptRepeatSec: 0,
            statusMessageEn: 'PUSH ANALYZE',
            statusMessageZh: '请按 ANALYZE 键重新分析',
          }));
          audioEngine.playAedPrompt('push_analyze');
        }
      }, 2200);
    },
    [appendLog, beginAedCpr, clearAedTimers, clearChargeTimer, scheduleAed]
  );

  const beginCharge = useCallback(
    (targetJoules?: number, isAed = false, preShockCprSec: 0 | 15 | 30 = 0) => {
      const d = deviceRef.current;
      const p = patientRef.current;
      if (!d.powered || d.booting) return;

      const contact = isAed ? hasAedElectrodeContact(p) : hasTherapyContact(p);
      if (!contact.ok) {
        audioEngine.playAedPrompt('connect_electrodes');
        setDevice((prev) => ({
          ...prev,
          aedPhase: isAed ? 'connect_electrodes' : prev.aedPhase,
          statusMessageEn: contact.reasonEn,
          statusMessageZh: contact.reasonZh,
        }));
        return;
      }

      const joules = targetJoules ?? d.energyJoules;
      const durationSec = getChargeDurationSec(joules);
      clearChargeTimer();
      setMenuEditing(false);
      void audioEngine.startChargingTone(durationSec);

      const usePreShock = isAed && preShockCprSec > 0;
      if (usePreShock) {
        audioEngine.startMetronome(d.metronomeProfile, d.setup.metronomeBpm);
      }

      setDevice((prev) => ({
        ...prev,
        energyJoules: joules,
        defibState: 'charging',
        chargeProgress: 0,
        chargedRemainingSec: 60,
        overlay: 'none',
        aedPhase: isAed ? (usePreShock ? 'pre_shock_cpr' : 'shock_advised_charging') : prev.aedPhase,
        aedPreShockRemainingSec: usePreShock ? preShockCprSec : 0,
        metronomeActive: usePreShock ? true : prev.metronomeActive,
        statusMessageEn: usePreShock
          ? `PRE-SHOCK CPR (${preShockCprSec}s) · CHARGING ${joules} J`
          : `CHARGING TO ${joules} J${prev.syncEnabled ? ' · SYNC' : ''}`,
        statusMessageZh: usePreShock
          ? `电击前按压 (${preShockCprSec}秒) · 同步充电至 ${joules} J`
          : `正在充电至 ${joules} J${prev.syncEnabled ? ' · 同步模式' : ''}`,
      }));

      const started = performance.now();
      chargeIntervalRef.current = window.setInterval(() => {
        const pct = Math.min(100, ((performance.now() - started) / (durationSec * 1000)) * 100);
        if (pct >= 100) {
          clearChargeTimer();
          audioEngine.stopChargingTone();

          const cur = deviceRef.current;
          // If Pre-Shock CPR countdown is still running, hold energy silently until CPR finishes!
          if (isAed && cur.aedPhase === 'pre_shock_cpr' && cur.aedPreShockRemainingSec > 0) {
            setDevice((prev) => ({
              ...prev,
              defibState: 'charged',
              chargeProgress: 100,
              chargedRemainingSec: 60,
            }));
            return;
          }

          audioEngine.stopMetronome();
          void audioEngine.startReadyTone();
          if (isAed) {
            scheduleAed(() => {
              if (deviceRef.current.powered && deviceRef.current.defibState === 'charged') {
                audioEngine.playAedPrompt('push_to_shock');
              }
            }, 220);
          }
          setDevice((prev) => ({
            ...prev,
            defibState: 'charged',
            chargeProgress: 100,
            chargedRemainingSec: 60,
            metronomeActive: isAed ? false : prev.metronomeActive,
            aedPhase: isAed ? 'push_to_shock' : prev.aedPhase,
            statusMessageEn: `${joules} J AVAILABLE — STAND CLEAR, PUSH SHOCK`,
            statusMessageZh: `${joules} J 充电完毕 — 全体离床，按下电击键`,
          }));
        } else {
          setDevice((prev) => ({ ...prev, chargeProgress: pct }));
        }
      }, 60);
    },
    [clearChargeTimer, scheduleAed]
  );

  const executeShock = useCallback(() => {
    const d = deviceRef.current;
    const p = patientRef.current;
    if (!d.powered || d.defibState !== 'charged') return;
    // Block accidental shock while Pre-Shock CPR hands are still on chest!
    if (d.mode === 'aed' && d.aedPhase === 'pre_shock_cpr') return;

    const contact = d.mode === 'aed' ? hasAedElectrodeContact(p) : hasTherapyContact(p);
    if (!contact.ok) {
      audioEngine.playAedPrompt('connect_electrodes');
      setDevice((prev) => ({ ...prev, statusMessageEn: contact.reasonEn, statusMessageZh: contact.reasonZh }));
      return;
    }

    audioEngine.playShockDeliveredRelay();
    const outcome = evaluateShockOutcome(p, d.energyJoules, d.syncEnabled);
    setPatient(outcome.nextPatient);

    const isAed = d.mode === 'aed';
    clearAedTimers();

    setScenarioFlags((f) => ({
      ...f,
      shocksDelivered: outcome.isTestLoad ? f.shocksDelivered : f.shocksDelivered + 1,
      syncedShockDelivered: f.syncedShockDelivered || (d.syncEnabled && outcome.converted),
      unsyncedShockOnCardiovert: f.unsyncedShockOnCardiovert || outcome.rOnTTriggered,
      shocksOnTestLoad: f.shocksOnTestLoad || outcome.isTestLoad,
    }));

    if (outcome.rOnTTriggered) {
      setSafetyAlerts((prev) => [
        ...prev,
        uiLang === 'zh'
          ? '危险违规：对有脉搏心动过速未开启 SYNC 实施非同步电击，触发 R-on-T 心室颤动！'
          : 'CRITICAL VIOLATION: Unsynchronized shock on tachyarrhythmia caused R-on-T VF!',
      ]);
    }

    appendLog(
      'shock',
      `SHOCK #${d.shockCount + 1}: ${d.energyJoules} J${d.syncEnabled ? ' (SYNC)' : ''}`,
      `第 ${d.shockCount + 1} 次电击：${d.energyJoules} J${d.syncEnabled ? ' (同步)' : ''}`,
      `${outcome.summaryEn} · Imp ${p.impedance}Ω`
    );

    const nextSync = d.setup.syncAfterShock === 'sync' ? d.syncEnabled : false;
    const nextAedIdx = Math.min(2, d.aedShockIndex + 1);
    const nextStackCount = isAed ? d.aedStackCount + 1 : 0;
    const continueStack = isAed && d.setup.cprMaxStackedShocks && nextStackCount < 3;

    setDevice((prev) => ({
      ...prev,
      defibState: 'idle',
      chargeProgress: 0,
      chargedRemainingSec: 0,
      syncHoldActive: false,
      syncEnabled: nextSync,
      shockCount: prev.shockCount + 1,
      shockFlashTick: prev.shockFlashTick + 1,
      aedHasShocked: isAed ? true : prev.aedHasShocked,
      aedShockIndex: isAed ? nextAedIdx : prev.aedShockIndex,
      aedStackCount: continueStack ? nextStackCount : 0,
      aedConsecutiveNsa: 0,
      aedInitialCprDone: isAed ? true : prev.aedInitialCprDone,
      aedPhase: isAed ? (continueStack ? 'shock_delivered' : 'cpr') : prev.aedPhase,
      aedCprKind: 'cpr1',
      aedCprRemainingSec: isAed && !continueStack ? prev.setup.cprIntervalSec : prev.aedCprRemainingSec,
      statusMessageEn: outcome.summaryEn,
      statusMessageZh: outcome.summaryZh,
    }));
    flashEventToast(uiLang === 'zh' ? outcome.summaryZh : outcome.summaryEn);

    if (isAed) {
      if (continueStack) {
        // Official LIFEPAK 15 Stacked Shocks (up to 3 consecutive shocks without intervening CPR!)
        scheduleAed(() => {
          if (deviceRef.current.powered && deviceRef.current.mode === 'aed') {
            audioEngine.playAedPrompt('shock_delivered');
          }
        }, 380);
        scheduleAed(() => {
          const cur = deviceRef.current;
          if (!cur.powered || cur.mode !== 'aed') return;
          if (cur.setup.cprMaxAutoAnalyzeMode === 'after_1st_shock') {
            startAedAnalysisCycleRef.current('auto_analyze');
          } else {
            setDevice((st) => ({
              ...st,
              aedPhase: 'push_analyze',
              aedPromptRepeatSec: 0,
              statusMessageEn: `STACKED SHOCK ${nextStackCount}/3 — PUSH ANALYZE`,
              statusMessageZh: `连续电击第 ${nextStackCount}/3 次 — 请按 ANALYZE`,
            }));
            audioEngine.playAedPrompt('push_analyze');
          }
        }, 1850);
      } else {
        // AHA Single-Shock -> Immediate CPR Time 1 (with optional Pulse Check if set to ALWAYS)
        const doPulse = d.setup.cprMaxPulseCheck === 'always';
        beginAedCpr('cpr1', true, doPulse, false);
      }
    }
  }, [appendLog, beginAedCpr, clearAedTimers, flashEventToast, scheduleAed, uiLang]);

  const stopNibp = useCallback((playExhaust = false) => {
    if (nibpTimerRef.current !== null) {
      clearTimeout(nibpTimerRef.current);
      nibpTimerRef.current = null;
    }
    audioEngine.stopNibpPump();
    if (playExhaust) {
      audioEngine.playNibpFinalDeflate();
    }
    setDevice((d) => ({ ...d, nibpMeasuring: false, nibpCuffPressure: 0 }));
  }, []);

  const triggerNibp = useCallback(() => {
    const d = deviceRef.current;
    const p = patientRef.current;
    if (!d.powered || d.booting) return;
    if (d.nibpMeasuring) {
      stopNibp(true);
      setDevice((prev) => ({ ...prev, statusMessageEn: 'NIBP CANCELLED', statusMessageZh: '已取消血压测量' }));
      return;
    }
    if (!p.connections.nibpConnected) {
      audioEngine.playPriority3Burst(d.alarmVolume);
      setDevice((prev) => ({ ...prev, statusMessageEn: 'CONNECT NIBP CUFF', statusMessageZh: '请连接无创血压袖带' }));
      return;
    }

    audioEngine.startNibpPump();
    const targetInflate = Math.max(d.nibpInitialPressure, p.systolic + 30);
    let cuff = 15;
    let phase: 'inflate' | 'deflate' = 'inflate';

    setDevice((prev) => ({
      ...prev,
      nibpMeasuring: true,
      nibpCuffPressure: cuff,
      statusMessageEn: 'NIBP MEASURING...',
      statusMessageZh: '无创血压袖带充气测量中...',
    }));

    // Realistic 2-stage NIBP cycle:
    //  1. Continuous pneumatic pump inflation (~200ms ticks, ~3s total) with rising back-pressure tone
    //  2. Stepwise oscillometric deflation (~560ms per step) with subtle solenoid bleed + pulse detection
    //  3. Rapid final exhaust hiss + completion beep
    const runNibpStep = () => {
      if (phase === 'inflate') {
        cuff += 11;
        if (cuff >= targetInflate) {
          cuff = targetInflate;
          phase = 'deflate';
          audioEngine.stopNibpPump();
          setDevice((prev) => ({ ...prev, nibpCuffPressure: Math.round(cuff) }));
          nibpTimerRef.current = window.setTimeout(runNibpStep, 580);
          return;
        }
        audioEngine.updateNibpPumpPressure(cuff);
        setDevice((prev) => ({ ...prev, nibpCuffPressure: Math.round(cuff) }));
        nibpTimerRef.current = window.setTimeout(runNibpStep, 200);
      } else {
        cuff -= 14;
        if (cuff <= Math.max(35, p.diastolic - 10)) {
          stopNibp(true);
          const curP = patientRef.current;
          const pace = getPacingStatus(deviceRef.current, curP);
          const perfusing = RHYTHM_CATALOG[curP.rhythm].perfusing || pace.captured;
          if (!perfusing) {
            audioEngine.playPriority3Burst(deviceRef.current.alarmVolume);
            setDevice((prev) => ({
              ...prev,
              statusMessageEn: 'NIBP UNABLE TO MEASURE (NO PULSE)',
              statusMessageZh: '无创血压测不出（患者无有效搏动）',
            }));
            return;
          }
          const sys = Math.round(pace.captured ? Math.max(98, curP.systolic + 26) : curP.systolic);
          const dia = Math.round(pace.captured ? Math.max(62, curP.diastolic + 16) : curP.diastolic);
          const map = Math.round((sys + 2 * dia) / 3);
          const time = formatClock().slice(0, 5);
          window.setTimeout(() => audioEngine.playSingleBeep(), 260);
          appendLog('nibp', `NIBP ${sys}/${dia} (${map}) mmHg`, `无创血压 ${sys}/${dia} (${map}) mmHg`);
          setDevice((prev) => ({
            ...prev,
            lastNibp: { sys, dia, map, time },
            nibpNextAutoSec: prev.nibpAutoIntervalMin * 60,
            statusMessageEn: `NIBP: ${sys}/${dia} (MAP ${map}) mmHg`,
            statusMessageZh: `无创血压：${sys}/${dia} (平均压 ${map}) mmHg`,
          }));
        } else {
          audioEngine.playNibpValveStep();
          setDevice((prev) => ({ ...prev, nibpCuffPressure: Math.round(cuff) }));
          nibpTimerRef.current = window.setTimeout(runNibpStep, 560);
        }
      }
    };

    nibpTimerRef.current = window.setTimeout(runNibpStep, 200);
  }, [appendLog, stopNibp]);

  // --- MASTER 1-SECOND SYSTEM TICK ---
  useEffect(() => {
    const timer = window.setInterval(() => {
      const d = deviceRef.current;
      const p = patientRef.current;
      if (!d.powered || d.booting) return;

      const pace = getPacingStatus(d, p);
      if (pace.captured) {
        setScenarioFlags((f) => (f.pacerCaptured ? f : { ...f, pacerCaptured: true }));
      }

      setDevice((prev) => {
        if (!prev.powered || prev.booting) return prev;
        const nextElapsed = prev.elapsedSec + 1;

        let b1 = prev.battery1;
        let b2 = prev.battery2;
        const activeBatt = computeActiveBattery(prev);
        if (prev.auxPowerConnected) {
          if (prev.battery1Present) b1 = Math.min(100, b1 + 0.35);
          if (prev.battery2Present) b2 = Math.min(100, b2 + 0.35);
        } else {
          if (activeBatt === 1) b1 = Math.max(0, b1 - 0.04);
          if (activeBatt === 2) b2 = Math.max(0, b2 - 0.04);
        }

        const noBreath = p.connections.co2Connected && (p.respRate <= 0 || p.co2Morphology === 'apnea');
        const nextApnea = noBreath ? Math.min(99, prev.apneaSeconds + 1) : 0;

        let nextChargedRem = prev.chargedRemainingSec;
        // 60-second safety auto-disarm (in AED pre_shock_cpr, countdown doesn't start until push_to_shock!)
        if (prev.defibState === 'charged' && !(prev.mode === 'aed' && prev.aedPhase === 'pre_shock_cpr')) {
          nextChargedRem = Math.max(0, prev.chargedRemainingSec - 1);
          if (nextChargedRem === 0) {
            if (prev.mode === 'aed') {
              setTimeout(() => {
                beginAedDisarm(
                  '60s TIMEOUT — AUTO DISARMING',
                  '60 秒未按下电击键 — 自动内部泄放',
                  'push_analyze'
                );
              }, 0);
            } else {
              setTimeout(() => disarmDefib(false), 0);
            }
          }
        }

        let nextSilence = prev.alarmSilenceRemainingSec;
        if (nextSilence > 0) {
          nextSilence -= 1;
          const elapsedSilence = prev.alarmSilenceTotalMin * 60 - nextSilence;
          if (prev.alarmSilenceTotalMin === 2 && elapsedSilence === 60) {
            audioEngine.playDoubleBeep();
          } else if (prev.alarmSilenceTotalMin > 2 && elapsedSilence > 0 && elapsedSilence % 150 === 0) {
            audioEngine.playDoubleBeep();
          }
        }

        let nextNibpAuto = prev.nibpNextAutoSec;
        if (prev.nibpAutoIntervalMin > 0 && !prev.nibpMeasuring) {
          nextNibpAuto = Math.max(0, nextNibpAuto - 1);
          if (nextNibpAuto === 0) {
            setTimeout(() => triggerNibp(), 0);
            nextNibpAuto = prev.nibpAutoIntervalMin * 60;
          }
        }

        let next12Sec = prev.twelveLeadAcquiringSec;
        if (prev.overlay === 'twelve_lead_acquiring' && next12Sec > 0) {
          next12Sec = Math.max(0, next12Sec - 1);
          if (next12Sec === 0) {
            const report = generateGlasgow12LeadReport(p, prev.ecgBandwidth, formatClock());
            setTimeout(() => {
              audioEngine.playDoubleBeep();
              setScenarioFlags((f) => ({ ...f, twelveLeadAcquired: true }));
              appendLog(
                '12lead',
                `12-LEAD ACQUIRED: ${report.criticalAlert ?? report.category}`,
                `完成 12 导联采集：${report.criticalAlert ?? report.category}`,
                report.statements.join('; ')
              );
              const strip: ThermalStrip = {
                id: report.id,
                kind: '12lead',
                timestamp: report.timestamp,
                title: `12-LEAD · ${report.criticalAlert ?? report.category}`,
                rhythmId: p.rhythm,
                hr: report.measurements.hr,
                lead: 'II',
                gain: 1,
                speedMmSec: 25,
                spo2: p.connections.spo2Connected ? p.spo2 : null,
                etco2: p.connections.co2Connected ? p.etco2 : null,
                nibp: prev.lastNibp ? `${prev.lastNibp.sys}/${prev.lastNibp.dia}` : '---/---',
                twelveLead: report,
              };
              pushStrip(strip, true);
              setDevice((cur) => ({
                ...cur,
                overlay: 'none',
                latest12Lead: report,
                stjLead: report.measurements.maxStLead,
                stjValueMm: report.measurements.maxStValue,
                statusMessageEn: report.criticalAlert ?? `12-LEAD COMPLETE: ${report.category}`,
                statusMessageZh: report.criticalAlert ?? `12 导联采集完成：${report.category}`,
              }));
            }, 0);
          }
        }

        let nextUtProg = prev.userTestProgress;
        let nextUtRun = prev.userTestRunning;
        if (prev.userTestRunning) {
          nextUtProg = Math.min(100, prev.userTestProgress + 25);
          if (nextUtProg === 50) {
            void audioEngine.startChargingTone(1.5);
          }
          if (nextUtProg >= 100) {
            nextUtRun = false;
            setTimeout(() => {
              audioEngine.playDisarmDump();
              audioEngine.playDoubleBeep();
              const passed = !prev.serviceFaultCode && (prev.battery1Present || prev.battery2Present || prev.auxPowerConnected);
              setScenarioFlags((f) => ({ ...f, userTestPassed: f.userTestPassed || passed }));
              appendLog('test', `USER TEST: ${passed ? 'PASS' : 'FAIL'}`, `每日自检 (USER TEST): ${passed ? '通过' : '失败'}`);
              const strip: ThermalStrip = {
                id: `UT-${Date.now()}`,
                kind: 'user_test',
                timestamp: formatClock(),
                title: `USER TEST ${passed ? 'PASS' : 'FAIL'}`,
                rhythmId: p.rhythm,
                hr: null,
                lead: prev.ecgLead,
                gain: prev.ecgGain,
                speedMmSec: 25,
                spo2: null,
                etco2: null,
                nibp: '---/---',
                userTestResult: {
                  passed,
                  checks: [
                    { name: 'POST / Microprocessor & Memory', status: 'PASS', detail: 'CRC OK · SW V4.2.15' },
                    { name: 'Internal 10 J Charge & Dump', status: 'PASS', detail: '10.0 J internal discharge verified' },
                    { name: 'Defibrillator & Pacer Relay Path', status: 'PASS', detail: 'Impedance bridge OK' },
                    { name: 'Audio Speaker & Tone Generator', status: 'PASS', detail: '440/698/880/1046 Hz OK' },
                    { name: 'Power Supply & Dual Battery Wells', status: prev.serviceFaultCode ? 'FAIL' : 'PASS', detail: `B1:${Math.round(prev.battery1)}% B2:${Math.round(prev.battery2)}%` },
                  ],
                },
              };
              pushStrip(strip, true);
              setDevice((cur) => ({
                ...cur,
                overlay: 'none',
                userTestRunning: false,
                userTestProgress: 0,
                statusMessageEn: passed ? 'USER TEST PASS' : 'USER TEST FAIL — CALL SERVICE',
                statusMessageZh: passed ? '每日自检通过 (USER TEST PASS)' : '自检失败 — 请联系维护人员',
              }));
            }, 0);
          }
        }

        let nextAedPhase = prev.aedPhase;
        let nextAedTimer = prev.aedTimerSec;
        let nextAedCpr = prev.aedCprRemainingSec;
        let nextMotionElapsed = prev.aedMotionElapsedSec;
        let nextMotionBypassed = prev.aedMotionBypassed;
        let nextPromptRepeat = prev.aedPromptRepeatSec;
        let nextPreShockRem = prev.aedPreShockRemainingSec;
        let nextInitialCprDone = prev.aedInitialCprDone;
        let nextAedCpssAlert = prev.aedCpssAlert;
        let nextCpssConfirm = prev.cpssConfirmSec;
        let nextCpssManualAnn = prev.cpssManualAnnounced;

        // === OFFICIAL LIFEPAK 15 AED / SAS / cprMAX™ / CPSS STATE MACHINE ===
        if (prev.mode === 'aed') {
          const aedContact = hasAedElectrodeContact(p);
          const isShockableNow = RHYTHM_CATALOG[p.rhythm].shockable;

          // 1. Mid-flight Electrode Disconnect Surveillance (active in EVERY AED phase!)
          if (
            prev.aedPhase !== 'idle' &&
            prev.aedPhase !== 'connect_electrodes' &&
            prev.aedPhase !== 'disarming' &&
            !aedContact.ok
          ) {
            const wasArmed =
              prev.defibState === 'charging' ||
              prev.defibState === 'charged' ||
              prev.aedPhase === 'shock_advised_charging' ||
              prev.aedPhase === 'pre_shock_cpr' ||
              prev.aedPhase === 'push_to_shock';
            if (wasArmed) {
              setTimeout(() => {
                beginAedDisarm(aedContact.reasonEn, aedContact.reasonZh, 'connect_electrodes');
              }, 0);
            } else {
              nextAedPhase = 'connect_electrodes';
              nextAedTimer = 0;
              nextPromptRepeat = 0;
              nextAedCpssAlert = false;
              nextCpssConfirm = 0;
              setTimeout(() => {
                clearAedTimers();
                audioEngine.stopMetronome();
                audioEngine.playAedPrompt('connect_electrodes');
                appendLog('aed', `AED INTERRUPTED: ${aedContact.reasonEn}`, `AED 中断：${aedContact.reasonZh}`);
                setDevice((cur) => ({ ...cur, metronomeActive: false }));
              }, 0);
            }
          }
          // 2. Mid-flight Spontaneous Rhythm Conversion while Charging / Pre-Shock CPR / Push-to-Shock!
          else if (
            (prev.aedPhase === 'shock_advised_charging' ||
              prev.aedPhase === 'pre_shock_cpr' ||
              prev.aedPhase === 'push_to_shock') &&
            !isShockableNow
          ) {
            setTimeout(() => {
              beginAedDisarm(
                'RHYTHM CHANGED — AUTO DISARMING',
                '患者心律已转变为不可电击心律 — 自动安全泄放',
                'nsa_cpr'
              );
            }, 0);
          }
          // 3. Connect Electrodes -> auto-recover when QUIK-COMBO pads attach, or remind every 20s
          else if (prev.aedPhase === 'connect_electrodes') {
            if (aedContact.ok) {
              nextPromptRepeat = 0;
              if (prev.setup.cprMaxInitialCprMode === 'cpr_first' && !prev.aedInitialCprDone) {
                setTimeout(() => beginAedCpr('initial', false, false, false), 0);
              } else if (prev.setup.cprMaxAutoAnalyzeMode === 'after_1st_shock' && prev.aedHasShocked) {
                setTimeout(() => startAedAnalysisCycleRef.current('auto_analyze'), 0);
              } else {
                nextAedPhase = 'push_analyze';
                scheduleAed(() => {
                  if (deviceRef.current.powered && deviceRef.current.mode === 'aed') {
                    audioEngine.playAedPrompt('push_analyze');
                  }
                }, 0);
              }
            } else {
              nextPromptRepeat = prev.aedPromptRepeatSec + 1;
              if (nextPromptRepeat >= 20) {
                nextPromptRepeat = 0;
                scheduleAed(() => {
                  if (
                    deviceRef.current.powered &&
                    deviceRef.current.mode === 'aed' &&
                    deviceRef.current.aedPhase === 'connect_electrodes'
                  ) {
                    audioEngine.playAedPrompt('connect_electrodes');
                  }
                }, 0);
              }
            }
          }
          // 4. Active SAS ECG Analysis (~6s; CPSS suspended; Motion detection <=10s max rule)
          else if (prev.aedPhase === 'analyzing') {
            if (p.artifacts.patientMotion && prev.setup.cprMaxMotionDetect && !prev.aedMotionBypassed) {
              nextAedPhase = 'motion_detected';
              nextAedTimer = 0;
              nextMotionElapsed = prev.aedMotionElapsedSec + 1;
              scheduleAed(() => {
                if (deviceRef.current.powered && deviceRef.current.mode === 'aed') {
                  audioEngine.playPriority3Burst(deviceRef.current.alarmVolume);
                  audioEngine.playAedPrompt('motion_detected');
                  appendLog('aed', 'AED: MOTION DETECTED — ANALYSIS PAUSED', 'AED：检测到移动 — 暂停分析（最多 10 秒）');
                }
              }, 0);
            } else {
              nextAedTimer = Math.max(0, prev.aedTimerSec - 1);
              if (nextAedTimer === 0) {
                setScenarioFlags((f) => ({ ...f, aedAnalyzeCompleted: true }));
                nextInitialCprDone = true;
                if (isShockableNow) {
                  nextAedPhase = 'shock_advised_charging';
                  const j = prev.setup.aedEnergyProtocol[Math.min(2, prev.aedShockIndex)];
                  const preSec = prev.setup.cprMaxPreShockCprSec;
                  scheduleAed(() => {
                    if (!deviceRef.current.powered || deviceRef.current.mode !== 'aed') return;
                    audioEngine.playAedPrompt('shock_advised');
                    appendLog(
                      'aed',
                      `AED: SHOCK ADVISED (${j} J${preSec > 0 ? ` · Pre-Shock CPR ${preSec}s` : ''})`,
                      `AED 判定：建议电击 (${j} J${preSec > 0 ? ` · 边充电边按压 ${preSec}s` : ''})`
                    );
                    scheduleAed(() => {
                      if (
                        deviceRef.current.powered &&
                        deviceRef.current.mode === 'aed' &&
                        deviceRef.current.aedPhase === 'shock_advised_charging'
                      ) {
                        beginCharge(j, true, preSec);
                      }
                    }, 1250);
                  }, 0);
                } else {
                  const nextNsa = prev.aedConsecutiveNsa + 1;
                  const doPulse =
                    prev.setup.cprMaxPulseCheck === 'always' ||
                    prev.setup.cprMaxPulseCheck === 'after_every_nsa' ||
                    (prev.setup.cprMaxPulseCheck === 'after_second_nsa' && nextNsa >= 2);
                  nextAedPhase = 'no_shock_advised';
                  nextAedCpr = prev.setup.cprInterval2Sec;
                  setTimeout(() => {
                    if (!deviceRef.current.powered || deviceRef.current.mode !== 'aed') return;
                    appendLog('aed', 'AED: NO SHOCK ADVISED', 'AED 判定：不建议电击');
                    setDevice((st) => ({ ...st, aedConsecutiveNsa: nextNsa, aedStackCount: 0 }));
                    beginAedCpr('cpr2', false, doPulse, true);
                  }, 0);
                }
              }
            }
          }
          // 5. Official LIFEPAK 15 Motion Detection (max 10s delay, then completes analysis!)
          else if (prev.aedPhase === 'motion_detected') {
            nextMotionElapsed = prev.aedMotionElapsedSec + 1;
            if (!p.artifacts.patientMotion) {
              nextAedPhase = 'analyzing';
              nextAedTimer = 5;
              setScenarioFlags((f) => ({ ...f, motionClearedAfterAlert: true }));
              scheduleAed(() => {
                if (deviceRef.current.powered && deviceRef.current.mode === 'aed') {
                  audioEngine.playAedPrompt('analyzing_now');
                }
              }, 0);
            } else if (nextMotionElapsed >= 10) {
              // Official manual: "Analysis is delayed by no more than 10 seconds"
              nextMotionBypassed = true;
              nextAedPhase = 'analyzing';
              nextAedTimer = 3;
              scheduleAed(() => {
                if (deviceRef.current.powered && deviceRef.current.mode === 'aed') {
                  appendLog(
                    'aed',
                    'AED: 10s MOTION LIMIT — COMPLETING ANALYSIS',
                    'AED：移动暂停已达 10 秒上限 — 继续完成心律分析'
                  );
                  audioEngine.playAedPrompt('analyzing_now');
                }
              }, 0);
            }
          }
          // 6. cprMAX™ Pre-Shock CPR Countdown (charging capacitor while performing compressions!)
          else if (prev.aedPhase === 'pre_shock_cpr') {
            nextPreShockRem = Math.max(0, prev.aedPreShockRemainingSec - 1);
            if (nextPreShockRem === 0 && prev.defibState === 'charged') {
              nextAedPhase = 'push_to_shock';
              nextChargedRem = 60;
              setTimeout(() => {
                if (!deviceRef.current.powered || deviceRef.current.mode !== 'aed') return;
                audioEngine.stopMetronome();
                void audioEngine.startReadyTone();
                audioEngine.playAedPrompt('push_to_shock');
                setDevice((cur) => ({
                  ...cur,
                  metronomeActive: false,
                  statusMessageEn: `${cur.energyJoules} J AVAILABLE — STAND CLEAR, PUSH SHOCK`,
                  statusMessageZh: `${cur.energyJoules} J 充电完毕 — 停止按压清场，按下电击键`,
                }));
              }, 0);
            }
          }
          // 7. CPR Countdown (Initial CPR / CPR Time 1 / CPR Time 2; CPSS OFF during CPR!)
          else if (prev.aedPhase === 'cpr' || prev.aedPhase === 'initial_cpr') {
            nextAedCpr = Math.max(0, prev.aedCprRemainingSec - 1);
            if (nextAedCpr === 0) {
              const wasInitial = prev.aedPhase === 'initial_cpr';
              if (wasInitial) nextInitialCprDone = true;
              const shouldAutoAnalyze =
                !wasInitial &&
                prev.setup.cprMaxAutoAnalyzeMode === 'after_1st_shock' &&
                prev.aedHasShocked;

              if (shouldAutoAnalyze) {
                nextAedPhase = 'analyzing';
                setTimeout(() => {
                  if (!deviceRef.current.powered || deviceRef.current.mode !== 'aed') return;
                  audioEngine.stopMetronome();
                  appendLog('aed', 'AED: CPR COMPLETE — AUTO ANALYZING', 'AED：CPR 倒计时结束 — 自动启动心律分析');
                  startAedAnalysisCycleRef.current('auto_analyze');
                }, 0);
              } else {
                nextAedPhase = 'push_analyze';
                nextPromptRepeat = 0;
                scheduleAed(() => {
                  if (!deviceRef.current.powered || deviceRef.current.mode !== 'aed') return;
                  audioEngine.stopMetronome();
                  audioEngine.playAedPrompt('push_analyze');
                  appendLog('aed', 'AED: CPR COMPLETE — PUSH ANALYZE', 'AED：CPR 倒计时结束 — 提示按 ANALYZE');
                  setDevice((cur) => ({
                    ...cur,
                    metronomeActive: false,
                    statusMessageEn: 'STOP CPR — PUSH ANALYZE',
                    statusMessageZh: 'CPR 结束 — 停止按压，请按 ANALYZE',
                  }));
                }, 0);
              }
            }
          }
          // 8. Push Analyze Standby (CPSS Background Surveillance ACTIVE + 20s Prompt Repeat!)
          else if (prev.aedPhase === 'push_analyze') {
            nextPromptRepeat = prev.aedPromptRepeatSec + 1;
            if (prev.setup.cpssEnabled && isShockableNow) {
              if (!prev.aedCpssAlert) {
                nextCpssConfirm = prev.cpssConfirmSec + 1;
                if (nextCpssConfirm >= 3) {
                  nextAedCpssAlert = true;
                  nextPromptRepeat = 0;
                  scheduleAed(() => {
                    if (
                      !deviceRef.current.powered ||
                      deviceRef.current.mode !== 'aed' ||
                      deviceRef.current.aedPhase !== 'push_analyze'
                    ) {
                      return;
                    }
                    appendLog(
                      'aed',
                      'CPSS: SHOCKABLE RHYTHM DETECTED — CHECK PATIENT',
                      'CPSS 后台监测：侦测到可电击心律 — 请检查患者并按 ANALYZE'
                    );
                    audioEngine.playAedPrompt('check_patient');
                    scheduleAed(() => {
                      if (
                        deviceRef.current.powered &&
                        deviceRef.current.mode === 'aed' &&
                        deviceRef.current.aedPhase === 'push_analyze'
                      ) {
                        audioEngine.playAedPrompt('push_analyze');
                      }
                    }, 1500);
                  }, 0);
                }
              }
            } else {
              nextCpssConfirm = 0;
              nextAedCpssAlert = false;
            }

            if (nextPromptRepeat >= 20) {
              nextPromptRepeat = 0;
              scheduleAed(() => {
                if (
                  !deviceRef.current.powered ||
                  deviceRef.current.mode !== 'aed' ||
                  deviceRef.current.aedPhase !== 'push_analyze'
                ) {
                  return;
                }
                if (deviceRef.current.aedCpssAlert) {
                  audioEngine.playAedPrompt('check_patient');
                  scheduleAed(() => {
                    if (
                      deviceRef.current.powered &&
                      deviceRef.current.mode === 'aed' &&
                      deviceRef.current.aedPhase === 'push_analyze'
                    ) {
                      audioEngine.playAedPrompt('push_analyze');
                    }
                  }, 1500);
                } else {
                  audioEngine.playAedPrompt('push_analyze');
                }
              }, 0);
            }
          }
        } else {
          // Manual / Pacer mode: CPSS background VF/VT surveillance (active when VF/VT alarm & CPSS ON!)
          const ecgOk = isEcgSignalValid(prev, p);
          const isShockableNow = RHYTHM_CATALOG[p.rhythm].shockable;
          if (
            prev.setup.cpssEnabled &&
            prev.vfVtAlarmEnabled &&
            prev.defibState === 'idle' &&
            ecgOk &&
            isShockableNow
          ) {
            if (!prev.cpssManualAnnounced) {
              nextCpssConfirm = prev.cpssConfirmSec + 1;
              if (nextCpssConfirm >= 3) {
                nextCpssManualAnn = true;
                setTimeout(() => {
                  appendLog(
                    'alarm',
                    'CPSS: VF/VT DETECTED — CHECK PATIENT',
                    'CPSS 后台监测：侦测到 VF/VT — 请检查患者'
                  );
                  if (hasAedElectrodeContact(patientRef.current).ok && deviceRef.current.mode === 'manual') {
                    audioEngine.playAedPrompt('check_patient');
                  }
                }, 0);
              }
            }
          } else {
            nextCpssConfirm = 0;
            nextCpssManualAnn = false;
          }
        }

        let nextTrends = prev.trends;
        if (nextElapsed % 15 === 0) {
          const hrVal = getDisplayedHr(prev, p).value;
          nextTrends = [
            ...prev.trends,
            {
              elapsedSec: nextElapsed,
              hr: hrVal,
              spo2: p.connections.spo2Connected ? p.spo2 : null,
              etco2: p.connections.co2Connected ? p.etco2 : null,
              sys: prev.lastNibp?.sys ?? null,
              dia: prev.lastNibp?.dia ?? null,
              stj: prev.stjValueMm ?? (p.rhythm === 'stemi' ? 2.6 : 0.1),
            },
          ].slice(-60);
        }

        const draft: DeviceState = {
          ...prev,
          elapsedSec: nextElapsed,
          battery1: b1,
          battery2: b2,
          activeBattery: activeBatt,
          apneaSeconds: nextApnea,
          chargedRemainingSec: nextChargedRem,
          alarmSilenceRemainingSec: nextSilence,
          nibpNextAutoSec: nextNibpAuto,
          twelveLeadAcquiringSec: next12Sec,
          userTestProgress: nextUtProg,
          userTestRunning: nextUtRun,
          aedPhase: nextAedPhase,
          aedTimerSec: nextAedTimer,
          aedCprRemainingSec: nextAedCpr,
          aedMotionElapsedSec: nextMotionElapsed,
          aedMotionBypassed: nextMotionBypassed,
          aedPromptRepeatSec: nextPromptRepeat,
          aedPreShockRemainingSec: nextPreShockRem,
          aedInitialCprDone: nextInitialCprDone,
          aedCpssAlert: nextAedCpssAlert,
          cpssConfirmSec: nextCpssConfirm,
          cpssManualAnnounced: nextCpssManualAnn,
          trends: nextTrends,
        };
        draft.activeAlarms = evaluateAlarms(draft, p);
        return draft;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [appendLog, beginAedCpr, beginAedDisarm, beginCharge, clearAedTimers, disarmDefib, pushStrip, scheduleAed, triggerNibp]);

  // --- SYNC ALARM AUDIO ---
  useEffect(() => {
    if (!device.powered || device.booting) {
      audioEngine.stopAllAlarms();
      return;
    }
    const alarms = evaluateAlarms(device, patient);
    const p1 = alarms.find((a) => a.priority === 1);
    const suppressNonCritical =
      device.defibState === 'charging' ||
      device.defibState === 'charged' ||
      device.aedPhase === 'analyzing' ||
      device.userTestRunning;

    if (p1 && !suppressNonCritical) {
      audioEngine.setActiveAlarmAudio(1, device.alarmVolume);
      return;
    }

    if (device.alarmSilenceRemainingSec > 0 || suppressNonCritical) {
      audioEngine.setActiveAlarmAudio(0, device.alarmVolume);
      return;
    }

    const top = alarms[0];
    if (!top) audioEngine.setActiveAlarmAudio(0, device.alarmVolume);
    else audioEngine.setActiveAlarmAudio(top.priority, device.alarmVolume);
  }, [
    device.powered,
    device.booting,
    device.activeAlarms,
    device.alarmSilenceRemainingSec,
    device.alarmVolume,
    device.defibState,
    device.aedPhase,
    device.userTestRunning,
    patient,
  ]);

  const onRWaveDetected = useCallback(
    (source: 'ecg' | 'pacer') => {
      const d = deviceRef.current;
      const p = patientRef.current;
      if (!d.powered || d.booting) return;

      if (d.syncEnabled) setSyncLedFlash((n) => n + 1);

      if (d.syncEnabled && d.syncHoldActive && d.defibState === 'charged' && source === 'ecg') {
        executeShock();
        return;
      }

      if (
        d.setup.qrsToneSource !== 'off' &&
        d.defibState === 'idle' &&
        d.aedPhase !== 'analyzing' &&
        !d.metronomeActive
      ) {
        const useSpo2 =
          d.setup.qrsToneSource === 'auto' &&
          p.connections.spo2Connected &&
          (RHYTHM_CATALOG[p.rhythm].perfusing || getPacingStatus(d, p).captured);
        if (useSpo2 || isEcgSignalValid(d, p)) {
          audioEngine.playQrsOrSpo2Tone(useSpo2 ? p.spo2 : null, useSpo2, 0.35);
        }
      }
    },
    [executeShock]
  );

  const onPacerPulse = useCallback(() => {
    const d = deviceRef.current;
    if (d.powered && d.setup.pacerToneEnabled && d.defibState === 'idle') {
      audioEngine.playPacerPulseBeep();
    }
  }, []);

  const keyClick = () => audioEngine.playKeyClick(deviceRef.current.setup.keyClickEnabled);

  const updateSetup = useCallback((patch: Partial<SetupConfig>) => {
    setDevice((d) => {
      const nextSetup = { ...d.setup, ...patch };
      saveSetup(nextSetup);
      if (d.metronomeActive && patch.metronomeBpm) {
        audioEngine.startMetronome(d.metronomeProfile, patch.metronomeBpm);
      }
      return { ...d, setup: nextSetup };
    });
  }, []);

  const toggleSunVue = useCallback(() => {
    keyClick();
    setScenarioFlags((f) => ({ ...f, sunVueUsed: true }));
    setDevice((d) => ({
      ...d,
      sunVue: !d.sunVue,
      statusMessageEn: !d.sunVue ? 'SunVue™ B&W DAYLIGHT MODE' : 'FULL COLOR MODE',
      statusMessageZh: !d.sunVue ? '日间黑白高对比模式 (SunVue™)' : '全彩显示模式',
    }));
  }, []);

  const handlePowerOn = useCallback(() => {
    audioEngine.unlock();
    const d = deviceRef.current;
    if (d.powered) return;
    if (!d.auxPowerConnected && (!d.battery1Present || d.battery1 <= 0) && (!d.battery2Present || d.battery2 <= 0)) {
      return;
    }
    audioEngine.playPost();
    setMenuCursor(0);
    setMenuEditing(false);
    setDevice((prev) => ({
      ...prev,
      powered: true,
      booting: true,
      powerOnAt: Date.now(),
      elapsedSec: 0,
      mode: prev.setup.startupMode,
      energyJoules:
        patientRef.current.connections.therapyAccessory === 'internal_paddles'
          ? INTERNAL_PADDLES_DEFAULT_ENERGY
          : prev.setup.manualDefaultEnergy,
      overlay: 'none',
      speedDialIndex: -1,
    }));

    // Authentic ~2.2s Self Test splash (matching 开机界面.png!)
    setTimeout(() => {
      const curD = deviceRef.current;
      const curP = patientRef.current;
      const isAedBoot = curD.setup.startupMode === 'aed';
      const aedContact = hasAedElectrodeContact(curP);
      const startInitialCpr = isAedBoot && aedContact.ok && curD.setup.cprMaxInitialCprMode === 'cpr_first';
      setDevice((prev) => ({
        ...prev,
        booting: false,
        aedPhase: isAedBoot ? (aedContact.ok ? (startInitialCpr ? 'initial_cpr' : 'push_analyze') : 'connect_electrodes') : 'idle',
        aedHasShocked: false,
        aedStackCount: 0,
        aedConsecutiveNsa: 0,
        aedInitialCprDone: false,
        aedCpssAlert: false,
        cpssConfirmSec: 0,
        cpssManualAnnounced: false,
        statusMessageEn: isAedBoot
          ? aedContact.ok
            ? startInitialCpr
              ? 'AED MODE — INITIAL CPR'
              : 'AED MODE — PUSH ANALYZE'
            : aedContact.reasonEn
          : 'MANUAL MODE — READY',
        statusMessageZh: isAedBoot
          ? aedContact.ok
            ? startInitialCpr
              ? 'AED 模式 — 初始 CPR'
              : 'AED 模式 — 请按 ANALYZE'
            : aedContact.reasonZh
          : '手动模式 — 监护就绪',
      }));
      appendLog('power', 'POWER ON · POST PASS', '设备开机 · POST 自检通过');
      if (isAedBoot) {
        if (!aedContact.ok) {
          audioEngine.playAedPrompt('connect_electrodes');
        } else if (startInitialCpr) {
          beginAedCpr('initial', false, false, false);
        } else {
          audioEngine.playAedPrompt('push_analyze');
        }
      }
    }, 2000);
  }, [appendLog, beginAedCpr]);

  const handlePowerOff = useCallback(() => {
    keyClick();
    clearChargeTimer();
    clearAedTimers();
    stopNibp();
    audioEngine.stopAll();
    setMenuEditing(false);
    setDevice((prev) => ({
      ...prev,
      powered: false,
      booting: false,
      defibState: 'idle',
      chargeProgress: 0,
      pacerActive: false,
      metronomeActive: false,
      aedPhase: 'idle',
      overlay: 'none',
      speedDialIndex: -1,
      activeAlarms: [],
    }));
  }, [clearAedTimers, clearChargeTimer, stopNibp]);

  const startAedAnalysisCycle = useCallback(
    (reason: 'manual_press' | 'auto_analyze' | 'motion_resume') => {
      const d = deviceRef.current;
      const p = patientRef.current;
      if (!d.powered || d.booting) return;

      clearAedTimers();
      disarmDefib(true);
      audioEngine.stopVoicePrompt();
      audioEngine.stopMetronome();
      setMenuEditing(false);

      const contact = hasAedElectrodeContact(p);
      if (!contact.ok) {
        audioEngine.playAedPrompt('connect_electrodes');
        setDevice((prev) => ({
          ...prev,
          mode: 'aed',
          pacerActive: false,
          metronomeActive: false,
          overlay: 'none',
          aedPhase: 'connect_electrodes',
          aedPromptRepeatSec: 0,
          statusMessageEn: contact.reasonEn,
          statusMessageZh: contact.reasonZh,
        }));
        return;
      }

      audioEngine.playAedPrompt('analyzing_now');
      appendLog(
        'aed',
        reason === 'auto_analyze' ? 'AED AUTO-ANALYZE INITIATED' : 'AED ANALYZE INITIATED',
        reason === 'auto_analyze' ? 'AED 自动启动心律分析' : '启动 AED 心律分析'
      );
      setDevice((prev) => ({
        ...prev,
        mode: 'aed',
        pacerActive: false,
        syncEnabled: false,
        metronomeActive: false,
        overlay: 'none',
        aedPhase: 'analyzing',
        aedTimerSec: 6,
        aedMotionElapsedSec: 0,
        aedMotionBypassed: false,
        aedCpssAlert: false,
        cpssConfirmSec: 0,
        aedPromptRepeatSec: 0,
        statusMessageEn: 'ANALYZING NOW — STAND CLEAR',
        statusMessageZh: '正在分析心律 — 请勿触碰患者',
      }));
    },
    [appendLog, clearAedTimers, disarmDefib]
  );

  startAedAnalysisCycleRef.current = startAedAnalysisCycle;

  const startAedAnalyze = useCallback(() => {
    const d = deviceRef.current;
    const p = patientRef.current;
    if (!d.powered || d.booting) return;
    // Prevent duplicate ANALYZE taps from restarting & overlapping voices during active analysis/charge/shock-ready
    if (
      d.mode === 'aed' &&
      (d.aedPhase === 'analyzing' ||
        d.aedPhase === 'shock_advised_charging' ||
        d.aedPhase === 'pre_shock_cpr' ||
        d.aedPhase === 'push_to_shock' ||
        d.aedPhase === 'disarming')
    ) {
      keyClick();
      return;
    }
    keyClick();

    // First entry from Manual/Pacer with cprMAX™ Initial CPR = CPR FIRST
    if (d.mode !== 'aed' && d.setup.cprMaxInitialCprMode === 'cpr_first' && !d.aedInitialCprDone) {
      const contact = hasAedElectrodeContact(p);
      if (!contact.ok) {
        audioEngine.playAedPrompt('connect_electrodes');
        setDevice((prev) => ({
          ...prev,
          mode: 'aed',
          pacerActive: false,
          overlay: 'none',
          aedPhase: 'connect_electrodes',
          statusMessageEn: contact.reasonEn,
          statusMessageZh: contact.reasonZh,
        }));
        return;
      }
      appendLog('aed', 'AED INITIAL CPR STARTED (CPR FIRST)', '进入 AED 初始 CPR（CPR First 协议）');
      beginAedCpr('initial', false, false, false);
      return;
    }

    startAedAnalysisCycle('manual_press');
  }, [appendLog, beginAedCpr, startAedAnalysisCycle]);

  const start12LeadAcquire = useCallback(() => {
    const d = deviceRef.current;
    const p = patientRef.current;
    if (!d.powered || d.booting) return;
    setMenuEditing(false);
    if (!p.connections.ecgConnected || !p.connections.ecg12LeadAttached) {
      audioEngine.playPriority3Burst(d.alarmVolume);
      setDevice((prev) => ({
        ...prev,
        overlay: 'none',
        statusMessageEn: '12-LEAD REQUIRES ALL 10 ELECTRODES (CONNECT V1–V6)',
        statusMessageZh: '12 导联需连接全部 10 电极（请在接口舱接入 V1–V6）',
      }));
      return;
    }
    audioEngine.playSingleBeep();
    setDevice((prev) => ({
      ...prev,
      overlay: 'twelve_lead_acquiring',
      twelveLeadAcquiringSec: 4,
      ecgBandwidth: 'diagnostic',
      statusMessageEn: 'ACQUIRING 12-LEAD ECG...',
      statusMessageZh: '正在采集 12 导联诊断心电图...',
    }));
  }, []);

  const startTransmit = useCallback(
    (dest: string) => {
      audioEngine.playSingleBeep();
      setDevice((prev) => ({ ...prev, transmitStatus: 'sending' }));
      setTimeout(() => {
        audioEngine.playDoubleBeep();
        setScenarioFlags((f) => ({ ...f, twelveLeadTransmitted: true }));
        appendLog('transmit', `TRANSMITTED TO ${dest}`, `数据已发送至 ${dest}`);
        setDevice((prev) => ({
          ...prev,
          transmitStatus: 'sent',
          overlay: 'none',
          latest12Lead: prev.latest12Lead ? { ...prev.latest12Lead, transmitted: true } : null,
          statusMessageEn: `TRANSMIT COMPLETE → ${dest}`,
          statusMessageZh: `传输成功 → ${dest}`,
        }));
      }, 1500);
    },
    [appendLog]
  );

  const runUserTest = useCallback(() => {
    const d = deviceRef.current;
    if (!d.powered || d.booting) return;
    disarmDefib(true);
    audioEngine.stopMetronome();
    setMenuEditing(false);
    audioEngine.playSingleBeep();
    setDevice((prev) => ({
      ...prev,
      mode: 'manual',
      aedPhase: 'idle',
      pacerActive: false,
      metronomeActive: false,
      overlay: 'user_test',
      userTestRunning: true,
      userTestProgress: 10,
      statusMessageEn: 'USER TEST IN PROGRESS...',
      statusMessageZh: '正在执行每日自检 (USER TEST)...',
    }));
  }, [disarmDefib]);

  const printCurrentStrip = useCallback(() => {
    const d = deviceRef.current;
    const p = patientRef.current;
    if (!d.powered || d.booting) return;
    // Real LIFEPAK 15 PRINT button acts as a toggle: pressing again while feeding stops the paper!
    if (d.printingActive) {
      stopPrintingNow();
      flashEventToast(uiLang === 'zh' ? '打印已停止' : 'PRINTING STOPPED');
      return;
    }
    const hrInfo = getDisplayedHr(d, p);
    const strip: ThermalStrip = {
      id: `STR-${Date.now()}`,
      kind: 'strip',
      timestamp: formatClock(),
      title: `ECG ${d.ecgLead} ×${d.ecgGain}`,
      rhythmId: p.rhythm,
      hr: hrInfo.value,
      lead: d.ecgLead,
      gain: d.ecgGain,
      speedMmSec: 25,
      spo2: p.connections.spo2Connected ? p.spo2 : null,
      etco2: p.connections.co2Connected ? p.etco2 : null,
      nibp: d.lastNibp ? `${d.lastNibp.sys}/${d.lastNibp.dia}` : '---/---',
    };
    pushStrip(strip, false, 5.2);
    flashEventToast(uiLang === 'zh' ? '正在以 25 mm/s 打印 100mm 热敏纸带...' : 'PRINTING 100mm STRIP (25 mm/s)...');
  }, [flashEventToast, pushStrip, stopPrintingNow, uiLang]);

  const printCodeSummary = useCallback(() => {
    const d = deviceRef.current;
    const p = patientRef.current;
    if (!d.powered || d.booting) return;
    setScenarioFlags((f) => ({ ...f, codeSummaryPrinted: true }));
    const strip: ThermalStrip = {
      id: `CS-${Date.now()}`,
      kind: 'code_summary',
      timestamp: formatClock(),
      title: `CODE SUMMARY (${d.eventLog.length} events)`,
      rhythmId: p.rhythm,
      hr: getDisplayedHr(d, p).value,
      lead: d.ecgLead,
      gain: d.ecgGain,
      speedMmSec: 25,
      spo2: p.connections.spo2Connected ? p.spo2 : null,
      etco2: p.connections.co2Connected ? p.etco2 : null,
      nibp: d.lastNibp ? `${d.lastNibp.sys}/${d.lastNibp.dia}` : '---/---',
      events: [...d.eventLog],
      totalShocks: d.shockCount,
      powerOnTime: d.powerOnAt ? formatClock(new Date(d.powerOnAt)) : formatClock(),
    };
    pushStrip(strip, true, 4.2);
    flashEventToast(uiLang === 'zh' ? '正在打印 CODE SUMMARY 抢救摘要...' : 'PRINTING CODE SUMMARY...');
  }, [flashEventToast, pushStrip, uiLang]);

  // === COMPLETE 100% HARDWARE SPEED DIAL CONTROLLER (WITH EXPANDING RIGHT SUBMENU!) ===
  const applyMenuOptionValue = useCallback(
    (overlay: ActiveOverlay, rowId: string, val: string) => {
      if (overlay === 'lead' || overlay === 'size') {
        if (rowId === 'lead') setDevice((prev) => ({ ...prev, ecgLead: val as EcgLead }));
        else if (rowId === 'size') setDevice((prev) => ({ ...prev, ecgGain: Number(val) as EcgGain }));
        else if (rowId === 'bandwidth') {
          setDevice((prev) => ({ ...prev, ecgBandwidth: val === 'diagnostic' ? 'diagnostic' : 'monitor' }));
        }
        return;
      }

      if (overlay === 'channel2' || overlay === 'channel3') {
        const ch = overlay === 'channel2' ? 2 : 3;
        if (rowId === 'source') {
          setDevice((prev) => ({
            ...prev,
            channel2: ch === 2 ? (val as ChannelSource) : prev.channel2,
            channel3: ch === 3 ? (val as ChannelSource) : prev.channel3,
          }));
        } else if (rowId === 'sec_lead') {
          setDevice((prev) => ({
            ...prev,
            channel2Lead: ch === 2 ? (val as EcgLead) : prev.channel2Lead,
            channel3Lead: ch === 3 ? (val as EcgLead) : prev.channel3Lead,
          }));
        } else if (rowId === 'co2_scale') {
          setDevice((prev) => ({ ...prev, co2Scale: Number(val) as 20 | 50 | 100 }));
        } else if (rowId === 'co2_style') {
          setDevice((prev) => ({ ...prev, co2Filled: val === 'filled' }));
        }
        return;
      }

      if (overlay === 'alarms') {
        if (rowId === 'silence') {
          const min = Number(val);
          setScenarioFlags((f) => ({ ...f, alarmSilencedOrResolved: true }));
          setDevice((prev) => ({
            ...prev,
            alarmSilenceRemainingSec: min * 60,
            alarmSilenceTotalMin: min,
            statusMessageEn: `ALARMS SILENCED FOR ${min} MIN`,
            statusMessageZh: `常规报警已静音 ${min} 分钟（VF/VT 除外）`,
          }));
        } else if (rowId === 'alarms_toggle') {
          setDevice((prev) => ({ ...prev, alarmsEnabled: val === 'on' }));
        } else if (rowId === 'vfvt_toggle') {
          setDevice((prev) => ({ ...prev, vfVtAlarmEnabled: val === 'on' }));
        } else if (rowId === 'alarm_vol') {
          const nextVol = Number(val);
          audioEngine.playPriority3Burst(nextVol);
          setDevice((prev) => ({ ...prev, alarmVolume: nextVol }));
        } else if (rowId === 'hr_low') {
          setDevice((prev) => ({ ...prev, alarmLimits: { ...prev.alarmLimits, hrLow: Number(val) } }));
        } else if (rowId === 'hr_high') {
          setDevice((prev) => ({ ...prev, alarmLimits: { ...prev.alarmLimits, hrHigh: Number(val) } }));
        } else if (rowId === 'spo2_low') {
          setDevice((prev) => ({ ...prev, alarmLimits: { ...prev.alarmLimits, spo2Low: Number(val) } }));
        }
        return;
      }

      if (overlay === 'options') {
        if (rowId === 'pacing_mode') {
          setDevice((prev) => ({ ...prev, pacerMode: val === 'nondemand' ? 'nondemand' : 'demand' }));
        } else if (rowId === 'sunvue') {
          const wantBw = val === 'bw';
          setScenarioFlags((f) => ({ ...f, sunVueUsed: true }));
          setDevice((prev) => ({
            ...prev,
            sunVue: wantBw,
            statusMessageEn: wantBw ? 'SunVue™ B&W DAYLIGHT MODE' : 'FULL COLOR MODE',
            statusMessageZh: wantBw ? '日间黑白高对比模式 (SunVue™)' : '全彩显示模式',
          }));
        } else if (rowId === 'alarm_vol') {
          const nextVol = Number(val);
          audioEngine.playPriority3Burst(nextVol);
          setDevice((prev) => ({ ...prev, alarmVolume: nextVol }));
        } else if (rowId === 'temp_unit') {
          setScenarioFlags((f) => ({ ...f, tempUnitToggled: true }));
          updateSetup({ tempUnit: val === 'F' ? 'F' : 'C' });
        }
        return;
      }

      if (overlay === 'nibp') {
        if (rowId === 'nibp_auto') {
          const nextM = Number(val);
          setDevice((prev) => ({ ...prev, nibpAutoIntervalMin: nextM, nibpNextAutoSec: nextM * 60 }));
        } else if (rowId === 'nibp_init') {
          setDevice((prev) => ({ ...prev, nibpInitialPressure: Number(val) }));
        }
        return;
      }

      if (overlay === 'ip1' || overlay === 'ip2') {
        if (rowId === 'ip_label') {
          const ch = overlay === 'ip1' ? 1 : 2;
          setDevice((prev) => ({
            ...prev,
            ip1Label: ch === 1 ? (val as IpLabel) : prev.ip1Label,
            ip2Label: ch === 2 ? (val as IpLabel) : prev.ip2Label,
          }));
        }
        return;
      }

      if (overlay === 'twelve_lead_entry') {
        if (rowId === 'age') setPatient((prev) => ({ ...prev, age: Number(val) }));
        else if (rowId === 'sex') setPatient((prev) => ({ ...prev, sex: val as 'M' | 'F' | '-' }));
        else if (rowId === 'bw') {
          setDevice((prev) => ({ ...prev, ecgBandwidth: val === 'diagnostic' ? 'diagnostic' : 'monitor' }));
        }
        return;
      }

      if (overlay === 'setup') {
        if (rowId === 'startup') updateSetup({ startupMode: val === 'aed' ? 'aed' : 'manual' });
        else if (rowId === 'auto_analyze') {
          const m = val as AutoAnalyzeMode;
          updateSetup({ cprMaxAutoAnalyzeMode: m, cprMaxAutoAnalyze: m === 'after_1st_shock' });
        } else if (rowId === 'initial_cpr') {
          const m = val as InitialCprMode;
          updateSetup({ cprMaxInitialCprMode: m, cprMaxInitialCpr: m === 'cpr_first' });
        } else if (rowId === 'preshock_cpr') {
          const sec = Number(val) as 0 | 15 | 30;
          updateSetup({ cprMaxPreShockCprSec: sec, cprMaxPreShockCpr: sec > 0 });
        } else if (rowId === 'stacked_shocks') {
          updateSetup({ cprMaxStackedShocks: val === 'on' });
        } else if (rowId === 'pulse_check') {
          updateSetup({ cprMaxPulseCheck: val as PulseCheckMode });
        } else if (rowId === 'cpr_time1') {
          updateSetup({ cprIntervalSec: Number(val) });
        } else if (rowId === 'cpr_time2') {
          updateSetup({ cprInterval2Sec: Number(val) });
        } else if (rowId === 'cpss_toggle') {
          updateSetup({ cpssEnabled: val === 'on' });
        } else if (rowId === 'lead_color') updateSetup({ leadColorStandard: val === 'iec' ? 'iec' : 'aha' });
        else if (rowId === 'ac_hz') updateSetup({ acFilterHz: val === '50' ? 50 : 60 });
        else if (rowId === 'post_sync') updateSetup({ syncAfterShock: val === 'sync' ? 'sync' : 'async' });
        else if (rowId === 'co2_unit') updateSetup({ co2Unit: val as 'mmHg' | 'kPa' | 'Vol%' });
        else if (rowId === 'temp_unit') {
          setScenarioFlags((f) => ({ ...f, tempUnitToggled: true }));
          updateSetup({ tempUnit: val === 'F' ? 'F' : 'C' });
        } else if (rowId === 'metro_bpm') updateSetup({ metronomeBpm: Number(val) as 100 | 104 | 110 });
        else if (rowId === 'motion') updateSetup({ cprMaxMotionDetect: val === 'on' });
        else if (rowId === 'qrs_tone') updateSetup({ qrsToneSource: val as 'auto' | 'qrs' | 'off' });
      }
    },
    [updateSetup]
  );

  const adjustInlineField = useCallback(
    (overlay: ActiveOverlay, rowId: string, delta: 1 | -1) => {
      const p = patientRef.current;
      if (overlay === 'lead' && rowId === 'lead') {
        const list = p.connections.ecg12LeadAttached ? MENU_CYCLES.leads12 : MENU_CYCLES.leads34;
        setDevice((prev) => ({ ...prev, ecgLead: cycleValue(list, prev.ecgLead, delta) }));
      } else if (overlay === 'size' && rowId === 'size') {
        setDevice((prev) => ({ ...prev, ecgGain: cycleValue(MENU_CYCLES.gains, prev.ecgGain, delta) }));
      }
    },
    []
  );

  const handleDialRotate = useCallback((delta: 1 | -1) => {
    const d = deviceRef.current;
    const p = patientRef.current;
    if (!d.powered || d.booting) return;
    audioEngine.playDialDetent(false, d.setup.keyClickEnabled);

    const spec = buildActiveMenuSpec(d, p, uiLangRef.current);
    if (spec && spec.rows.length > 0) {
      const idx = ((menuCursorRef.current % spec.rows.length) + spec.rows.length) % spec.rows.length;
      const row = spec.rows[idx];
      if (menuEditingRef.current && row.options && row.options.length > 0) {
        const len = row.options.length;
        setSubMenuCursor((((subMenuCursorRef.current % len) + len) % len + delta + len) % len);
      } else {
        setMenuCursor((idx + delta + spec.rows.length) % spec.rows.length);
      }
      return;
    }

    // On Home Screen: move amber-orange highlight across left parameters & right waveform channels
    setDevice((prev) => ({
      ...prev,
      speedDialIndex:
        prev.speedDialIndex < 0
          ? delta > 0
            ? 0
            : HOME_DIAL_ZONES.length - 1
          : (prev.speedDialIndex + delta + HOME_DIAL_ZONES.length) % HOME_DIAL_ZONES.length,
    }));
  }, []);

  const handleDialPress = useCallback(() => {
    const d = deviceRef.current;
    const p = patientRef.current;
    if (!d.powered || d.booting) return;
    audioEngine.playDialDetent(true, d.setup.keyClickEnabled);

    // Priority 1: Charging / Charged -> Press speed dial to cancel / disarm!
    if (d.defibState === 'charging' || d.defibState === 'charged') {
      if (d.mode === 'aed') {
        beginAedDisarm('DISARMED — CANCELLED BY USER', '已通过滚轮手动泄放取消', 'push_analyze');
      } else {
        disarmDefib(false);
      }
      return;
    }

    // Priority 1b: Pressing speed dial during AED analysis/charging cancels AED cleanly!
    if (
      d.mode === 'aed' &&
      (d.aedPhase === 'analyzing' || d.aedPhase === 'shock_advised_charging' || d.aedPhase === 'pre_shock_cpr')
    ) {
      exitAedToManual('ANALYSIS CANCELLED — MANUAL MODE', '已取消 AED 分析，返回手动模式');
      return;
    }

    // Priority 2: Inside an active LIFEPAK 15 Menu
    const spec = buildActiveMenuSpec(d, p, uiLangRef.current);
    if (spec && spec.rows.length > 0) {
      const idx = ((menuCursorRef.current % spec.rows.length) + spec.rows.length) % spec.rows.length;
      const row = spec.rows[idx];

      if (row.id === 'close') {
        closeMenus();
        return;
      }

      // If right-side expanded submenu is open -> apply highlighted sky-blue option & collapse!
      if (menuEditingRef.current && row.options && row.options.length > 0) {
        const len = row.options.length;
        const safeSub = ((subMenuCursorRef.current % len) + len) % len;
        const chosen = row.options[safeSub];
        applyMenuOptionValue(d.overlay, row.id, chosen.value);
        setMenuEditing(false);
        return;
      }

      // If row has an arrowed option list -> expand the RIGHT-SIDE WHITE SUBMENU with sky-blue ▶ bar!
      if (row.hasArrow && row.options && row.options.length > 0) {
        const curOptIdx = Math.max(
          0,
          row.options.findIndex((o) => o.value === row.selectedOptionValue)
        );
        setSubMenuCursor(curOptIdx);
        setMenuEditing(true);
        return;
      }

      // Otherwise execute direct menu action!
      if (d.overlay === 'alarms' && row.id === 'quick_set') {
        audioEngine.playDoubleBeep();
        setScenarioFlags((f) => ({ ...f, quickSetUsed: true }));
        const lim = computeQuickSetLimits(p, d.setup.alarmQuickSetMargin);
        setDevice((prev) => ({
          ...prev,
          alarmsEnabled: true,
          alarmLimits: lim,
          overlay: 'none',
          statusMessageEn: `QUICK SET ALARMS ACTIVE (HR ${lim.hrLow}–${lim.hrHigh})`,
          statusMessageZh: `已启用 QUICK SET 报警限 (HR ${lim.hrLow}–${lim.hrHigh})`,
        }));
        return;
      }

      if (d.overlay === 'options') {
        if (row.id === 'patient') openMenu('twelve_lead_entry', 1, false);
        else if (row.id === 'archives') openMenu('archives', 0, false);
        else if (row.id === 'user_test') runUserTest();
        else if (row.id === 'setup_mode') {
          setDevice((prev) => ({ ...prev, passcodeTarget: 'setup', passcodeBuffer: '', passcodeError: false }));
          openMenu('passcode', 0, false);
        } else if (row.id === 'service_mode') {
          setDevice((prev) => ({ ...prev, passcodeTarget: 'service', passcodeBuffer: '', passcodeError: false }));
          openMenu('passcode', 5, false);
        }
        return;
      }

      if (d.overlay === 'event') {
        const ev = CLINICAL_EVENTS.find((e) => e.id === row.id);
        if (ev) {
          audioEngine.playDoubleBeep();
          appendLog('event', ev.en, ev.zh);
          flashEventToast(faceplateLang === 'zh' ? ev.zh : ev.en);
          if (ev.drugEffect === 'epi') setPatient((prev) => ({ ...prev, epinephrineActive: true }));
          if (ev.drugEffect === 'amio') setPatient((prev) => ({ ...prev, amiodaroneActive: true }));
          if (ev.drugEffect === 'atropine') {
            setPatient((prev) =>
              prev.rhythm === 'sinus_bradycardia' ? { ...prev, rhythm: 'sinus', heartRate: 76, systolic: 112, diastolic: 70 } : prev
            );
          }
          if (ev.drugEffect === 'adenosine') {
            setPatient((prev) =>
              prev.rhythm === 'svt' ? { ...prev, rhythm: 'sinus', heartRate: 84, systolic: 116, diastolic: 72 } : prev
            );
          }
          closeMenus();
        }
        return;
      }

      if (d.overlay === 'cpr') {
        if (row.id === 'stop') {
          audioEngine.stopMetronome();
          setDevice((prev) => ({ ...prev, metronomeActive: false }));
          closeMenus();
        } else {
          const prof = row.id as MetronomeProfile;
          setScenarioFlags((f) => ({ ...f, metronomeUsed: true }));
          audioEngine.startMetronome(prof, d.setup.metronomeBpm);
          setDevice((prev) => ({
            ...prev,
            metronomeActive: true,
            metronomeProfile: prof,
            statusMessageEn: `CPR METRONOME: ${METRONOME_PROFILES[prof].labelEn} (${METRONOME_PROFILES[prof].ratio})`,
            statusMessageZh: `CPR 节拍器：${METRONOME_PROFILES[prof].labelZh} (${METRONOME_PROFILES[prof].ratio})`,
          }));
          closeMenus();
        }
        return;
      }

      if (d.overlay === 'nibp' && row.id === 'nibp_start') {
        closeMenus();
        triggerNibp();
        return;
      }

      if ((d.overlay === 'channel2' || d.overlay === 'channel3' || d.overlay === 'ip1' || d.overlay === 'ip2') && row.id === 'ip_zero') {
        const ch = d.overlay === 'ip2' || (d.overlay === 'channel2' && d.channel2 === 'ip2') || (d.overlay === 'channel3' && d.channel3 === 'ip2') ? 2 : 1;
        audioEngine.playDoubleBeep();
        if (ch === 1) setScenarioFlags((f) => ({ ...f, ip1Zeroed: true }));
        setDevice((prev) => ({
          ...prev,
          ip1Zeroed: ch === 1 ? true : prev.ip1Zeroed,
          ip2Zeroed: ch === 2 ? true : prev.ip2Zeroed,
          statusMessageEn: `P${ch} ZEROED`,
          statusMessageZh: `有创压 P${ch} 调零成功`,
        }));
        closeMenus();
        return;
      }

      if (d.overlay === 'twelve_lead_entry' && row.id === 'acquire') {
        start12LeadAcquire();
        return;
      }

      if (d.overlay === 'transmit') {
        if (row.id === 'tx_pci') startTransmit('PCI CATH LAB');
        else if (row.id === 'tx_ed') startTransmit('EMERGENCY DEPT');
        else if (row.id === 'tx_lifenet') startTransmit('LIFENET CLOUD');
        return;
      }

      if (d.overlay === 'passcode') {
        if (row.id === 'pass_clear') {
          setDevice((prev) => ({ ...prev, passcodeBuffer: '', passcodeError: false }));
          return;
        }
        if (row.id.startsWith('digit_')) {
          const digit = row.id.slice(6);
          const next = (d.passcodeBuffer + digit).slice(0, 4);
          if (next.length < 4) {
            setDevice((prev) => ({ ...prev, passcodeBuffer: next, passcodeError: false }));
          } else if (d.passcodeTarget === 'setup' && (next === PASSCODE_SETUP || next === PASSCODE_SERVICE)) {
            audioEngine.playDoubleBeep();
            setDevice((prev) => ({ ...prev, passcodeBuffer: '', passcodeError: false }));
            openMenu('setup', 0, false);
          } else if (d.passcodeTarget === 'service' && next === PASSCODE_SERVICE) {
            audioEngine.playDoubleBeep();
            setDevice((prev) => ({ ...prev, passcodeBuffer: '', passcodeError: false }));
            openMenu('service', 0, false);
          } else {
            audioEngine.playPriority3Burst(d.alarmVolume);
            setDevice((prev) => ({ ...prev, passcodeBuffer: '', passcodeError: true }));
          }
        }
        return;
      }

      if (d.overlay === 'service') {
        if (row.id === 'test_post') audioEngine.playPost();
        else if (row.id === 'test_p1') void audioEngine.playSample('tone_b', 0.85);
        else if (row.id === 'test_p3') audioEngine.playPriority3Burst(8);
        else if (row.id === 'test_voice') audioEngine.playAedPrompt('analyzing_now');
        else if (row.id === 'user_test') runUserTest();
        else if (row.id === 'clear_fault') {
          audioEngine.playDoubleBeep();
          setDevice((prev) => ({ ...prev, serviceFaultCode: null }));
        }
        return;
      }

      if (d.overlay === 'archives' && row.id.startsWith('strip_')) {
        setSelectedStripId(row.id.slice(6));
        setPrinterOpen(true);
        closeMenus();
        return;
      }
      return;
    }

    // Priority 3: On Home Screen with a zone highlighted via Speed Dial
    if (d.speedDialIndex >= 0) {
      const zone = HOME_DIAL_ZONES[d.speedDialIndex % HOME_DIAL_ZONES.length];
      if (zone === 'hr') openMenu('alarms', 0, false);
      else if (zone === 'spo2') {
        setDevice((prev) => {
          const nextIdx = ((prev.rainbowCycleIndex + 1) % 3) as 0 | 1 | 2;
          if (nextIdx === 1) setScenarioFlags((f) => ({ ...f, spcoInspected: true }));
          return { ...prev, rainbowCycleIndex: nextIdx };
        });
      } else if (zone === 'co2') openMenu('channel3', 0, false);
      else if (zone === 'art') {
        if (p.connections.ip1Connected) openMenu('ip1', 0, false);
        else {
          setScenarioFlags((f) => ({ ...f, tempUnitToggled: true }));
          updateSetup({ tempUnit: d.setup.tempUnit === 'C' ? 'F' : 'C' });
        }
      } else if (zone === 'nibp') openMenu('nibp', 0, false);
      else if (zone === 'ch1') openMenu('lead', 0, false);
      else if (zone === 'ch2') openMenu('channel2', 0, false);
      else if (zone === 'ch3') openMenu('channel3', 0, false);
    } else {
      // Pressing Speed Dial when nothing is highlighted activates Home Screen highlight at Channel 1
      setDevice((prev) => ({ ...prev, speedDialIndex: 5 }));
    }
  }, [
    appendLog,
    applyMenuOptionValue,
    beginAedDisarm,
    closeMenus,
    disarmDefib,
    exitAedToManual,
    faceplateLang,
    flashEventToast,
    openMenu,
    runUserTest,
    start12LeadAcquire,
    startTransmit,
    triggerNibp,
    updateSetup,
  ]);

  // Global keyboard shortcuts for Speed Dial & Home Screen (convenience while zoomed!)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'SELECT') return;
      if (!deviceRef.current.powered) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
        e.preventDefault();
        handleDialRotate(1);
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
        e.preventDefault();
        handleDialRotate(-1);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        handleDialPress();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeMenus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [closeMenus, handleDialPress, handleDialRotate]);

  const handleUpdateConnections = useCallback((patch: Partial<PatientState['connections']>) => {
    setPatient((prev) => {
      const nextConn = { ...prev.connections, ...patch };
      if (patch.therapyAccessory === 'internal_paddles') {
        setDevice((d) => ({
          ...d,
          energyJoules: Math.min(INTERNAL_PADDLES_MAX_ENERGY, INTERNAL_PADDLES_DEFAULT_ENERGY),
          statusMessageEn: 'INTERNAL PADDLES — MAX 50 J',
          statusMessageZh: '心内除颤手柄 — 限能 ≤ 50 J',
        }));
      } else if (patch.therapyAccessory === 'test_load') {
        setDevice((d) => ({
          ...d,
          statusMessageEn: '50Ω TEST LOAD CONNECTED',
          statusMessageZh: '已接入 50Ω 测试负载',
        }));
      }
      return { ...prev, connections: nextConn };
    });
  }, []);

  const handleUpdateBattery = useCallback(
    (
      patch: Partial<
        Pick<DeviceState, 'battery1' | 'battery2' | 'battery1Present' | 'battery2Present' | 'auxPowerConnected'>
      >
    ) => {
      setDevice((prev) => {
        const next = { ...prev, ...patch };
        next.activeBattery = computeActiveBattery(next);
        if (
          next.powered &&
          !next.auxPowerConnected &&
          (!next.battery1Present || next.battery1 <= 0) &&
          (!next.battery2Present || next.battery2 <= 0)
        ) {
          audioEngine.stopAll();
          next.powered = false;
        }
        return next;
      });
    },
    []
  );

  // --- PHYSICAL HARDWARE BUTTON HANDLERS ---
  const hwHandlers: HardwareButtonHandlers = {
    onPowerPress: handlePowerOn,
    onPowerHoldOff: handlePowerOff,
    on12Lead: () => {
      if (!device.powered || device.booting) return;
      keyClick();
      openMenu('twelve_lead_entry', 0, false);
    },
    onTransmit: () => {
      if (!device.powered || device.booting) return;
      keyClick();
      openMenu('transmit', 0, false);
    },
    onCodeSummary: () => {
      if (!device.powered || device.booting) return;
      keyClick();
      printCodeSummary();
    },
    onPrint: () => {
      if (!device.powered || device.booting) return;
      keyClick();
      printCurrentStrip();
    },
    onCpr: () => {
      if (!device.powered || device.booting) return;
      if (
        device.defibState === 'charging' ||
        device.defibState === 'charged' ||
        (device.mode === 'aed' &&
          (device.aedPhase === 'analyzing' || device.aedPhase === 'shock_advised_charging'))
      ) {
        return;
      }
      keyClick();
      if (!device.metronomeActive) {
        setScenarioFlags((f) => ({ ...f, metronomeUsed: true }));
        audioEngine.startMetronome(device.metronomeProfile, device.setup.metronomeBpm);
        setDevice((d) => ({ ...d, metronomeActive: true }));
        openMenu('cpr', 0, false);
      } else {
        if (device.overlay === 'cpr') closeMenus();
        else openMenu('cpr', 0, false);
      }
    },
    onAnalyze: startAedAnalyze,
    onLead: () => {
      if (!device.powered || device.booting) return;
      keyClick();
      const list = patient.connections.ecg12LeadAttached ? MENU_CYCLES.leads12 : MENU_CYCLES.leads34;
      if (device.overlay === 'lead') {
        const nextLead = cycleValue(list, device.ecgLead, 1);
        setDevice((prev) => ({ ...prev, ecgLead: nextLead }));
        setSubMenuCursor(Math.max(0, list.indexOf(nextLead)));
      } else {
        openMenu('lead', 0, true, Math.max(0, list.indexOf(device.ecgLead)));
      }
    },
    onSize: () => {
      if (!device.powered || device.booting) return;
      keyClick();
      if (device.overlay === 'size') {
        const nextGain = cycleValue(MENU_CYCLES.gains, device.ecgGain, 1);
        setDevice((prev) => ({ ...prev, ecgGain: nextGain }));
        setSubMenuCursor(Math.max(0, MENU_CYCLES.gains.indexOf(nextGain)));
      } else {
        openMenu('size', 1, true, Math.max(0, MENU_CYCLES.gains.indexOf(device.ecgGain)));
      }
    },
    onSync: () => {
      if (!device.powered || device.booting) return;
      keyClick();
      clearAedTimers();
      setDevice((d) => {
        const nextSync = !d.syncEnabled;
        return {
          ...d,
          mode: 'manual',
          aedPhase: 'idle',
          syncEnabled: nextSync,
          statusMessageEn: nextSync ? 'SYNC ON — VERIFY ▼ R-WAVE MARKERS' : 'SYNC OFF',
          statusMessageZh: nextSync ? '同步电复律已开 — 核对 R 波 ▼ 标记' : '同步电复律已关',
        };
      });
    },
    onNibp: () => {
      if (!device.powered || device.booting) return;
      keyClick();
      triggerNibp();
    },
    onAlarms: () => {
      if (!device.powered || device.booting) return;
      keyClick();
      if (device.overlay === 'alarms') closeMenus();
      else openMenu('alarms', 0, false);
    },
    onOptions: () => {
      if (!device.powered || device.booting) return;
      keyClick();
      if (device.overlay === 'options') closeMenus();
      else openMenu('options', 0, false);
    },
    onEvent: () => {
      if (!device.powered || device.booting) return;
      keyClick();
      if (device.overlay === 'event') closeMenus();
      else openMenu('event', 0, false);
    },
    onHome: () => {
      if (!device.powered || device.booting) return;
      keyClick();
      if (device.overlay !== 'none') {
        closeMenus();
        return;
      }
      // Pressing HOME SCREEN during ANY AED phase (including 5s analysis & 2:00 CPR!) cleanly cancels AED and returns to Manual Home!
      if (device.mode === 'aed') {
        exitAedToManual();
        return;
      }
      closeMenus();
    },
    onSunVueKey: () => {
      if (!device.powered || device.booting) return;
      toggleSunVue();
    },
    onEnergyStep: (delta) => {
      if (!device.powered || device.booting) return;
      keyClick();
      if (device.mode === 'aed') {
        clearAedTimers();
        audioEngine.stopVoicePrompt();
        audioEngine.stopMetronome();
      }
      if (device.defibState === 'charging' || device.defibState === 'charged') {
        disarmDefib(false);
      }
      const nextJ = stepEnergy(device.energyJoules, delta, patient);
      setDevice((d) => ({
        ...d,
        mode: 'manual',
        aedPhase: 'idle',
        metronomeActive: d.mode === 'aed' ? false : d.metronomeActive,
        energyJoules: nextJ,
        statusMessageEn: `${nextJ} J SELECTED`,
        statusMessageZh: `已选能量 ${nextJ} J`,
      }));
    },
    onCharge: () => {
      if (!device.powered || device.booting) return;
      keyClick();
      if (device.mode === 'aed') {
        clearAedTimers();
        audioEngine.stopVoicePrompt();
        audioEngine.stopMetronome();
      }
      if (device.defibState === 'charging' || device.defibState === 'charged') return;
      setDevice((d) => ({
        ...d,
        mode: 'manual',
        aedPhase: 'idle',
        metronomeActive: d.mode === 'aed' ? false : d.metronomeActive,
      }));
      beginCharge(device.energyJoules, false);
    },
    onShockDown: () => {
      if (!device.powered || device.defibState !== 'charged') return;
      if (device.syncEnabled) {
        setDevice((d) => ({
          ...d,
          syncHoldActive: true,
          statusMessageEn: 'SYNC HOLDING — WAITING FOR R-WAVE',
          statusMessageZh: 'SYNC 等待同步 — 持续按住至下一个 R 波',
        }));
      } else {
        executeShock();
      }
    },
    onShockUp: () => {
      if (deviceRef.current.syncHoldActive) {
        setDevice((d) => ({ ...d, syncHoldActive: false }));
      }
    },
    onPacerToggle: () => {
      if (!device.powered || device.booting) return;
      keyClick();
      clearAedTimers();
      disarmDefib(true);
      setDevice((d) => {
        const nextOn = !d.pacerActive;
        if (nextOn) appendLog('pacer', `PACER ON (${d.pacerRate} ppm, ${d.pacerCurrent} mA)`, `开启经皮起搏 (${d.pacerRate} ppm)`);
        return {
          ...d,
          mode: nextOn ? 'pacer' : 'manual',
          aedPhase: 'idle',
          pacerActive: nextOn,
          pacerCurrent: nextOn ? d.pacerCurrent : 0,
          pacerPaused: false,
          statusMessageEn: nextOn ? `PACER ON · ${d.pacerRate} ppm` : 'PACER OFF',
          statusMessageZh: nextOn ? `经皮起搏开启 · ${d.pacerRate} ppm` : '经皮起搏关闭',
        };
      });
    },
    onPacerRateStep: (delta) => {
      if (!device.powered || device.booting) return;
      keyClick();
      setDevice((d) => ({
        ...d,
        pacerRate: Math.max(PACER_RATE_MIN, Math.min(PACER_RATE_MAX, d.pacerRate + delta * 10)),
        pacerActive: true,
        mode: 'pacer',
      }));
    },
    onPacerCurrentStep: (delta) => {
      if (!device.powered || device.booting) return;
      keyClick();
      setDevice((d) => ({
        ...d,
        pacerCurrent: Math.max(PACER_CURRENT_MIN, Math.min(PACER_CURRENT_MAX, d.pacerCurrent + delta * 10)),
        pacerActive: true,
        mode: 'pacer',
      }));
    },
    onPacerPauseDown: () => {
      if (!device.powered || !device.pacerActive) return;
      keyClick();
      setScenarioFlags((f) => ({ ...f, pacerPauseUsed: true }));
      setDevice((d) => ({
        ...d,
        pacerPaused: true,
        statusMessageEn: `PACER PAUSED (4:1 = ${Math.max(10, Math.round(d.pacerRate / 4))} ppm)`,
        statusMessageZh: `起搏 4:1 暂停 (${Math.max(10, Math.round(d.pacerRate / 4))} ppm)`,
      }));
    },
    onPacerPauseUp: () => {
      if (!deviceRef.current.pacerPaused) return;
      setDevice((d) => ({ ...d, pacerPaused: false }));
    },
    onDialRotate: handleDialRotate,
    onDialPress: handleDialPress,
    onUpdateConnections: handleUpdateConnections,
    onUpdateBattery: handleUpdateBattery,
    onOpenPrinter: () => setPrinterOpen(true),
  };

  const loadScenario = useCallback(
    (sc: ClinicalScenario) => {
      clearChargeTimer();
      clearAedTimers();
      stopNibp();
      audioEngine.stopAll();
      setActiveScenarioId(sc.id);
      setScenarioFlags({ ...INITIAL_SCENARIO_FLAGS });
      setSafetyAlerts([]);
      setMenuCursor(0);
      setMenuEditing(false);

      const baseP = createInitialPatient();
      const mergedP: PatientState = {
        ...baseP,
        ...sc.initialPatient,
        connections: { ...baseP.connections, ...(sc.initialPatient.connections ?? {}) },
        artifacts: { ...baseP.artifacts, ...(sc.initialPatient.artifacts ?? {}) },
      };
      setPatient(mergedP);

      const baseD = createInitialDevice(deviceRef.current.setup);
      const mergedD: DeviceState = {
        ...baseD,
        ...(sc.initialDevice ?? {}),
        powerOnAt: sc.initialDevice?.powered ? Date.now() : null,
      };
      setDevice(mergedD);
      setMode('scenario');
      setShowRightPanel(true);
    },
    [clearAedTimers, clearChargeTimer, stopNibp]
  );

  const applyPreset = useCallback((preset: string) => {
    const base = createInitialPatient();
    if (preset === 'normal') setPatient(base);
    else if (preset === 'vf_arrest') {
      setPatient({
        ...base,
        rhythm: 'ventricular_fibrillation',
        heartRate: 0,
        spo2: 0,
        systolic: 0,
        diastolic: 0,
        etco2: 12,
        respRate: 0,
        co2Morphology: 'cpr',
      });
    } else if (preset === 'svt_unstable') {
      setPatient({ ...base, rhythm: 'svt', heartRate: 192, systolic: 76, diastolic: 46, spo2: 94 });
    } else if (preset === 'chb') {
      setPatient({ ...base, rhythm: 'complete_heart_block', heartRate: 34, systolic: 72, diastolic: 44, spo2: 91, pacingThresholdMa: 60 });
    } else if (preset === 'stemi_ant') {
      setPatient({ ...base, rhythm: 'stemi', stemiLocation: 'anterior', heartRate: 96, systolic: 148, diastolic: 90 });
    } else if (preset === 'co_toxic') {
      setPatient({ ...base, rhythm: 'sinus_tachycardia', heartRate: 126, spo2: 99, spco: 28, spmet: 1.1 });
    } else if (preset === 'asthma_sharkfin') {
      setPatient({ ...base, rhythm: 'sinus_tachycardia', heartRate: 118, spo2: 91, etco2: 56, respRate: 26, co2Morphology: 'sharkfin' });
    } else if (preset === 'hypothermia') {
      setPatient({ ...base, rhythm: 'hypothermia', heartRate: 44, temperature: 29.4, systolic: 92, diastolic: 56, spo2: 92 });
    }
  }, []);

  const handleResetAll = useCallback(() => {
    clearChargeTimer();
    clearAedTimers();
    stopNibp();
    audioEngine.stopAll();
    setPatient(createInitialPatient());
    setDevice(createInitialDevice());
    setScenarioFlags({ ...INITIAL_SCENARIO_FLAGS });
    setSafetyAlerts([]);
    setMenuCursor(0);
    setMenuEditing(false);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [clearAedTimers, clearChargeTimer, stopNibp]);

  const stepZoom = useCallback((delta: number) => {
    setZoom((z) => {
      const next = Math.max(0.75, Math.min(2.4, Number((z + delta).toFixed(2))));
      if (next <= 1) setPan({ x: 0, y: 0 });
      return next;
    });
  }, []);

  return (
    <div className="app-root">
      <TopBar
        mode={mode}
        uiLang={uiLang}
        faceplateLang={faceplateLang}
        sunVue={device.sunVue}
        muted={muted}
        volume={volume}
        zoom={zoom}
        hasPanOffset={Math.abs(pan.x) > 2 || Math.abs(pan.y) > 2}
        stripCount={device.strips.length}
        showConnectorBay={showConnectorBay}
        showRightPanel={showRightPanel}
        onChangeMode={(m) => {
          setMode(m);
          setShowRightPanel(true);
        }}
        onChangeUiLang={setUiLang}
        onChangeFaceplateLang={setFaceplateLang}
        onToggleSunVue={toggleSunVue}
        onToggleMute={() => {
          const next = !muted;
          setMuted(next);
          audioEngine.setMuted(next);
        }}
        onChangeVolume={(v) => {
          setVolume(v);
          audioEngine.setMasterVolume(v);
        }}
        onZoomStep={stepZoom}
        onResetZoomPan={() => {
          setZoom(1);
          setPan({ x: 0, y: 0 });
        }}
        onToggleConnectorBay={() => setShowConnectorBay((s) => !s)}
        onToggleRightPanel={() => setShowRightPanel((s) => !s)}
        onOpenPrinter={() => setPrinterOpen(true)}
        onOpenDisclaimer={() => setDisclaimerOpen(true)}
        onReset={handleResetAll}
      />

      <main className={`app-workspace ${showRightPanel ? '' : 'is-wide'}`}>
        <section className="device-stage">
          <Lifepak15Chassis
            device={device}
            patient={patient}
            uiLang={uiLang}
            faceplateLang={faceplateLang}
            menuCursor={menuCursor}
            menuEditing={menuEditing}
            subMenuCursor={subMenuCursor}
            syncLedFlash={syncLedFlash}
            speakerPulse={speakerPulse}
            allLedsTest={allLedsTest}
            showConnectorBay={showConnectorBay}
            zoom={zoom}
            pan={pan}
            onChangePan={setPan}
            onZoomWheel={stepZoom}
            screenCallbacks={{ onRWaveDetected, onPacerPulse }}
            hw={hwHandlers}
          />
        </section>

        {showRightPanel && (
          <aside className="side-panel">
            {/* LIFEPAK 15 Menu-Style Top Mode Switcher right atop the Right Console */}
            <div className="lp-console-modebar" role="tablist">
              <button
                type="button"
                className={mode === 'sandbox' ? 'is-on' : ''}
                onClick={() => setMode('sandbox')}
              >
                {mode === 'sandbox' && <span className="lp-cm-arrow">▶</span>}
                <span>{uiLang === 'zh' ? '自由练习' : 'Practice'}</span>
              </button>
              <button
                type="button"
                className={mode === 'scenario' ? 'is-on' : ''}
                onClick={() => setMode('scenario')}
              >
                {mode === 'scenario' && <span className="lp-cm-arrow">▶</span>}
                <span>{uiLang === 'zh' ? '临床考核' : 'Scenarios'}</span>
              </button>
              <button
                type="button"
                className={mode === 'qa' ? 'is-on' : ''}
                onClick={() => setMode('qa')}
              >
                {mode === 'qa' && <span className="lp-cm-arrow">▶</span>}
                <span>{uiLang === 'zh' ? '硬件检测' : 'QA Bench'}</span>
              </button>
            </div>

            {mode === 'sandbox' && (
              <InstructorPanel
                device={device}
                patient={patient}
                lang={uiLang}
                onUpdatePatient={(patch) => setPatient((p) => ({ ...p, ...patch }))}
                onUpdateArtifacts={(patch) => setPatient((p) => ({ ...p, artifacts: { ...p.artifacts, ...patch } }))}
                onUpdateConnections={handleUpdateConnections}
                onUpdateSetup={updateSetup}
                onInjectDeviceFault={(patch) => setDevice((d) => ({ ...d, ...patch }))}
                onApplyPreset={applyPreset}
              />
            )}

            {mode === 'scenario' && (
              <ScenarioPanel
                device={device}
                patient={patient}
                lang={uiLang}
                activeScenarioId={activeScenarioId}
                flags={scenarioFlags}
                safetyAlerts={safetyAlerts}
                onLoadScenario={loadScenario}
              />
            )}

            {mode === 'qa' && (
              <QaTestBench
                device={device}
                lang={uiLang}
                lastAudioEvent={lastAudioEvent}
                onTriggerAllLeds={() => {
                  audioEngine.playPost();
                  setAllLedsTest(true);
                  setTimeout(() => setAllLedsTest(false), 3000);
                }}
                onRunUserTest={() => {
                  if (!device.powered) handlePowerOn();
                  setTimeout(() => runUserTest(), device.powered ? 50 : 2100);
                }}
                onOpenSetup={() => {
                  if (!device.powered) handlePowerOn();
                  setTimeout(() => openMenu('setup', 0, false), device.powered ? 50 : 2100);
                }}
                onOpenService={() => {
                  if (!device.powered) handlePowerOn();
                  setTimeout(() => openMenu('service', 0, false), device.powered ? 50 : 2100);
                }}
                onToggleSunVue={toggleSunVue}
                onChangeVoicePack={(pack) => updateSetup({ voicePack: pack })}
              />
            )}
          </aside>
        )}
      </main>

      <ThermalPrinterModal
        open={printerOpen}
        strips={device.strips}
        selectedStripId={selectedStripId}
        patientId={patient.patientId}
        lang={uiLang}
        onSelectStrip={setSelectedStripId}
        onPrintNewStrip={printCurrentStrip}
        onTransmit12Lead={() => {
          setPrinterOpen(false);
          openMenu('transmit', 0, false);
        }}
        onClose={() => setPrinterOpen(false)}
      />

      <DisclaimerModal
        open={disclaimerOpen}
        lang={uiLang}
        onChangeLang={setUiLang}
        onAccept={() => {
          audioEngine.unlock();
          try {
            sessionStorage.setItem('lp15_disclaimer_ok', '1');
          } catch {
            // ignore
          }
          setDisclaimerOpen(false);
        }}
      />
    </div>
  );
};

export default App;
