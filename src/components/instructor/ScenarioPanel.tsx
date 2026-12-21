import React, { useState } from 'react';
import { DeviceState, PatientState, UiLanguage } from '../../types/lifepak';
import { CLINICAL_SCENARIOS, ClinicalScenario, ScenarioFlags } from '../../engine/scenarios';
import { TRANSLATIONS } from '../../i18n/translations';

interface ScenarioPanelProps {
  device: DeviceState;
  patient: PatientState;
  lang: UiLanguage;
  activeScenarioId: string;
  flags: ScenarioFlags;
  safetyAlerts: string[];
  onLoadScenario: (sc: ClinicalScenario) => void;
}

export const ScenarioPanel: React.FC<ScenarioPanelProps> = ({
  device,
  patient,
  lang,
  activeScenarioId,
  flags,
  safetyAlerts,
  onLoadScenario,
}) => {
  const t = TRANSLATIONS[lang];
  const [showHint, setShowHint] = useState(false);

  const active = CLINICAL_SCENARIOS.find((s) => s.id === activeScenarioId) ?? CLINICAL_SCENARIOS[0];
  const results = active.objectives.map((o) => ({
    ...o,
    done: o.check(device, patient, flags),
  }));
  const doneCount = results.filter((r) => r.done).length;
  const rawPct = Math.round((doneCount / results.length) * 100);
  const penalty = safetyAlerts.length * 15;
  const finalScore = Math.max(0, rawPct - penalty);
  const completed = doneCount === results.length;

  return (
    <div className="sp-inner">
      <div className="sp-header">
        <h3>{t.scenariosTitle}</h3>
      </div>

      <div className="sp-body">
        {/* Scenario Picker List */}
        <div className="sp-section">
          <div className="sc-list">
            {CLINICAL_SCENARIOS.map((sc) => (
              <button
                key={sc.id}
                type="button"
                className={`sc-card-btn ${sc.id === active.id ? 'is-active' : ''}`}
                onClick={() => {
                  setShowHint(false);
                  onLoadScenario(sc);
                }}
              >
                <div className="sc-card-top">
                  <span className="sc-code">{sc.code}</span>
                  <span className={`sc-diff is-${sc.difficulty}`}>{sc.difficulty.toUpperCase()}</span>
                </div>
                <div className="sc-card-title">{lang === 'zh' ? sc.titleZh : sc.titleEn}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Active Scenario Evaluation Card */}
        <div className="sp-section sc-active-box">
          <div className="sc-active-head">
            <div>
              <span className="sc-code">{active.code}</span>
              <h4>{lang === 'zh' ? active.titleZh : active.titleEn}</h4>
            </div>
            <button type="button" className="ui-btn sm" onClick={() => onLoadScenario(active)}>
              ↺ {t.resetScenario}
            </button>
          </div>

          <p className="sc-brief">{lang === 'zh' ? active.briefZh : active.briefEn}</p>

          {/* Score Progress */}
          <div className="sc-score-row">
            <span>
              {t.score}: <b>{finalScore} / 100</b> ({doneCount}/{results.length})
            </span>
            {completed && <span className="sc-pass-badge">{t.completedBadge}</span>}
          </div>
          <div className="sc-prog-bar">
            <div style={{ width: `${rawPct}%` }} className={completed ? 'is-done' : ''} />
          </div>

          {/* Checklist */}
          <div className="sp-sec-lbl" style={{ marginTop: 10 }}>{t.objectives}</div>
          <ul className="sc-obj-list">
            {results.map((r) => (
              <li key={r.id} className={r.done ? 'is-done' : ''}>
                <span className="sc-check">{r.done ? '✓' : '○'}</span>
                <span>{lang === 'zh' ? r.labelZh : r.labelEn}</span>
              </li>
            ))}
          </ul>

          {/* Safety Violations */}
          {safetyAlerts.length > 0 && (
            <div className="sc-safety-box">
              <div className="sc-safety-title">⚠ {t.safetyAlerts} (-15/项)</div>
              {safetyAlerts.map((msg, idx) => (
                <div key={idx} className="sc-safety-item">• {msg}</div>
              ))}
            </div>
          )}

          {/* Collapsible Hint */}
          <div className="sc-hint-wrap">
            <button type="button" className="ui-btn sm" onClick={() => setShowHint((h) => !h)}>
              {showHint ? (lang === 'zh' ? '隐藏操作提示' : 'Hide Hint') : t.hint}
            </button>
            {showHint && <p className="sc-hint-text">{lang === 'zh' ? active.hintZh : active.hintEn}</p>}
          </div>
        </div>
      </div>
    </div>
  );
};
