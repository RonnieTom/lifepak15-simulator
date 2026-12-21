import React, { useEffect, useMemo, useRef, useState } from 'react';
import { DeviceState, FaceplateLanguage, PatientState, UiLanguage } from '../../types/lifepak';
import { FACEPLATE_ZH_LABELS } from '../../i18n/translations';
import { build12LeadSvgPath } from '../../engine/ecgEngine';
import { Lifepak15Screen, ScreenCallbacks } from './Lifepak15Screen';
import { ConnectorBay } from './ConnectorBay';

export interface HardwareButtonHandlers {
  onPowerPress: () => void;
  onPowerHoldOff: () => void;
  on12Lead: () => void;
  onTransmit: () => void;
  onCodeSummary: () => void;
  onPrint: () => void;
  onCpr: () => void;
  onAnalyze: () => void;
  onLead: () => void;
  onSize: () => void;
  onSync: () => void;
  onNibp: () => void;
  onAlarms: () => void;
  onOptions: () => void;
  onEvent: () => void;
  onHome: () => void;
  onSunVueKey: () => void;
  onEnergyStep: (delta: 1 | -1) => void;
  onCharge: () => void;
  onShockDown: () => void;
  onShockUp: () => void;
  onPacerToggle: () => void;
  onPacerRateStep: (delta: 1 | -1) => void;
  onPacerCurrentStep: (delta: 1 | -1) => void;
  onPacerPauseDown: () => void;
  onPacerPauseUp: () => void;
  onDialRotate: (delta: 1 | -1) => void;
  onDialPress: () => void;
  onUpdateConnections: (patch: Partial<PatientState['connections']>) => void;
  onUpdateBattery: (
    patch: Partial<
      Pick<DeviceState, 'battery1' | 'battery2' | 'battery1Present' | 'battery2Present' | 'auxPowerConnected'>
    >
  ) => void;
  onOpenPrinter: () => void;
}

interface Lifepak15ChassisProps {
  device: DeviceState;
  patient: PatientState;
  uiLang: UiLanguage;
  faceplateLang: FaceplateLanguage;
  menuCursor: number;
  menuEditing: boolean;
  subMenuCursor: number;
  syncLedFlash: number;
  speakerPulse: boolean;
  allLedsTest: boolean;
  showConnectorBay: boolean;
  zoom: number;
  pan: { x: number; y: number };
  onChangePan: (next: { x: number; y: number }) => void;
  onZoomWheel: (delta: number) => void;
  screenCallbacks: ScreenCallbacks;
  hw: HardwareButtonHandlers;
}

const IMG_W = 904;
const IMG_H = 823;
const ASPECT = IMG_W / IMG_H;

const rectStyle = (x: number, y: number, w: number, h: number): React.CSSProperties => ({
  left: `${(x / IMG_W) * 100}%`,
  top: `${(y / IMG_H) * 100}%`,
  width: `${(w / IMG_W) * 100}%`,
  height: `${(h / IMG_H) * 100}%`,
});

const ledStyle = (cx: number, cy: number, d: number): React.CSSProperties => ({
  left: `${((cx - d / 2) / IMG_W) * 100}%`,
  top: `${((cy - d / 2) / IMG_H) * 100}%`,
  width: `${(d / IMG_W) * 100}%`,
  height: `${(d / IMG_H) * 100}%`,
});

export const Lifepak15Chassis: React.FC<Lifepak15ChassisProps> = ({
  device,
  patient,
  uiLang,
  faceplateLang,
  menuCursor,
  menuEditing,
  subMenuCursor,
  syncLedFlash,
  speakerPulse,
  allLedsTest,
  showConnectorBay,
  zoom,
  pan,
  onChangePan,
  onZoomWheel,
  screenCallbacks,
  hw,
}) => {
  const [powerHolding, setPowerHolding] = useState(false);
  const [dialPressed, setDialPressed] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [baseSize, setBaseSize] = useState({ w: 720, h: Math.round(720 / ASPECT) });
  const [tornStripId, setTornStripId] = useState<string | null>(null);

  const powerTimerRef = useRef<number | null>(null);
  const dialElRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const lastWheelStepRef = useRef(0);
  const lastWheelEventRef = useRef(0);
  const wheelAccumRef = useRef(0);
  const dragRef = useRef({ active: false, lastAngle: 0, accum: 0, moved: false });
  const panDragRef = useRef({ active: false, moved: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  // Measure viewport to compute crisp 1x native layout base dimensions (NO GPU scale() blur!)
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      const availW = Math.max(260, rect.width - 10);
      const availH = Math.max(260, rect.height - 10);
      const h = Math.min(availH, availW / ASPECT, 1400);
      const w = h * ASPECT;
      setBaseSize({ w, h });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const handlePowerDown = () => {
    if (!device.powered) {
      hw.onPowerPress();
      return;
    }
    setPowerHolding(true);
    powerTimerRef.current = window.setTimeout(() => {
      setPowerHolding(false);
      hw.onPowerHoldOff();
    }, 1000);
  };

  const handlePowerUp = () => {
    if (powerTimerRef.current !== null) {
      clearTimeout(powerTimerRef.current);
      powerTimerRef.current = null;
    }
    setPowerHolding(false);
  };

  // Interactive wheel rotation right on the photographed Speed Dial (damped, heavy detent feel)
  useEffect(() => {
    const el = dialElRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (!device.powered) return;
      const now = performance.now();
      // Reset fractional accumulator after a short pause so every new scroll gesture starts fresh
      if (now - lastWheelEventRef.current > 240) {
        wheelAccumRef.current = 0;
      }
      lastWheelEventRef.current = now;

      // Ignore rapid burst events within 155ms of the previous detent click
      if (now - lastWheelStepRef.current < 155) return;

      // Normalize line/page wheel units to pixels and require a deliberate notch (>= 90px)
      const normDelta = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaMode === 2 ? e.deltaY * 120 : e.deltaY;
      wheelAccumRef.current += normDelta;
      if (Math.abs(wheelAccumRef.current) < 90) return;

      const dir: 1 | -1 = wheelAccumRef.current > 0 ? 1 : -1;
      wheelAccumRef.current = 0;
      lastWheelStepRef.current = now;
      hw.onDialRotate(dir);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [device.powered, hw]);

  // Ctrl + Wheel zooms smoothly without interfering with Speed Dial
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onStageWheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement)?.closest('.fp-speed-dial')) return;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        onZoomWheel(e.deltaY < 0 ? 0.15 : -0.15);
      }
    };
    el.addEventListener('wheel', onStageWheel, { passive: false });
    return () => el.removeEventListener('wheel', onStageWheel);
  }, [onZoomWheel]);

  const onStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('button, .fp-speed-dial, .lp-side-bay, .fp-strip-paper')) return;
    panDragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!panDragRef.current.active) return;
    const dx = e.clientX - panDragRef.current.startX;
    const dy = e.clientY - panDragRef.current.startY;
    if (!panDragRef.current.moved) {
      if (Math.hypot(dx, dy) < 3) return;
      panDragRef.current.moved = true;
      setIsPanning(true);
    }
    onChangePan({
      x: panDragRef.current.origX + dx,
      y: panDragRef.current.origY + dy,
    });
  };

  const onStagePointerUp = () => {
    if (!panDragRef.current.active) return;
    panDragRef.current.active = false;
    panDragRef.current.moved = false;
    setIsPanning(false);
  };

  const onDialPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (!device.powered || !dialElRef.current) return;
    const rect = dialElRef.current.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    dragRef.current = {
      active: true,
      lastAngle: Math.atan2(e.clientY - cy, e.clientX - cx),
      accum: 0,
      moved: false,
    };
    setDialPressed(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onDialPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active || !dialElRef.current) return;
    const rect = dialElRef.current.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const a = Math.atan2(e.clientY - cy, e.clientX - cx);
    let diff = a - dragRef.current.lastAngle;
    if (diff > Math.PI) diff -= Math.PI * 2;
    if (diff < -Math.PI) diff += Math.PI * 2;
    dragRef.current.lastAngle = a;
    dragRef.current.accum += diff;
    // Deliberate ~39 deg physical detent per step (prevents accidental multi-row jumps)
    if (Math.abs(dragRef.current.accum) >= 0.68) {
      const dir: 1 | -1 = dragRef.current.accum > 0 ? 1 : -1;
      dragRef.current.accum = 0;
      dragRef.current.moved = true;
      hw.onDialRotate(dir);
    }
  };

  const onDialPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    setDialPressed(false);
    if (!wasMoved && device.powered) {
      hw.onDialPress();
    }
  };

  const topAlarm = device.activeAlarms[0];
  const anyChargingBatt =
    device.auxPowerConnected &&
    ((device.battery1Present && device.battery1 < 100) || (device.battery2Present && device.battery2 < 100));
  const anyGoodBatt =
    (device.battery1Present && device.battery1 > 15) || (device.battery2Present && device.battery2 > 15);
  const latestStrip = device.strips[0] ?? null;
  const hangingStrip = latestStrip && latestStrip.id !== tornStripId ? latestStrip : null;

  const hangingStripPath = useMemo(() => {
    if (!hangingStrip) return '';
    return build12LeadSvgPath(
      hangingStrip.lead === 'Paddles' ? 'II' : hangingStrip.lead,
      hangingStrip.rhythmId,
      hangingStrip.twelveLead?.stemiLocation ?? 'none',
      hangingStrip.twelveLead?.temperature ?? 36.8,
      hangingStrip.hr ?? 72,
      204,
      74,
      4.4
    );
  }, [hangingStrip]);

  const hangingStripPathCh2 = useMemo(() => {
    if (!hangingStrip) return '';
    return build12LeadSvgPath(
      hangingStrip.lead === 'II' ? 'III' : 'II',
      hangingStrip.rhythmId,
      hangingStrip.twelveLead?.stemiLocation ?? 'none',
      hangingStrip.twelveLead?.temperature ?? 36.8,
      hangingStrip.hr ?? 72,
      204,
      58,
      4.4
    );
  }, [hangingStrip]);

  const stripDateTag = useMemo(() => {
    const d = new Date();
    const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    const dd = String(d.getDate()).padStart(2, '0');
    const yy = String(d.getFullYear()).slice(-2);
    return `${dd} ${months[d.getMonth()]} ${yy}`;
  }, []);

  const zhTag = (en: string) =>
    faceplateLang === 'zh' && FACEPLATE_ZH_LABELS[en] ? (
      <span className="fp-zh-tag">{FACEPLATE_ZH_LABELS[en]}</span>
    ) : null;

  const therapyShort =
    patient.connections.therapyAccessory === 'quik_combo'
      ? patient.connections.padsOnChest
        ? 'QUIK-COMBO'
        : 'PADS OFF'
      : patient.connections.therapyAccessory === 'hard_paddles'
      ? 'PADDLES'
      : patient.connections.therapyAccessory === 'internal_paddles'
      ? 'INT ≤50J'
      : patient.connections.therapyAccessory === 'test_load'
      ? '50Ω LOAD'
      : 'UNPLUGGED';

  const scaledW = Math.round(baseSize.w * zoom);
  const scaledH = Math.round(baseSize.h * zoom);

  return (
    <div className="lp15-stage-wrap">
      {showConnectorBay && (
        <ConnectorBay
          device={device}
          patient={patient}
          lang={uiLang}
          onUpdateConnections={hw.onUpdateConnections}
          onUpdateBattery={hw.onUpdateBattery}
        />
      )}

      {/* PURE-VECTOR ZOOM & DRAG-TO-PAN VIEWPORT (ZERO GPU scale() BLUR!) */}
      <div
        ref={stageRef}
        className={`lp15-pan-viewport ${zoom > 1.01 ? 'is-zoomed' : ''} ${isPanning ? 'is-panning' : ''}`}
        onPointerDown={onStagePointerDown}
        onPointerMove={onStagePointerMove}
        onPointerUp={onStagePointerUp}
        onPointerCancel={onStagePointerUp}
      >
        <div
          className="lp15-photo-shell"
          style={{
            width: `${scaledW}px`,
            height: `${scaledH}px`,
            transform: `translate(${Math.round(pan.x)}px, ${Math.round(pan.y)}px)`,
          }}
        >
          <img
            src="./devices/lifepak15-faceplate.png"
            alt="LIFEPAK 15 Monitor/Defibrillator Front Faceplate"
            className="lp15-photo-base"
            draggable={false}
          />

          {/* === 1. STRICTLY NON-CLICKABLE 640x480 LCD SCREEN === */}
          <div className="fp-lcd-mount" style={rectStyle(194, 218, 404, 308)}>
            <Lifepak15Screen
              device={device}
              patient={patient}
              uiLang={uiLang}
              faceplateLang={faceplateLang}
              menuCursor={menuCursor}
              menuEditing={menuEditing}
              subMenuCursor={subMenuCursor}
              callbacks={screenCallbacks}
            />
          </div>

          {/* === 2. REAL PHOTO-MAPPED LED GLOW LENSES === */}
          <span
            className={`fp-led green ${allLedsTest || device.auxPowerConnected ? 'is-on' : ''} ${
              anyChargingBatt ? 'is-blink' : ''
            }`}
            style={ledStyle(668, 219, 10)}
          />
          <span
            className={`fp-led green ${allLedsTest || anyGoodBatt ? 'is-on' : ''}`}
            style={ledStyle(695, 219, 10)}
          />
          <span
            className={`fp-led amber ${allLedsTest || device.serviceFaultCode ? 'is-on is-blink' : ''}`}
            style={ledStyle(721, 219, 10)}
          />
          <span
            className={`fp-led green ${allLedsTest || device.powered ? 'is-on' : ''}`}
            style={ledStyle(757, 212, 13)}
          />
          <span
            className={`fp-led amber ${
              allLedsTest || device.aedPhase === 'analyzing' || device.activeAlarms.some((a) => a.id === 'vf_vt')
                ? 'is-on is-blink'
                : ''
            }`}
            style={ledStyle(670, 274, 11)}
          />
          <span
            key={`sync-${syncLedFlash}`}
            className={`fp-led green ${allLedsTest || device.syncEnabled ? 'is-on' : ''} ${
              device.syncEnabled && syncLedFlash > 0 ? 'is-flash' : ''
            }`}
            style={ledStyle(668, 332, 9)}
          />
          <span
            className={`fp-led green ${allLedsTest || device.nibpMeasuring ? 'is-on is-blink' : ''}`}
            style={ledStyle(668, 365, 9)}
          />
          <span
            className={`fp-led ${
              allLedsTest || topAlarm?.priority === 1
                ? 'red is-on is-blink'
                : topAlarm
                ? 'amber is-on is-blink'
                : device.alarmsEnabled && device.powered
                ? 'green is-on'
                : ''
            }`}
            style={ledStyle(668, 393, 9)}
          />
          <span
            className={`fp-led green ${allLedsTest || device.pacerActive ? 'is-on' : ''}`}
            style={ledStyle(756, 365, 9)}
          />

          {/* === 3. ACOUSTIC SPEAKER & REAL EXTRUDING 100mm THERMAL STRIP PRINTER === */}
          <div
            className={`fp-speaker-ring ${speakerPulse ? 'is-active' : ''}`}
            style={rectStyle(74, 596, 100, 100)}
            aria-hidden="true"
          />

          <button
            type="button"
            className="fp-printer-door-hit"
            style={rectStyle(255, 611, 310, 125)}
            onClick={hw.onOpenPrinter}
            title={uiLang === 'zh' ? `100mm 热敏纸仓 (${device.strips.length}份)` : `100mm Printer (${device.strips.length})`}
          />

          {/* AUTHENTIC 100mm LIFEPAK 15 VERTICAL HANGING THERMAL STRIP (TIME AXIS ALONG FEED DIRECTION, -90° ROTATED!) */}
          <div className="fp-strip-chute" style={rectStyle(286, 597, 250, 16)}>
            {hangingStrip && (
              <div
                key={hangingStrip.id}
                className={`fp-strip-window ${device.printingActive ? 'is-feeding' : 'is-stopped'}`}
                onClick={(e) => {
                  e.stopPropagation();
                  hw.onOpenPrinter();
                }}
                title={
                  uiLang === 'zh'
                    ? '点击展开横向查看完整 12 秒热敏打印单（再按 PRINT 可随时停止走纸）'
                    : 'Click to inspect full 12s horizontal printout (press PRINT again to stop feed)'
                }
              >
                <div className="fp-strip-paper">
                  <svg
                    viewBox="0 0 195 232"
                    className="fp-strip-vert-svg"
                    aria-label="LIFEPAK 15 100mm Thermal ECG Strip"
                  >
                    <defs>
                      <pattern id="lpStripGridPat" width="15" height="15" patternUnits="userSpaceOnUse">
                        <rect width="15" height="15" fill="#fff4f4" />
                        <path
                          d="M 3 0 V 15 M 6 0 V 15 M 9 0 V 15 M 12 0 V 15 M 0 3 H 15 M 0 6 H 15 M 0 9 H 15 M 0 12 H 15"
                          fill="none"
                          stroke="rgba(225, 100, 100, 0.22)"
                          strokeWidth="0.45"
                        />
                        <path
                          d="M 15 0 L 0 0 0 15"
                          fill="none"
                          stroke="rgba(205, 65, 65, 0.48)"
                          strokeWidth="0.7"
                        />
                      </pattern>
                      <linearGradient id="lpStripSlotShadow" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#000000" stopOpacity="0.48" />
                        <stop offset="45%" stopColor="#000000" stopOpacity="0.14" />
                        <stop offset="100%" stopColor="#000000" stopOpacity="0" />
                      </linearGradient>
                      <linearGradient id="lpStripPaperCurl" x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0%" stopColor="#000000" stopOpacity="0.09" />
                        <stop offset="8%" stopColor="#000000" stopOpacity="0" />
                        <stop offset="92%" stopColor="#000000" stopOpacity="0" />
                        <stop offset="100%" stopColor="#000000" stopOpacity="0.11" />
                      </linearGradient>
                    </defs>

                    {/* Rotated -90deg: x=[0..226] runs BOTTOM (leading edge t=0) -> TOP (printhead), y=[0..195] runs LEFT (header) -> RIGHT (footer) */}
                    <g transform="translate(0, 226) rotate(-90)">
                      {/* Warm thermal chart paper base */}
                      <rect x="0" y="0" width="226" height="195" fill="#fffafa" />

                      {/* Pure-white 12mm top annotation margin (hangs along LEFT edge) */}
                      <text x="5" y="10.5" fill="#111111" fontSize="6.8" fontWeight="700" fontFamily="Consolas, monospace">
                        {stripDateTag} {hangingStrip.timestamp}  HR {hangingStrip.hr ?? '---'}  SpO2 {hangingStrip.spo2 ?? '--'}%  CO2 {hangingStrip.etco2 ?? '--'}
                      </text>
                      <text x="5" y="19.5" fill="#2b2b2b" fontSize="6.2" fontWeight="700" fontFamily="Consolas, monospace">
                        LEAD {hangingStrip.lead} ×{hangingStrip.gain}  {hangingStrip.speedMmSec}mm/s  {device.ecgBandwidth === 'diagnostic' ? '0.05-150Hz' : '0.5-40Hz'}  NIBP {hangingStrip.nibp}
                      </text>
                      {/* 3-second margin ticks */}
                      <polygon points="44,22 48,22 46,26" fill="#111111" />
                      <polygon points="116,22 120,22 118,26" fill="#111111" />
                      <polygon points="188,22 192,22 190,26" fill="#111111" />
                      <line x1="0" y1="27" x2="226" y2="27" stroke="rgba(200, 65, 65, 0.6)" strokeWidth="0.9" />

                      {/* 80mm active 1mm / 5mm red-coral ECG millimeter grid */}
                      <rect x="0" y="27" width="226" height="148" fill="url(#lpStripGridPat)" />

                      {/* Channel 1: 10mm/mV calibration step + primary ECG trace */}
                      <path d="M 3,84 L 7,84 L 7,44 L 14,44 L 14,84 L 18,84" fill="none" stroke="#111111" strokeWidth="1.1" />
                      <text x="21" y="40" fill="#111111" fontSize="7.2" fontWeight="800" fontFamily="Consolas, monospace">
                        {hangingStrip.lead}
                      </text>
                      <g transform="translate(18, 33)">
                        <path d={hangingStripPath} fill="none" stroke="#0d0d0d" strokeWidth="1.25" strokeLinejoin="round" />
                      </g>

                      {/* Channel divider */}
                      <line x1="0" y1="110" x2="226" y2="110" stroke="rgba(205, 75, 75, 0.35)" strokeWidth="0.7" />

                      {/* Channel 2: 10mm/mV cal step + secondary reference trace */}
                      <path d="M 3,152 L 7,152 L 7,124 L 14,124 L 14,152 L 18,152" fill="none" stroke="#111111" strokeWidth="1.0" />
                      <text x="21" y="122" fill="#111111" fontSize="6.8" fontWeight="800" fontFamily="Consolas, monospace">
                        {hangingStrip.lead === 'II' ? 'III' : 'II'}
                      </text>
                      <g transform="translate(18, 113)">
                        <path d={hangingStripPathCh2} fill="none" stroke="#151515" strokeWidth="1.1" strokeLinejoin="round" />
                      </g>

                      {/* Pure-white bottom LIFEPAK 15 footer margin (hangs along RIGHT edge) */}
                      <line x1="0" y1="175" x2="226" y2="175" stroke="rgba(200, 65, 65, 0.5)" strokeWidth="0.85" />
                      <text x="5" y="187.5" fill="#222222" fontSize="6.3" fontWeight="800" fontFamily="Consolas, monospace">
                        LIFEPAK 15 · SN 42015892 · ID {patient.patientId} · PHYSIO-CONTROL
                      </text>
                    </g>

                    {/* Subtle 3D curl shading & printer chute top cast shadow */}
                    <rect x="0" y="0" width="195" height="226" fill="url(#lpStripPaperCurl)" pointerEvents="none" />
                    <rect x="0" y="0" width="195" height="16" fill="url(#lpStripSlotShadow)" pointerEvents="none" />

                    {/* Realistic serrated tear edge at leading bottom of paper */}
                    <path
                      d="M0,226 L5,231 L10,226 L15,231 L20,226 L25,231 L30,226 L35,231 L40,226 L45,231 L50,226 L55,231 L60,226 L65,231 L70,226 L75,231 L80,226 L85,231 L90,226 L95,231 L100,226 L105,231 L110,226 L115,231 L120,226 L125,231 L130,226 L135,231 L140,226 L145,231 L150,226 L155,231 L160,226 L165,231 L170,226 L175,231 L180,226 L185,231 L190,226 L195,231 L195,226 Z"
                      fill="#f5eeee"
                    />
                  </svg>

                  <button
                    type="button"
                    className="fp-strip-tear"
                    onClick={(e) => {
                      e.stopPropagation();
                      setTornStripId(hangingStrip.id);
                    }}
                    title={uiLang === 'zh' ? '撕下纸带（仍保存在打印记录中）' : 'Tear off strip (saved in history)'}
                  >
                    {uiLang === 'zh' ? '撕下' : 'Tear'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* === 4. LEFT HARD KEYS (NO HOVER BORDERS) === */}
          <button type="button" className="fp-key is-pill" style={rectStyle(71, 417, 65, 25)} onClick={hw.on12Lead} title="12-LEAD">
            {zhTag('12-LEAD')}
          </button>
          <button type="button" className="fp-key is-pill" style={rectStyle(71, 448, 65, 25)} onClick={hw.onTransmit} title="TRANSMIT">
            {zhTag('TRANSMIT')}
          </button>
          <button type="button" className="fp-key is-pill" style={rectStyle(71, 480, 65, 26)} onClick={hw.onCodeSummary} title="CODE SUMMARY">
            {zhTag('CODE SUMMARY')}
          </button>
          <button type="button" className="fp-key is-pill" style={rectStyle(71, 513, 65, 25)} onClick={hw.onPrint} title="PRINT">
            {zhTag('PRINT')}
          </button>

          {/* === 5. RIGHT DECK — POWER & MONITORING COLUMN === */}
          <button
            type="button"
            className={`fp-key is-pill ${powerHolding ? 'is-holding-off' : ''}`}
            style={rectStyle(745, 200, 68, 24)}
            onPointerDown={handlePowerDown}
            onPointerUp={handlePowerUp}
            onPointerLeave={handlePowerUp}
            title={device.powered ? (uiLang === 'zh' ? 'ON：长按 1 秒关机' : 'ON: Hold 1s to turn OFF') : 'ON'}
          >
            {zhTag('ON')}
          </button>

          <button type="button" className="fp-key is-pill" style={rectStyle(659, 234, 67, 24)} onClick={hw.onCpr} title="CPR">
            {zhTag('CPR')}
          </button>
          <button type="button" className="fp-key is-pill" style={rectStyle(659, 262, 67, 24)} onClick={hw.onAnalyze} title="ANALYZE">
            {zhTag('ANALYZE')}
          </button>
          <button type="button" className="fp-key is-rect" style={rectStyle(659, 290, 31, 24)} onClick={hw.onLead} title="LEAD">
            {zhTag('LEAD')}
          </button>
          <button type="button" className="fp-key is-rect" style={rectStyle(695, 290, 31, 24)} onClick={hw.onSize} title="SIZE">
            {zhTag('SIZE')}
          </button>
          <button type="button" className="fp-key is-pill" style={rectStyle(659, 320, 67, 24)} onClick={hw.onSync} title="SYNC">
            {zhTag('SYNC')}
          </button>
          <button type="button" className="fp-key is-pill" style={rectStyle(659, 353, 67, 24)} onClick={hw.onNibp} title="NIBP">
            {zhTag('NIBP')}
          </button>
          <button type="button" className="fp-key is-pill" style={rectStyle(659, 381, 67, 24)} onClick={hw.onAlarms} title="ALARMS">
            {zhTag('ALARMS')}
          </button>
          <button type="button" className="fp-key is-pill" style={rectStyle(659, 409, 67, 24)} onClick={hw.onOptions} title="OPTIONS">
            {zhTag('OPTIONS')}
          </button>
          <button type="button" className="fp-key is-pill" style={rectStyle(659, 438, 67, 24)} onClick={hw.onEvent} title="EVENT">
            {zhTag('EVENT')}
          </button>
          <button type="button" className="fp-key is-round" style={rectStyle(660, 472, 32, 34)} onClick={hw.onHome} title="HOME SCREEN">
            {zhTag('HOME SCREEN')}
          </button>
          <button
            type="button"
            className="fp-key is-round"
            style={rectStyle(791, 472, 26, 26)}
            onClick={hw.onSunVueKey}
            title={uiLang === 'zh' ? '日间黑白高对比模式 (SunVue™)' : 'SunVue™ High-Contrast B&W Mode'}
          />

          {/* === 6. RIGHT DECK — YELLOW DEFIB ZONE === */}
          <button type="button" className="fp-key is-half-l" style={rectStyle(745, 234, 34, 25)} onClick={() => hw.onEnergyStep(-1)} title="ENERGY ▼" />
          <button type="button" className="fp-key is-half-r" style={rectStyle(779, 234, 35, 25)} onClick={() => hw.onEnergyStep(1)} title="ENERGY ▲" />
          <button type="button" className="fp-key is-pill" style={rectStyle(745, 262, 69, 24)} onClick={hw.onCharge} title="CHARGE">
            {zhTag('CHARGE')}
          </button>
          <button
            type="button"
            className="fp-key is-shock-round"
            style={rectStyle(761, 293, 38, 38)}
            onPointerDown={hw.onShockDown}
            onPointerUp={hw.onShockUp}
            onPointerLeave={hw.onShockUp}
            title={device.syncEnabled ? 'HOLD SHOCK (SYNC)' : 'SHOCK'}
          >
            {zhTag('SHOCK')}
          </button>

          {/* === 7. RIGHT DECK — GREEN PACER ZONE === */}
          <button type="button" className="fp-key is-pill" style={rectStyle(745, 353, 69, 24)} onClick={hw.onPacerToggle} title="PACER">
            {zhTag('PACER')}
          </button>
          <button type="button" className="fp-key is-half-l" style={rectStyle(745, 381, 34, 24)} onClick={() => hw.onPacerRateStep(-1)} title="RATE ▼" />
          <button type="button" className="fp-key is-half-r" style={rectStyle(779, 381, 35, 24)} onClick={() => hw.onPacerRateStep(1)} title="RATE ▲" />
          <button type="button" className="fp-key is-half-l" style={rectStyle(745, 409, 34, 24)} onClick={() => hw.onPacerCurrentStep(-1)} title="CURRENT ◀" />
          <button type="button" className="fp-key is-half-r" style={rectStyle(779, 409, 35, 24)} onClick={() => hw.onPacerCurrentStep(1)} title="CURRENT ▶" />
          <button
            type="button"
            className="fp-key is-pill"
            style={rectStyle(745, 438, 69, 24)}
            onPointerDown={hw.onPacerPauseDown}
            onPointerUp={hw.onPacerPauseUp}
            onPointerLeave={hw.onPacerPauseUp}
            title="PAUSE (4:1)"
          >
            {zhTag('PAUSE')}
          </button>

          {/* === 8. LOWER-RIGHT ROTARY SPEED DIAL === */}
          <div
            ref={dialElRef}
            role="button"
            tabIndex={0}
            aria-label="SPEED DIAL"
            className={`fp-speed-dial ${dialPressed ? 'is-pressed' : ''} ${!device.powered ? 'is-disabled' : ''}`}
            style={rectStyle(699, 501, 131, 131)}
            onPointerDown={onDialPointerDown}
            onPointerMove={onDialPointerMove}
            onPointerUp={onDialPointerUp}
            title={
              uiLang === 'zh'
                ? 'SPEED DIAL：滚轮或拖拽旋转选择，点击中心按压确认'
                : 'SPEED DIAL: Scroll or drag to rotate, click center to press'
            }
          />

          {/* === 9. LOWER-RIGHT THERAPY PORT === */}
          <button
            type="button"
            className="fp-therapy-hit"
            style={rectStyle(710, 668, 126, 92)}
            onClick={() => {
              const order: PatientState['connections']['therapyAccessory'][] = [
                'quik_combo',
                'hard_paddles',
                'internal_paddles',
                'test_load',
                'none',
              ];
              const next = order[(order.indexOf(patient.connections.therapyAccessory) + 1) % order.length];
              hw.onUpdateConnections({
                therapyAccessory: next,
                padsOnChest: next === 'quik_combo' || next === 'hard_paddles' || next === 'internal_paddles',
              });
            }}
            title="THERAPY PORT"
          >
            <span className="fp-therapy-chip">{therapyShort}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
