import React, { useState } from 'react';
import { EcgLead, ThermalStrip, UiLanguage } from '../../types/lifepak';
import { build12LeadSvgPath } from '../../engine/ecgEngine';
import { TRANSLATIONS } from '../../i18n/translations';

interface ThermalPrinterModalProps {
  open: boolean;
  strips: ThermalStrip[];
  selectedStripId: string | null;
  patientId?: string;
  lang: UiLanguage;
  onSelectStrip: (id: string) => void;
  onPrintNewStrip: () => void;
  onTransmit12Lead: () => void;
  onClose: () => void;
}

const LEAD_ROWS: EcgLead[][] = [
  ['I', 'aVR', 'V1', 'V4'],
  ['II', 'aVL', 'V2', 'V5'],
  ['III', 'aVF', 'V3', 'V6'],
];

const ALL_12_ORDER: EcgLead[] = ['I', 'II', 'III', 'aVR', 'aVL', 'aVF', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6'];

export const ThermalPrinterModal: React.FC<ThermalPrinterModalProps> = ({
  open,
  strips,
  selectedStripId,
  patientId = 'EMS-2026-015',
  lang,
  onSelectStrip,
  onPrintNewStrip,
  onTransmit12Lead,
  onClose,
}) => {
  const t = TRANSLATIONS[lang];
  const [exportedNotice, setExportedNotice] = useState(false);

  if (!open) return null;

  const current = strips.find((s) => s.id === selectedStripId) ?? strips[0] ?? null;

  const todayTag = (() => {
    const d = new Date();
    const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    return `${String(d.getDate()).padStart(2, '0')} ${months[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}`;
  })();

  const handleExportPng = () => {
    if (!current) return;
    // Render real high-DPI LIFEPAK 15 100mm pink-grid PNG strip!
    const W = 1600;
    const H = 400;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Warm thermal paper stock
    ctx.fillStyle = '#fffafa';
    ctx.fillRect(0, 0, W, H);

    const gridTop = 58;
    const gridBot = H - 36;
    const gridH = gridBot - gridTop;

    // Pink 1mm / 5mm ECG grid inside 80mm active print band
    ctx.fillStyle = '#fff5f5';
    ctx.fillRect(0, gridTop, W, gridH);
    ctx.strokeStyle = 'rgba(220, 100, 100, 0.22)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= W; x += 6) {
      ctx.beginPath();
      ctx.moveTo(x, gridTop);
      ctx.lineTo(x, gridBot);
      ctx.stroke();
    }
    for (let y = gridTop; y <= gridBot; y += 6) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(205, 65, 65, 0.48)';
    ctx.lineWidth = 1.2;
    for (let x = 0; x <= W; x += 30) {
      ctx.beginPath();
      ctx.moveTo(x, gridTop);
      ctx.lineTo(x, gridBot);
      ctx.stroke();
    }
    for (let y = gridTop; y <= gridBot; y += 30) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // Pure-white top annotation band (LIFEPAK 15 exact header format)
    ctx.fillStyle = '#111111';
    ctx.font = 'bold 16px Consolas, monospace';
    ctx.fillText(
      `${todayTag} ${current.timestamp}    HR ${current.hr ?? '---'}    SpO2 ${current.spo2 ?? '--'}%    EtCO2 ${
        current.etco2 ?? '--'
      }    NIBP ${current.nibp}`,
      20,
      24
    );
    ctx.font = 'bold 14px Consolas, monospace';
    ctx.fillText(
      `LEAD ${current.lead}  x${current.gain}  ${current.speedMmSec}mm/s  0.5-40Hz  MONITOR  10mm/mV`,
      20,
      46
    );
    // 3-second triangular margin ticks
    for (let x = 150; x < W - 40; x += 375) {
      ctx.beginPath();
      ctx.moveTo(x - 6, gridTop - 10);
      ctx.lineTo(x + 6, gridTop - 10);
      ctx.lineTo(x, gridTop - 1);
      ctx.closePath();
      ctx.fill();
    }

    // 10mm/mV Calibration Step + Channel 1 ECG path
    ctx.strokeStyle = '#0d0d0d';
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.moveTo(14, gridTop + 98);
    ctx.lineTo(26, gridTop + 98);
    ctx.lineTo(26, gridTop + 38);
    ctx.lineTo(44, gridTop + 38);
    ctx.lineTo(44, gridTop + 98);
    ctx.lineTo(56, gridTop + 98);
    ctx.stroke();

    const p1 = new Path2D(
      build12LeadSvgPath(
        current.lead === 'Paddles' ? 'II' : current.lead,
        current.rhythmId,
        current.twelveLead?.stemiLocation ?? 'none',
        current.twelveLead?.temperature ?? 36.8,
        current.hr ?? 72,
        W - 72,
        150,
        12.0
      )
    );
    ctx.save();
    ctx.translate(56, gridTop + 14);
    ctx.stroke(p1);
    ctx.restore();

    // Channel 2 secondary reference ECG trace
    const p2 = new Path2D(
      build12LeadSvgPath(
        current.lead === 'II' ? 'III' : 'II',
        current.rhythmId,
        current.twelveLead?.stemiLocation ?? 'none',
        current.twelveLead?.temperature ?? 36.8,
        current.hr ?? 72,
        W - 72,
        110,
        12.0
      )
    );
    ctx.save();
    ctx.translate(56, gridTop + 178);
    ctx.lineWidth = 1.65;
    ctx.stroke(p2);
    ctx.restore();

    // Pure-white bottom footer band
    ctx.fillStyle = '#222222';
    ctx.font = 'bold 14px Consolas, monospace';
    ctx.fillText(
      `LIFEPAK 15   SN 42015892   SITE 001   ID: ${patientId}   PHYSIO-CONTROL   (SIMULATED TRAINING STRIP)`,
      20,
      H - 13
    );

    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `LIFEPAK15_${current.kind}_${current.timestamp.replace(/:/g, '')}.png`;
    a.click();
    setExportedNotice(true);
    setTimeout(() => setExportedNotice(false), 1800);
  };

  return (
    <div className="lp-modal-backdrop" onClick={onClose}>
      <div className="lp-printer-modal" onClick={(e) => e.stopPropagation()}>
        <div className="lp-pm-header">
          <div>
            <h3>{t.printerTitle}</h3>
            <small>100mm × 25 mm/s Thermal Strip Chart Recorder · LIFEPAK 15</small>
          </div>
          <div className="lp-pm-actions">
            <button type="button" className="ui-btn primary" onClick={onPrintNewStrip}>
              + {t.printCurrentStrip}
            </button>
            {current && (
              <>
                <button type="button" className="ui-btn" onClick={handleExportPng}>
                  {exportedNotice ? '✓ PNG' : lang === 'zh' ? '保存纸带 PNG' : 'Save Strip PNG'}
                </button>
                <button type="button" className="ui-btn" onClick={() => window.print()}>
                  {t.browserPrint}
                </button>
              </>
            )}
            <button type="button" className="ui-btn ghost" onClick={onClose}>
              {t.close}
            </button>
          </div>
        </div>

        <div className="lp-pm-body">
          {/* Strip History Sidebar */}
          <div className="lp-pm-sidebar">
            {strips.length === 0 ? (
              <div className="lp-pm-empty">{t.noPrintsYet}</div>
            ) : (
              strips.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`lp-pm-item ${current?.id === s.id ? 'is-active' : ''}`}
                  onClick={() => onSelectStrip(s.id)}
                >
                  <span className={`lp-pm-badge is-${s.kind}`}>{s.kind.toUpperCase()}</span>
                  <b>{s.title}</b>
                  <small>{s.timestamp} · HR {s.hr ?? '--'}</small>
                </button>
              ))
            )}
          </div>

          {/* Authentic 100mm Thermal Paper Canvas */}
          <div className="lp-pm-preview">
            {!current ? (
              <div className="lp-pm-empty-main">{t.noPrintsYet}</div>
            ) : current.kind === '12lead' && current.twelveLead ? (
              /* === 12-LEAD UNIVERSITY OF GLASGOW REPORT === */
              <div className="lp-paper is-12lead">
                <div className="lp-ecgr-top">
                  <div>
                    <div><b>LIFEPAK 15 · 12-LEAD ECG REPORT</b></div>
                    <div>PATIENT: {current.twelveLead.patientName} ({current.twelveLead.patientId})</div>
                    <div>AGE: {current.twelveLead.age} yrs · SEX: {current.twelveLead.sex}</div>
                  </div>
                  <div>
                    <div><b>HR: {current.twelveLead.measurements.hr || '--'} bpm</b></div>
                    <div>PR: {current.twelveLead.measurements.prMs ? `${current.twelveLead.measurements.prMs} ms` : '---'}</div>
                    <div>QRS: {current.twelveLead.measurements.qrsMs} ms</div>
                    <div>QT/QTc: {current.twelveLead.measurements.qtMs}/{current.twelveLead.measurements.qtcMs} ms</div>
                    <div>P-QRS-T Axes: {current.twelveLead.measurements.pAxis ?? '--'} / {current.twelveLead.measurements.qrsAxis}° / {current.twelveLead.measurements.tAxis}°</div>
                  </div>
                  <div className="lp-ecgr-interp">
                    <div className="lp-ecgr-algo">University of Glasgow 12-Lead ECG Analysis Program</div>
                    <div className={`lp-ecgr-cat ${current.twelveLead.category === 'ABNORMAL ECG' ? 'is-crit' : ''}`}>
                      {current.twelveLead.category}
                    </div>
                    {current.twelveLead.criticalAlert && (
                      <div className="lp-ecgr-alert">{current.twelveLead.criticalAlert}</div>
                    )}
                    {current.twelveLead.statements.map((st, idx) => (
                      <div key={idx} className="lp-ecgr-stmt">• {st}</div>
                    ))}
                  </div>
                </div>

                <div className="lp-ecgr-middle">
                  <div className="lp-ecgr-grid">
                    {LEAD_ROWS.map((row, rIdx) => (
                      <div key={rIdx} className="lp-ecgr-row">
                        {/* 10 mm/mV Calibration Pulse */}
                        <svg viewBox="0 0 18 68" className="lp-cal-svg">
                          <path d="M 0,44 L 4,44 L 4,18 L 13,18 L 13,44 L 18,44" fill="none" stroke="#111" strokeWidth="1.2" />
                        </svg>
                        {row.map((lead) => (
                          <div key={lead} className="lp-ecgr-cell">
                            <span className="lp-ecgr-lbl">{lead}</span>
                            <svg viewBox="0 0 210 68" preserveAspectRatio="none" className="lp-ecgr-svg">
                              <path
                                d={build12LeadSvgPath(
                                  lead,
                                  current.twelveLead!.rhythmId,
                                  current.twelveLead!.stemiLocation,
                                  current.twelveLead!.temperature,
                                  current.twelveLead!.measurements.hr,
                                  210,
                                  68,
                                  2.5
                                )}
                              />
                            </svg>
                          </div>
                        ))}
                      </div>
                    ))}

                    {/* Continuous 10-Second Rhythm Strip Lead II */}
                    <div className="lp-ecgr-row is-rhythm">
                      <svg viewBox="0 0 18 68" className="lp-cal-svg">
                        <path d="M 0,44 L 4,44 L 4,18 L 13,18 L 13,44 L 18,44" fill="none" stroke="#111" strokeWidth="1.2" />
                      </svg>
                      <div className="lp-ecgr-cell">
                        <span className="lp-ecgr-lbl">II (RHYTHM STRIP — 10s)</span>
                        <svg viewBox="0 0 840 68" preserveAspectRatio="none" className="lp-ecgr-svg">
                          <path
                            d={build12LeadSvgPath(
                              'II',
                              current.twelveLead.rhythmId,
                              current.twelveLead.stemiLocation,
                              current.twelveLead.temperature,
                              current.twelveLead.measurements.hr,
                              840,
                              68,
                              10.0
                            )}
                          />
                        </svg>
                      </div>
                    </div>
                  </div>

                  {/* STJ Measurement Table */}
                  <div className="lp-ecgr-stj">
                    <div className="lp-ecgr-stjh">STJ (mm)</div>
                    {ALL_12_ORDER.map((l) => {
                      const val = current.twelveLead!.measurements.stjMm[l] ?? 0;
                      const high = Math.abs(val) >= 1.0;
                      return (
                        <div key={l} className={`lp-stj-row ${high ? 'is-high' : ''}`}>
                          <span>{l}</span>
                          <b>{val >= 0 ? `+${val.toFixed(1)}` : val.toFixed(1)}</b>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="lp-ecgr-foot">
                  <span>25 mm/s · 10 mm/mV · {current.twelveLead.bandwidthLabel} · {current.twelveLead.timestamp} · SIMULATED TRAINING REPORT</span>
                  <button type="button" className="ui-btn sm primary" onClick={onTransmit12Lead}>
                    {current.twelveLead.transmitted ? 'TRANSMITTED' : 'TRANSMIT TO PCI / LIFENET'}
                  </button>
                </div>
              </div>
            ) : current.kind === 'code_summary' ? (
              /* === CODE SUMMARY CRITICAL EVENT RECORD === */
              <div className="lp-paper is-summary">
                <div className="lp-cs-head">
                  <div>
                    <h2>CODE SUMMARY™</h2>
                    <span>Critical Event Record · LIFEPAK 15 Monitor/Defibrillator</span>
                  </div>
                  <div className="lp-cs-meta">
                    <div>Power On: <b>{current.powerOnTime ?? current.timestamp}</b></div>
                    <div>Total Shocks: <b>{current.totalShocks ?? 0}</b></div>
                    <div>Generated: <b>{current.timestamp}</b></div>
                  </div>
                </div>
                <table className="lp-cs-table">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Type</th>
                      <th>Event / Intervention</th>
                      <th>HR / SpO₂ / NIBP / CO₂</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(current.events ?? []).length === 0 ? (
                      <tr>
                        <td colSpan={4}>No clinical events logged yet.</td>
                      </tr>
                    ) : (
                      (current.events ?? []).map((ev) => (
                        <tr key={ev.id} className={`is-${ev.type}`}>
                          <td>{ev.timestamp}</td>
                          <td>{ev.type.toUpperCase()}</td>
                          <td>
                            <b>{ev.labelEn}</b>
                            {ev.details ? <div className="lp-cs-det">{ev.details}</div> : null}
                          </td>
                          <td>
                            HR:{ev.vitalsSnapshot?.hr ?? '--'} · SpO₂:{ev.vitalsSnapshot?.spo2 ?? '--'}% · BP:{ev.vitalsSnapshot?.nibp ?? '--'} · CO₂:{ev.vitalsSnapshot?.etco2 ?? '--'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
                <div className="lp-ecgr-foot">
                  <span>END OF CODE SUMMARY™ RECORD · FOR EDUCATIONAL TRAINING ONLY</span>
                </div>
              </div>
            ) : current.kind === 'user_test' && current.userTestResult ? (
              /* === DAILY USER TEST PASS / FAIL REPORT === */
              <div className="lp-paper is-usertest">
                <div className="lp-cs-head">
                  <div>
                    <h2>LIFEPAK 15 USER TEST</h2>
                    <span>Daily Operator Diagnostic Verification</span>
                  </div>
                  <div className={`lp-ut-badge ${current.userTestResult.passed ? 'pass' : 'fail'}`}>
                    {current.userTestResult.passed ? 'USER TEST: PASS' : 'USER TEST: FAIL'}
                  </div>
                </div>
                <div className="lp-ut-list">
                  {current.userTestResult.checks.map((c, idx) => (
                    <div key={idx} className="lp-ut-row">
                      <span>{c.name}</span>
                      <small>{c.detail}</small>
                      <b className={c.status === 'PASS' ? 'pass' : 'fail'}>{c.status}</b>
                    </div>
                  ))}
                </div>
                <div className="lp-ecgr-foot">
                  <span>TIMESTAMP: {current.timestamp} · INTERNAL 10J DISCHARGE VERIFIED · LIFEPAK 15 V4</span>
                </div>
              </div>
            ) : (
              /* === 100% AUTHENTIC LIFEPAK 15 CONTINUOUS 100mm THERMAL PAPER STRIP === */
              <div className="lp-strip-roll-scroll">
                <div className="lp-paper is-continuous-strip">
                  <div className="lp-strip-tear-edge is-left" />
                  <div className="lp-strip-body">
                    {/* Pure-white 12mm LIFEPAK 15 Top Annotation Margin (NO pink grid inside header!) */}
                    <div className="lp-lp15-strip-topmargin">
                      <div className="lp-strip-head-line1">
                        <span>
                          <b>{todayTag} {current.timestamp}</b>
                        </span>
                        <span>
                          HR <b>{current.hr ?? '---'}</b> &nbsp; SpO2 <b>{current.spo2 ?? '--'}%</b> &nbsp; EtCO2{' '}
                          <b>{current.etco2 ?? '--'}</b> &nbsp; NIBP <b>{current.nibp}</b>
                        </span>
                        <span>ID: {patientId}</span>
                      </div>
                      <div className="lp-strip-head-line2">
                        <span>
                          LEAD <b>{current.lead}</b> &nbsp; ×{current.gain} &nbsp; {current.speedMmSec} mm/s &nbsp; 10 mm/mV &nbsp; 0.5–40 Hz MONITOR
                        </span>
                        <span>100mm THERMAL CHART · 12.0s CONTINUOUS</span>
                      </div>
                      <div className="lp-strip-3s-ticks" aria-hidden="true">
                        <span>▼ 0s</span>
                        <span>▼ 3s</span>
                        <span>▼ 6s</span>
                        <span>▼ 9s</span>
                        <span>▼ 12s</span>
                      </div>
                    </div>

                    {/* Main 80mm Red-Coral 1mm / 5mm Millimeter ECG Grid */}
                    <div className="lp-ecgr-grid">
                      <div className="lp-ecgr-row is-strip-ch">
                        <svg viewBox="0 0 22 122" className="lp-cal-svg is-wide">
                          <path d="M 0,80 L 5,80 L 5,22 L 16,22 L 16,80 L 22,80" fill="none" stroke="#111" strokeWidth="1.4" />
                        </svg>
                        <div className="lp-ecgr-cell">
                          <span className="lp-ecgr-lbl">CH 1 · LEAD {current.lead} · ×{current.gain} · 25 mm/s</span>
                          <svg viewBox="0 0 1560 122" preserveAspectRatio="none" className="lp-ecgr-svg">
                            <path
                              d={build12LeadSvgPath(
                                current.lead === 'Paddles' ? 'II' : current.lead,
                                current.rhythmId,
                                'none',
                                36.8,
                                current.hr ?? 72,
                                1560,
                                122,
                                12.0
                              )}
                            />
                          </svg>
                        </div>
                      </div>
                      <div className="lp-ecgr-row is-strip-ch2">
                        <svg viewBox="0 0 22 88" className="lp-cal-svg is-wide">
                          <path d="M 0,56 L 5,56 L 5,18 L 16,18 L 16,56 L 22,56" fill="none" stroke="#111" strokeWidth="1.25" />
                        </svg>
                        <div className="lp-ecgr-cell">
                          <span className="lp-ecgr-lbl">
                            CH 2 · LEAD {current.lead === 'II' ? 'III' : 'II'} · CONTINUOUS REFERENCE
                          </span>
                          <svg viewBox="0 0 1560 88" preserveAspectRatio="none" className="lp-ecgr-svg">
                            <path
                              d={build12LeadSvgPath(
                                current.lead === 'II' ? 'III' : 'II',
                                current.rhythmId,
                                'none',
                                36.8,
                                current.hr ?? 72,
                                1560,
                                88,
                                12.0
                              )}
                            />
                          </svg>
                        </div>
                      </div>
                    </div>

                    {/* Pure-white 8mm Bottom LIFEPAK 15 Footer Margin */}
                    <div className="lp-lp15-strip-botmargin">
                      <span>
                        <b>LIFEPAK 15</b> &nbsp; SN 42015892 &nbsp; SITE 001 &nbsp; ID: {patientId} &nbsp; <b>PHYSIO-CONTROL</b>
                      </span>
                      <span>
                        ← {lang === 'zh' ? '横向拖动查看 12 秒完整热敏打印单' : 'Scroll horizontally to inspect full 12s continuous strip'} →
                      </span>
                    </div>
                  </div>
                  <div className="lp-strip-tear-edge is-right" />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
