import React, { useState } from 'react';
import { Co2Morphology, DeviceState, PatientState, RhythmId, StemiLocation, UiLanguage } from '../../types/lifepak';
import { RHYTHM_CATALOG } from '../../engine/constants';
import { TRANSLATIONS } from '../../i18n/translations';

interface InstructorPanelProps {
  device: DeviceState;
  patient: PatientState;
  lang: UiLanguage;
  onUpdatePatient: (patch: Partial<PatientState>) => void;
  onUpdateArtifacts: (patch: Partial<PatientState['artifacts']>) => void;
  onUpdateConnections: (patch: Partial<PatientState['connections']>) => void;
  onInjectDeviceFault: (patch: Partial<Pick<DeviceState, 'serviceFaultCode' | 'printerPaperOut' | 'printerDoorOpen' | 'battery1' | 'battery2' | 'apneaSeconds'>>) => void;
  onApplyPreset: (preset: 'normal' | 'vf_arrest' | 'stemi_ant' | 'svt_unstable' | 'chb' | 'co_toxic' | 'asthma_sharkfin' | 'hypothermia') => void;
}

export const InstructorPanel: React.FC<InstructorPanelProps> = ({
  device,
  patient,
  lang,
  onUpdatePatient,
  onUpdateArtifacts,
  onUpdateConnections,
  onInjectDeviceFault,
  onApplyPreset,
}) => {
  const t = TRANSLATIONS[lang];
  const [tab, setTab] = useState<'phys' | 'conn' | 'cpr' | 'faults'>('phys');

  const rhythms = Object.values(RHYTHM_CATALOG);
  const meta = RHYTHM_CATALOG[patient.rhythm];

  const handleRhythmChange = (id: RhythmId) => {
    const m = RHYTHM_CATALOG[id];
    onUpdatePatient({
      rhythm: id,
      heartRate: m.defaultHr,
      systolic: m.perfusing ? (id === 'svt' || id === 'complete_heart_block' ? 78 : 120) : 0,
      diastolic: m.perfusing ? (id === 'svt' || id === 'complete_heart_block' ? 48 : 76) : 0,
      spo2: m.perfusing ? Math.max(92, patient.spo2 || 96) : 0,
      etco2: m.perfusing ? Math.max(32, patient.etco2 || 36) : 12,
      respRate: m.perfusing ? Math.max(12, patient.respRate || 15) : 0,
      co2Morphology: m.perfusing ? 'normal' : 'cpr',
    });
  };

  return (
    <div className="sp-inner">
      <div className="sp-header">
        <h3>{t.instructorTitle}</h3>
        <div className="sp-tabs">
          <button type="button" className={tab === 'phys' ? 'is-on' : ''} onClick={() => setTab('phys')}>
            {t.tabPhysiology}
          </button>
          <button type="button" className={tab === 'conn' ? 'is-on' : ''} onClick={() => setTab('conn')}>
            {t.tabConnections}
          </button>
          <button type="button" className={tab === 'cpr' ? 'is-on' : ''} onClick={() => setTab('cpr')}>
            {t.tabDrugsAndCpr}
          </button>
          <button type="button" className={tab === 'faults' ? 'is-on' : ''} onClick={() => setTab('faults')}>
            {t.tabFaults}
          </button>
        </div>
      </div>

      <div className="sp-body">
        {tab === 'phys' && (
          <>
            {/* Quick Clinical Presets */}
            <div className="sp-section">
              <div className="sp-sec-lbl">{t.quickPresets}</div>
              <div className="sp-preset-grid">
                <button type="button" onClick={() => onApplyPreset('normal')}>
                  {lang === 'zh' ? '正常窦性' : 'Normal NSR'}
                </button>
                <button type="button" className="is-red" onClick={() => onApplyPreset('vf_arrest')}>
                  {lang === 'zh' ? '室颤骤停 (VF)' : 'VF Arrest'}
                </button>
                <button type="button" className="is-amber" onClick={() => onApplyPreset('svt_unstable')}>
                  {lang === 'zh' ? '不稳定 SVT' : 'Unstable SVT'}
                </button>
                <button type="button" className="is-amber" onClick={() => onApplyPreset('chb')}>
                  {lang === 'zh' ? '三度房室阻滞' : '3° AV Block'}
                </button>
                <button type="button" className="is-red" onClick={() => onApplyPreset('stemi_ant')}>
                  {lang === 'zh' ? '前壁 STEMI' : 'Anterior STEMI'}
                </button>
                <button type="button" onClick={() => onApplyPreset('co_toxic')}>
                  {lang === 'zh' ? 'CO 中毒 SpCO' : 'CO Poisoning'}
                </button>
                <button type="button" onClick={() => onApplyPreset('asthma_sharkfin')}>
                  {lang === 'zh' ? '哮喘鲨鱼鳍CO₂' : 'Sharkfin CO₂'}
                </button>
                <button type="button" onClick={() => onApplyPreset('hypothermia')}>
                  {lang === 'zh' ? '低体温 J 波' : 'Hypothermia'}
                </button>
              </div>
            </div>

            {/* 25-Rhythm Selector */}
            <div className="sp-section">
              <label className="sp-sec-lbl">{t.rhythmSelect}</label>
              <select
                className="sp-select"
                value={patient.rhythm}
                onChange={(e) => handleRhythmChange(e.target.value as RhythmId)}
              >
                {rhythms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {lang === 'zh' ? `${r.nameZh} — ${r.nameEn}` : r.nameEn}
                  </option>
                ))}
              </select>
              <div className="sp-rhythm-desc">
                <span className={`sp-pill ${meta.shockable ? 'red' : meta.cardiovert ? 'amber' : meta.perfusing ? 'green' : 'gray'}`}>
                  {meta.shockable
                    ? lang === 'zh'
                      ? '可电击 (SHOCKABLE)'
                      : 'SHOCKABLE'
                    : meta.cardiovert
                    ? lang === 'zh'
                      ? '同步复律适应症 (SYNC)'
                      : 'SYNC CARDIOVERT'
                    : meta.perfusing
                    ? lang === 'zh'
                      ? '有灌注'
                      : 'PERFUSING'
                    : lang === 'zh'
                      ? '不可电击骤停'
                      : 'NON-SHOCKABLE'}
                </span>
                <p>{lang === 'zh' ? meta.descriptionZh : meta.descriptionEn}</p>
              </div>

              {patient.rhythm === 'stemi' && (
                <div className="sp-inline-row">
                  <span>{t.stemiZone}:</span>
                  {(['anterior', 'inferior', 'lateral', 'posterior'] as StemiLocation[]).map((loc) => (
                    <button
                      key={loc}
                      type="button"
                      className={`sp-chip ${patient.stemiLocation === loc ? 'is-on' : ''}`}
                      onClick={() => onUpdatePatient({ stemiLocation: loc })}
                    >
                      {loc.toUpperCase()}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Vitals Sliders */}
            <div className="sp-section sp-sliders">
              <div className="sp-slider">
                <div className="sp-sl-head">
                  <span>{t.heartRate}</span>
                  <b>{patient.heartRate} bpm</b>
                </div>
                <input
                  type="range"
                  min={0}
                  max={240}
                  value={patient.heartRate}
                  onChange={(e) => onUpdatePatient({ heartRate: Number(e.target.value) })}
                />
              </div>

              <div className="sp-slider">
                <div className="sp-sl-head">
                  <span>{t.spo2Label}</span>
                  <b>{patient.spo2} %</b>
                </div>
                <input
                  type="range"
                  min={40}
                  max={100}
                  value={patient.spo2}
                  onChange={(e) => onUpdatePatient({ spo2: Number(e.target.value) })}
                />
              </div>

              <div className="sp-slider-two">
                <div className="sp-slider">
                  <div className="sp-sl-head">
                    <span>{t.spcoLabel}</span>
                    <b>{patient.spco.toFixed(0)} %</b>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={45}
                    value={patient.spco}
                    onChange={(e) => onUpdatePatient({ spco: Number(e.target.value) })}
                  />
                </div>
                <div className="sp-slider">
                  <div className="sp-sl-head">
                    <span>{t.spmetLabel}</span>
                    <b>{patient.spmet.toFixed(1)} %</b>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={25}
                    step={0.5}
                    value={patient.spmet}
                    onChange={(e) => onUpdatePatient({ spmet: Number(e.target.value) })}
                  />
                </div>
              </div>

              <div className="sp-slider-two">
                <div className="sp-slider">
                  <div className="sp-sl-head">
                    <span>{lang === 'zh' ? '收缩压 Sys' : 'Systolic'}</span>
                    <b>{patient.systolic} mmHg</b>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={240}
                    value={patient.systolic}
                    onChange={(e) => onUpdatePatient({ systolic: Number(e.target.value), ip1Sys: Number(e.target.value) })}
                  />
                </div>
                <div className="sp-slider">
                  <div className="sp-sl-head">
                    <span>{lang === 'zh' ? '舒张压 Dia' : 'Diastolic'}</span>
                    <b>{patient.diastolic} mmHg</b>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={140}
                    value={patient.diastolic}
                    onChange={(e) => onUpdatePatient({ diastolic: Number(e.target.value), ip1Dia: Number(e.target.value) })}
                  />
                </div>
              </div>

              <div className="sp-slider-two">
                <div className="sp-slider">
                  <div className="sp-sl-head">
                    <span>{t.etco2Label}</span>
                    <b>{patient.etco2} mmHg</b>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={95}
                    value={patient.etco2}
                    onChange={(e) => onUpdatePatient({ etco2: Number(e.target.value) })}
                  />
                </div>
                <div className="sp-slider">
                  <div className="sp-sl-head">
                    <span>{t.respRateLabel}</span>
                    <b>{patient.respRate} /min</b>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={60}
                    value={patient.respRate}
                    onChange={(e) =>
                      onUpdatePatient({
                        respRate: Number(e.target.value),
                        co2Morphology: Number(e.target.value) === 0 ? 'apnea' : patient.co2Morphology === 'apnea' ? 'normal' : patient.co2Morphology,
                      })
                    }
                  />
                </div>
              </div>

              <div className="sp-inline-row">
                <span>{t.co2ShapeLabel}:</span>
                {(['normal', 'sharkfin', 'cpr', 'hypoventilation', 'apnea'] as Co2Morphology[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`sp-chip ${patient.co2Morphology === m ? 'is-on' : ''}`}
                    onClick={() =>
                      onUpdatePatient({
                        co2Morphology: m,
                        respRate: m === 'apnea' ? 0 : Math.max(12, patient.respRate || 14),
                      })
                    }
                  >
                    {m}
                  </button>
                ))}
              </div>

              <div className="sp-slider-two">
                <div className="sp-slider">
                  <div className="sp-sl-head">
                    <span>{t.tempLabel}</span>
                    <b>{patient.temperature.toFixed(1)} °C</b>
                  </div>
                  <input
                    type="range"
                    min={24.0}
                    max={45.5}
                    step={0.1}
                    value={patient.temperature}
                    onChange={(e) => onUpdatePatient({ temperature: Number(e.target.value) })}
                  />
                </div>
                <div className="sp-slider">
                  <div className="sp-sl-head">
                    <span>{t.captureThreshLabel}</span>
                    <b>{patient.pacingThresholdMa} mA</b>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={140}
                    step={5}
                    value={patient.pacingThresholdMa}
                    onChange={(e) => onUpdatePatient({ pacingThresholdMa: Number(e.target.value) })}
                  />
                </div>
              </div>

              <div className="sp-slider">
                <div className="sp-sl-head">
                  <span>{t.impedanceLabel}</span>
                  <b>{patient.impedance} Ω</b>
                </div>
                <input
                  type="range"
                  min={5}
                  max={320}
                  value={patient.impedance}
                  onChange={(e) => onUpdatePatient({ impedance: Number(e.target.value) })}
                />
              </div>
            </div>
          </>
        )}

        {tab === 'conn' && (
          <div className="sp-section">
            <div className="sp-sec-lbl">
              {lang === 'zh' ? '模拟单电极片脱落（触发 ECG LEADS OFF）' : 'Simulate Loose Single ECG Electrode'}
            </div>
            <div className="sp-inline-row">
              {[null, 'RA', 'LA', 'LL', 'RL', 'V1', 'V4'].map((ld) => (
                <button
                  key={ld ?? 'none'}
                  type="button"
                  className={`sp-chip ${patient.connections.looseEcgLead === ld ? 'is-on' : ''}`}
                  onClick={() => onUpdateConnections({ looseEcgLead: ld })}
                >
                  {ld === null ? (lang === 'zh' ? '全部正常' : 'ALL OK') : `${ld} OFF`}
                </button>
              ))}
            </div>

            <div className="sp-sec-lbl" style={{ marginTop: 12 }}>
              {lang === 'zh' ? '有创压力 P1 / P2 实时数值' : 'Invasive Pressure Values'}
            </div>
            <div className="sp-slider">
              <div className="sp-sl-head">
                <span>P1 ({device.ip1Label}) Sys / Dia</span>
                <b>{patient.ip1Sys}/{patient.ip1Dia} mmHg</b>
              </div>
              <input
                type="range"
                min={50}
                max={220}
                value={patient.ip1Sys}
                onChange={(e) =>
                  onUpdatePatient({
                    ip1Sys: Number(e.target.value),
                    ip1Dia: Math.max(30, Math.round(Number(e.target.value) * 0.6)),
                  })
                }
              />
            </div>
            <div className="sp-slider">
              <div className="sp-sl-head">
                <span>P2 ({device.ip2Label}) Mean</span>
                <b>{patient.ip2Mean} mmHg</b>
              </div>
              <input
                type="range"
                min={0}
                max={40}
                value={patient.ip2Mean}
                onChange={(e) => onUpdatePatient({ ip2Mean: Number(e.target.value) })}
              />
            </div>
          </div>
        )}

        {tab === 'cpr' && (
          <div className="sp-section">
            <div className="sp-sec-lbl">
              {lang === 'zh' ? '现场复苏干预与药物耦合效应' : 'Resuscitation Interventions & Drug Effects'}
            </div>
            <div className="sp-toggle-list">
              <button
                type="button"
                className={`sp-big-toggle ${patient.artifacts.cprCompressions ? 'is-on' : ''}`}
                onClick={() => {
                  const next = !patient.artifacts.cprCompressions;
                  onUpdateArtifacts({ cprCompressions: next });
                  if (next && !RHYTHM_CATALOG[patient.rhythm].perfusing) {
                    onUpdatePatient({ etco2: 18, respRate: 10, co2Morphology: 'cpr' });
                  }
                }}
              >
                {t.cprActiveBtn}: <b>{patient.artifacts.cprCompressions ? 'ACTIVE' : 'OFF'}</b>
              </button>

              <button
                type="button"
                className={`sp-big-toggle ${patient.epinephrineActive ? 'is-on' : ''}`}
                onClick={() => onUpdatePatient({ epinephrineActive: !patient.epinephrineActive })}
              >
                {lang === 'zh' ? '静脉推注肾上腺素 1mg（提升除颤转复率 +15%）' : 'IV Epinephrine 1mg (+15% Defib Bonus)'}:{' '}
                <b>{patient.epinephrineActive ? 'ACTIVE' : 'OFF'}</b>
              </button>

              <button
                type="button"
                className={`sp-big-toggle ${patient.amiodaroneActive ? 'is-on' : ''}`}
                onClick={() => onUpdatePatient({ amiodaroneActive: !patient.amiodaroneActive })}
              >
                {lang === 'zh' ? '静脉推注胺碘酮 300mg（提升难治 VF 转复率 +14%）' : 'IV Amiodarone 300mg (+14% Defib Bonus)'}:{' '}
                <b>{patient.amiodaroneActive ? 'ACTIVE' : 'OFF'}</b>
              </button>
            </div>
          </div>
        )}

        {tab === 'faults' && (
          <div className="sp-section">
            <div className="sp-sec-lbl">
              {lang === 'zh' ? '波形干扰与硬件故障注入（用于排障训练）' : 'Artifacts & Hardware Fault Injection'}
            </div>
            <div className="sp-toggle-list">
              <button
                type="button"
                className={`sp-big-toggle ${patient.artifacts.patientMotion ? 'is-warn' : ''}`}
                onClick={() => onUpdateArtifacts({ patientMotion: !patient.artifacts.patientMotion })}
              >
                {t.motionArtifactBtn}: <b>{patient.artifacts.patientMotion ? 'ON' : 'OFF'}</b>
              </button>

              <button
                type="button"
                className={`sp-big-toggle ${patient.artifacts.acInterference ? 'is-warn' : ''}`}
                onClick={() => onUpdateArtifacts({ acInterference: !patient.artifacts.acInterference })}
              >
                {t.acArtifactBtn}: <b>{patient.artifacts.acInterference ? 'ON' : 'OFF'}</b>
              </button>

              <button
                type="button"
                className={`sp-big-toggle ${patient.artifacts.muscleTremor ? 'is-warn' : ''}`}
                onClick={() => onUpdateArtifacts({ muscleTremor: !patient.artifacts.muscleTremor })}
              >
                {t.muscleArtifactBtn}: <b>{patient.artifacts.muscleTremor ? 'ON' : 'OFF'}</b>
              </button>

              <button
                type="button"
                className={`sp-big-toggle ${device.printerPaperOut ? 'is-warn' : ''}`}
                onClick={() => onInjectDeviceFault({ printerPaperOut: !device.printerPaperOut })}
              >
                {lang === 'zh' ? '打印机缺纸故障 (OUT OF PAPER)' : 'Printer Out of Paper Fault'}:{' '}
                <b>{device.printerPaperOut ? 'FAULT' : 'OK'}</b>
              </button>

              <button
                type="button"
                className={`sp-big-toggle ${device.serviceFaultCode ? 'is-warn' : ''}`}
                onClick={() =>
                  onInjectDeviceFault({ serviceFaultCode: device.serviceFaultCode ? null : 'ERR-3041 PWR' })
                }
              >
                {lang === 'zh' ? '触发维护扳手故障灯 (Service LED)' : 'Trigger Service Wrench Fault LED'}:{' '}
                <b>{device.serviceFaultCode ?? 'OK'}</b>
              </button>

              <button
                type="button"
                className="sp-big-toggle"
                onClick={() => onInjectDeviceFault({ battery1: 12, battery2: 9 })}
              >
                {lang === 'zh' ? '模拟双电池低电量报警 (12% / 9%)' : 'Simulate Low Battery Alert (12% / 9%)'}
              </button>

              <button
                type="button"
                className="sp-big-toggle"
                onClick={() => onInjectDeviceFault({ apneaSeconds: 30 })}
              >
                {lang === 'zh' ? '立即触发 30 秒窒息报警 (ALARM APNEA)' : 'Trigger Instant 30s ALARM APNEA'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
