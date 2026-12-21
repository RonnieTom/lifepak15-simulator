import React from 'react';
import {
  Activity,
  Cable,
  ClipboardCheck,
  Globe,
  Maximize2,
  PanelRight,
  Printer,
  RotateCcw,
  ShieldAlert,
  Sliders,
  Sun,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AppMode, FaceplateLanguage, UiLanguage } from '../types/lifepak';
import { TRANSLATIONS } from '../i18n/translations';

interface TopBarProps {
  mode: AppMode;
  uiLang: UiLanguage;
  faceplateLang: FaceplateLanguage;
  sunVue: boolean;
  muted: boolean;
  volume: number;
  zoom: number;
  hasPanOffset: boolean;
  stripCount: number;
  showConnectorBay: boolean;
  showRightPanel: boolean;
  onChangeMode: (m: AppMode) => void;
  onChangeUiLang: (l: UiLanguage) => void;
  onChangeFaceplateLang: (l: FaceplateLanguage) => void;
  onToggleSunVue: () => void;
  onToggleMute: () => void;
  onChangeVolume: (v: number) => void;
  onZoomStep: (delta: number) => void;
  onResetZoomPan: () => void;
  onToggleConnectorBay: () => void;
  onToggleRightPanel: () => void;
  onOpenPrinter: () => void;
  onOpenDisclaimer: () => void;
  onReset: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  mode,
  uiLang,
  faceplateLang,
  sunVue,
  muted,
  volume,
  zoom,
  hasPanOffset,
  stripCount,
  showConnectorBay,
  showRightPanel,
  onChangeMode,
  onChangeUiLang,
  onChangeFaceplateLang,
  onToggleSunVue,
  onToggleMute,
  onChangeVolume,
  onZoomStep,
  onResetZoomPan,
  onToggleConnectorBay,
  onToggleRightPanel,
  onOpenPrinter,
  onOpenDisclaimer,
  onReset,
}) => {
  const t = TRANSLATIONS[uiLang];

  return (
    <header className="studio-bar">
      <div className="sb-left">
        <img
          src="./logos/physio-control-logo.png"
          alt="Physio-Control"
          className="sb-physio-logo"
          draggable={false}
        />
        <span className="sb-title">LIFEPAK 15</span>
        <span className="sb-divider" />
        <nav className="sb-nav" aria-label="Simulator Modes">
          <button
            type="button"
            className={mode === 'sandbox' ? 'is-on' : ''}
            onClick={() => onChangeMode('sandbox')}
          >
            <Sliders size={13} />
            <span>{t.modeSandbox}</span>
          </button>
          <button
            type="button"
            className={mode === 'scenario' ? 'is-on' : ''}
            onClick={() => onChangeMode('scenario')}
          >
            <ClipboardCheck size={13} />
            <span>{t.modeScenario}</span>
          </button>
          <button
            type="button"
            className={mode === 'qa' ? 'is-on' : ''}
            onClick={() => onChangeMode('qa')}
          >
            <Activity size={13} />
            <span>{t.modeQa}</span>
          </button>
        </nav>
      </div>

      <div className="sb-right">
        {/* Manual Zoom & Reset View (Drag blank area to pan!) */}
        <div
          className="sb-seg"
          title={
            uiLang === 'zh'
              ? '缩放设备（放大后按住空白处拖拽移动视图）'
              : 'Zoom device (drag blank area to pan when zoomed)'
          }
        >
          <button type="button" onClick={() => onZoomStep(-0.2)} title="Zoom Out">
            <ZoomOut size={12} />
          </button>
          <button
            type="button"
            className={zoom !== 1 || hasPanOffset ? 'is-on' : ''}
            onClick={onResetZoomPan}
            title={uiLang === 'zh' ? '重置缩放与位置 (100%)' : 'Reset Zoom & Pan (100%)'}
          >
            {Math.round(zoom * 100)}%
          </button>
          <button type="button" onClick={() => onZoomStep(0.2)} title="Zoom In">
            <ZoomIn size={12} />
          </button>
          {(zoom !== 1 || hasPanOffset) && (
            <button type="button" onClick={onResetZoomPan} title={uiLang === 'zh' ? '居中复位' : 'Center View'}>
              <Maximize2 size={11} />
            </button>
          )}
        </div>

        {/* Language Switcher: Chinese / English */}
        <div className="sb-seg" title={t.uiLangLabel}>
          <Globe size={12} className="sb-ico" />
          <button type="button" className={uiLang === 'zh' ? 'is-on' : ''} onClick={() => onChangeUiLang('zh')}>
            中文
          </button>
          <button type="button" className={uiLang === 'en' ? 'is-on' : ''} onClick={() => onChangeUiLang('en')}>
            EN
          </button>
        </div>

        {/* Faceplate Labels */}
        <div className="sb-seg" title={t.faceplateLangLabel}>
          <button
            type="button"
            className={faceplateLang === 'en' ? 'is-on' : ''}
            onClick={() => onChangeFaceplateLang('en')}
          >
            {t.faceplateEn}
          </button>
          <button
            type="button"
            className={faceplateLang === 'zh' ? 'is-on' : ''}
            onClick={() => onChangeFaceplateLang('zh')}
          >
            {t.faceplateZh}
          </button>
        </div>

        <span className="sb-divider" />

        {/* Audio Volume */}
        <div className="sb-vol">
          <button type="button" className="sb-btn icon" onClick={onToggleMute} title={muted ? t.unmute : t.mute}>
            {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
          </button>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(volume * 100)}
            onChange={(e) => onChangeVolume(Number(e.target.value) / 100)}
            title={t.volume}
          />
        </div>

        <button type="button" className={`sb-btn ${sunVue ? 'is-active' : ''}`} onClick={onToggleSunVue} title={t.sunVue}>
          <Sun size={13} />
          <span>SunVue</span>
        </button>

        <button type="button" className={`sb-btn ${showConnectorBay ? 'is-active' : ''}`} onClick={onToggleConnectorBay}>
          <Cable size={13} />
          <span>{uiLang === 'zh' ? '接口与电池' : 'Ports'}</span>
        </button>

        <button type="button" className="sb-btn" onClick={onOpenPrinter}>
          <Printer size={13} />
          <span>{stripCount}</span>
        </button>

        <button type="button" className={`sb-btn ${showRightPanel ? 'is-active' : ''}`} onClick={onToggleRightPanel}>
          <PanelRight size={13} />
          <span>{uiLang === 'zh' ? '控制台' : 'Panel'}</span>
        </button>

        <button type="button" className="sb-btn icon" onClick={onOpenDisclaimer} title={t.disclaimerShowAgain}>
          <ShieldAlert size={14} />
        </button>

        <button type="button" className="sb-btn icon danger" onClick={onReset} title={t.resetSim}>
          <RotateCcw size={13} />
        </button>
      </div>
    </header>
  );
};
