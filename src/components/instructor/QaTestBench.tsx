import React, { useState } from 'react';
import { DeviceState, UiLanguage } from '../../types/lifepak';
import { audioEngine, SoundId } from '../../engine/audioEngine';
import { TRANSLATIONS } from '../../i18n/translations';

interface QaTestBenchProps {
  device: DeviceState;
  lang: UiLanguage;
  lastAudioEvent: string;
  onTriggerAllLeds: () => void;
  onRunUserTest: () => void;
  onOpenSetup: () => void;
  onOpenService: () => void;
  onToggleSunVue: () => void;
  onChangeVoicePack: (pack: 'us_synth' | 'cr2_real') => void;
}

const OEM_RECORDINGS: { id: SoundId; labelZh: string; labelEn: string; tag: string }[] = [
  { id: 'post', labelZh: '开机自检音 (POST)', labelEn: 'POST Startup Chime', tag: 'post.wav' },
  { id: 'tone_a', labelZh: '充电就绪双音提醒 (Charge Ready Warble)', labelEn: 'Charged Ready Warble Tone', tag: 'tone_a.mp3' },
  { id: 'tone_b', labelZh: '持续警报音 (Continuous Alarm 698Hz)', labelEn: 'Continuous Patient Alarm', tag: 'tone_b.mp3' },
  { id: 'tone_c', labelZh: '确认双短嘀 (Event / Shock Confirm)', labelEn: 'Double Confirm Beep', tag: 'tone_c.mp3' },
  { id: 'tone_d', labelZh: '按键 / 单短嘀 (Key / Single Beep)', labelEn: 'Key / Single Beep', tag: 'tone_d.mp3' },
  { id: 'tone_e', labelZh: 'Priority 3 三连提示音 (1046Hz × 3)', labelEn: 'Priority 3 Triple Beep', tag: 'tone_e.mp3' },
  { id: 'charging', labelZh: '电容升调充电音', labelEn: 'Capacitor Charging Whine', tag: 'charging.mp3' },
  { id: 'metronome', labelZh: 'CPR 节拍器滴答', labelEn: 'CPR Metronome Tick', tag: 'metronome.mp3' },
  { id: 'ventilate', labelZh: '3-2-1 Ventilate 停顿通气', labelEn: '3-2-1 Ventilate (30:2)', tag: 'ventilate.mp3' },
  { id: 'ventilate_word', labelZh: 'Ventilate 单词提示 (10:1)', labelEn: 'Ventilate Prompt (10:1)', tag: 'ventilate_word.wav' },
  { id: 'analyzing_now', labelZh: 'AED: Analyzing now, stand clear', labelEn: 'AED: Analyzing now', tag: 'analzing_now.mp3' },
  { id: 'shock_advised', labelZh: 'AED: Shock advised', labelEn: 'AED: Shock advised', tag: 'shock_advised.mp3' },
  { id: 'push_to_shock', labelZh: 'AED: Stand clear, push to shock', labelEn: 'AED: Push to shock', tag: 'push_to_shock.mp3' },
  { id: 'no_shock_advised', labelZh: 'AED: No shock advised', labelEn: 'AED: No shock advised', tag: 'no_shock_advised.mp3' },
  { id: 'check_patient', labelZh: 'AED: Check patient', labelEn: 'AED: Check patient', tag: 'check_patient.mp3' },
  { id: 'check_for_pulse', labelZh: 'AED: Check for pulse', labelEn: 'AED: Check for pulse', tag: 'check_for_pulse.mp3' },
  { id: 'no_pulse_start_cpr', labelZh: 'AED: If no pulse, start CPR', labelEn: 'AED: Start CPR', tag: 'no_pulse_start_cpr.mp3' },
  { id: 'push_analyze', labelZh: 'AED: If no pulse, push analyze', labelEn: 'AED: Push analyze', tag: 'push_analyze.mp3' },
];

export const QaTestBench: React.FC<QaTestBenchProps> = ({
  device,
  lang,
  lastAudioEvent,
  onTriggerAllLeds,
  onRunUserTest,
  onOpenSetup,
  onOpenService,
  onToggleSunVue,
  onChangeVoicePack,
}) => {
  const t = TRANSLATIONS[lang];
  const [testSpo2, setTestSpo2] = useState(98);

  return (
    <div className="sp-inner">
      <div className="sp-header">
        <h3>{t.qaTitle}</h3>
        <div className="qa-live-pill">
          LAST AUDIO: <b>{lastAudioEvent || 'IDLE'}</b>
        </div>
      </div>

      <div className="sp-body">
        {/* Hardware Diagnostics */}
        <div className="sp-section">
          <div className="sp-sec-lbl">{t.qaHardwareSection}</div>
          <div className="qa-btn-grid">
            <button type="button" className="ui-btn primary" onClick={onTriggerAllLeds}>
              {t.qaAllLedTest}
            </button>
            <button type="button" className="ui-btn" onClick={onToggleSunVue}>
              SunVue™ ({device.sunVue ? 'ON' : 'OFF'})
            </button>
            <button type="button" className="ui-btn" onClick={onRunUserTest}>
              {t.qaTriggerUserTest}
            </button>
            <button type="button" className="ui-btn" onClick={onOpenSetup}>
              {t.qaTriggerSetupMode}
            </button>
            <button type="button" className="ui-btn" onClick={onOpenService}>
              {t.qaTriggerServiceMode}
            </button>
            <button type="button" className="ui-btn danger" onClick={() => audioEngine.stopAll()}>
              {lang === 'zh' ? '停止全部试听音' : 'Stop All Test Audio'}
            </button>
          </div>
        </div>

        {/* Live SpO2 Pitch Sweep */}
        <div className="sp-section">
          <div className="sp-sec-lbl">{t.qaSpo2Sweep}</div>
          <div className="qa-sweep-row">
            <input
              type="range"
              min={50}
              max={100}
              value={testSpo2}
              onChange={(e) => {
                const v = Number(e.target.value);
                setTestSpo2(v);
                audioEngine.playQrsOrSpo2Tone(v, true, 0.7);
              }}
            />
            <b>{testSpo2}%</b>
            <button
              type="button"
              className="ui-btn sm primary"
              onClick={() => audioEngine.playQrsOrSpo2Tone(testSpo2, true, 0.75)}
            >
              ▶ {Math.round(262 * Math.pow(840 / 262, (testSpo2 - 50) / 50))} Hz
            </button>
          </div>
        </div>

        {/* Voice Pack Selector */}
        <div className="sp-section">
          <div className="sp-sec-lbl">{t.qaVoicePack}</div>
          <div className="sp-inline-row">
            <button
              type="button"
              className={`sp-chip ${device.setup.voicePack === 'us_synth' ? 'is-on' : ''}`}
              onClick={() => onChangeVoicePack('us_synth')}
            >
              {lang === 'zh' ? 'LIFEPAK 15 原音克隆' : 'LIFEPAK 15 Cloned'}
            </button>
            <button
              type="button"
              className={`sp-chip ${device.setup.voicePack === 'cr2_real' ? 'is-on' : ''}`}
              onClick={() => onChangeVoicePack('cr2_real')}
            >
              Stryker CR2 Real WAVs
            </button>
          </div>
          <div className="qa-sound-list" style={{ marginTop: 8 }}>
            {(['connect_electrodes', 'motion_detected', 'shock_delivered', 'no_shock_delivered', 'replace_battery'] as const).map((p) => (
              <button key={p} type="button" className="qa-snd-btn" onClick={() => audioEngine.playAedPrompt(p)}>
                <span>▶ {p.replace(/_/g, ' ').toUpperCase()}</span>
                <small>{device.setup.voicePack === 'cr2_real' ? 'CR2 WAV' : 'LP15 MP3'}</small>
              </button>
            ))}
          </div>
        </div>

        {/* Synthesized Mechanical & Clinical Sounds */}
        <div className="sp-section">
          <div className="sp-sec-lbl">
            {lang === 'zh' ? 'Web Audio 硬件精确合成声效 (10类)' : 'Web Audio Synthesized Hardware Sounds (10)'}
          </div>
          <div className="qa-sound-list">
            <button type="button" className="qa-snd-btn" onClick={() => void audioEngine.startReadyTone()}>
              <span>▶ Charged / Ready-to-Shock Warble</span>
              <small>tone_a.mp3</small>
            </button>
            <button type="button" className="qa-snd-btn" onClick={() => audioEngine.setActiveAlarmAudio(2, 8)}>
              <span>▶ Priority 1 / 2 Continuous Alarm</span>
              <small>tone_b.mp3</small>
            </button>
            <button type="button" className="qa-snd-btn" onClick={() => audioEngine.playPriority3Burst(8)}>
              <span>▶ Priority 3 Triple Advisory</span>
              <small>tone_e.mp3</small>
            </button>
            <button type="button" className="qa-snd-btn" onClick={() => audioEngine.playShockDeliveredRelay()}>
              <span>▶ HV Shock Relay Clack + Confirm</span>
              <small>SYNTH</small>
            </button>
            <button type="button" className="qa-snd-btn" onClick={() => audioEngine.playDisarmDump()}>
              <span>▶ Capacitor Internal Disarm Dump</span>
              <small>SYNTH</small>
            </button>
            <button type="button" className="qa-snd-btn" onClick={() => audioEngine.playPacerPulseBeep()}>
              <span>▶ Pacer Output Pulse Tick</span>
              <small>SYNTH</small>
            </button>
            <button type="button" className="qa-snd-btn" onClick={() => audioEngine.playKeyClick(true)}>
              <span>▶ Membrane Key Tactile Click</span>
              <small>SYNTH</small>
            </button>
            <button type="button" className="qa-snd-btn" onClick={() => audioEngine.playDialDetent(false, true)}>
              <span>▶ Speed Dial Rotary Detent</span>
              <small>SYNTH</small>
            </button>
            <button
              type="button"
              className="qa-snd-btn"
              onClick={() => {
                audioEngine.startNibpPump();
                setTimeout(() => audioEngine.playNibpValveStep(), 900);
                setTimeout(() => audioEngine.stopNibpPump(), 1500);
              }}
            >
              <span>▶ NIBP Air Pump & Valve Deflate</span>
              <small>SYNTH</small>
            </button>
            <button type="button" className="qa-snd-btn" onClick={() => audioEngine.playPrinterFeed(1.4)}>
              <span>▶ 100mm Thermal Printer Paper Feed</span>
              <small>SYNTH</small>
            </button>
            <button type="button" className="qa-snd-btn" onClick={() => audioEngine.playVentilationToneWave()}>
              <span>▶ {lang === 'zh' ? 'CPR 呼吸提示声音波 (不打断节拍)' : 'CPR Ventilation Breath Tone Wave'}</span>
              <small>SYNTH</small>
            </button>
          </div>
        </div>

        {/* All 18 OEM LIFEPAK 15 Recordings */}
        <div className="sp-section">
          <div className="sp-sec-lbl">
            {lang === 'zh' ? '原版 LIFEPAK 15 真实录音 (18项)' : 'Authentic LIFEPAK 15 OEM Recordings (18)'}
          </div>
          <div className="qa-sound-list">
            {OEM_RECORDINGS.map((r) => (
              <button
                key={r.id}
                type="button"
                className="qa-snd-btn"
                onClick={() => void audioEngine.playSample(r.id, 0.9)}
              >
                <span>▶ {lang === 'zh' ? r.labelZh : r.labelEn}</span>
                <small>{r.tag}</small>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
