import React from 'react';
import { DeviceState, PatientState, TherapyAccessory, UiLanguage } from '../../types/lifepak';
import { LEAD_COLORS } from '../../engine/constants';
import { TRANSLATIONS } from '../../i18n/translations';

interface ConnectorBayProps {
  device: DeviceState;
  patient: PatientState;
  lang: UiLanguage;
  onUpdateConnections: (patch: Partial<PatientState['connections']>) => void;
  onUpdateBattery: (patch: Partial<Pick<DeviceState, 'battery1' | 'battery2' | 'battery1Present' | 'battery2Present' | 'auxPowerConnected'>>) => void;
}

export const ConnectorBay: React.FC<ConnectorBayProps> = ({
  device,
  patient,
  lang,
  onUpdateConnections,
  onUpdateBattery,
}) => {
  const t = TRANSLATIONS[lang];
  const c = patient.connections;
  const leadLegend = LEAD_COLORS[device.setup.leadColorStandard];

  const cycleTherapy = () => {
    const order: TherapyAccessory[] = ['quik_combo', 'hard_paddles', 'internal_paddles', 'test_load', 'none'];
    const next = order[(order.indexOf(c.therapyAccessory) + 1) % order.length];
    onUpdateConnections({
      therapyAccessory: next,
      padsOnChest: next === 'quik_combo' || next === 'hard_paddles' || next === 'internal_paddles' ? true : false,
    });
  };

  const therapyLabel: Record<TherapyAccessory, { en: string; zh: string }> = {
    quik_combo: { en: 'QUIK-COMBO Pads', zh: 'QUIK-COMBO 电极片' },
    hard_paddles: { en: 'Hard Paddles', zh: '硬式除颤手柄' },
    internal_paddles: { en: 'Internal (≤50J)', zh: '心内手柄 (限≤50J)' },
    test_load: { en: '50Ω Test Load', zh: '50Ω 测试负载' },
    none: { en: 'Unplugged', zh: '未连接电缆' },
  };

  return (
    <div className="lp-side-bay">
      <div className="lp-bay-title">{t.connectorBayTitle}</div>

      <div className="lp-ports-grid">
        {/* CO2 Oridion Microstream */}
        <button
          type="button"
          className={`lp-port is-co2 ${c.co2Connected ? 'is-plugged' : ''}`}
          onClick={() => onUpdateConnections({ co2Connected: !c.co2Connected })}
          title="Oridion Microstream FilterLine CO2"
        >
          <span className="lp-port-socket" />
          <span className="lp-port-meta">
            <b>CO₂</b>
            <small>{c.co2Connected ? (lang === 'zh' ? '已插 FilterLine' : 'FilterLine IN') : lang === 'zh' ? '已拔出' : 'OFF'}</small>
          </span>
        </button>

        {/* SpO2 Masimo Rainbow */}
        <button
          type="button"
          className={`lp-port is-spo2 ${c.spo2Connected ? 'is-plugged' : ''}`}
          onClick={() => onUpdateConnections({ spo2Connected: !c.spo2Connected })}
          title="Masimo Rainbow SET SpO2 / SpCO / SpMet"
        >
          <span className="lp-port-socket" />
          <span className="lp-port-meta">
            <b>SpO₂</b>
            <small>{c.spo2Connected ? 'Rainbow SET' : lang === 'zh' ? '已拔出' : 'OFF'}</small>
          </span>
        </button>

        {/* NIBP Pneumatic */}
        <button
          type="button"
          className={`lp-port is-nibp ${c.nibpConnected ? 'is-plugged' : ''}`}
          onClick={() => onUpdateConnections({ nibpConnected: !c.nibpConnected })}
          title="NIBP Air Hose & Cuff"
        >
          <span className="lp-port-socket" />
          <span className="lp-port-meta">
            <b>NIBP</b>
            <small>{c.nibpConnected ? (lang === 'zh' ? '成人袖带' : 'Adult Cuff') : lang === 'zh' ? '已拔出' : 'OFF'}</small>
          </span>
        </button>

        {/* Invasive Pressure P1 / P2 */}
        <button
          type="button"
          className={`lp-port is-ip ${c.ip1Connected ? 'is-plugged' : ''}`}
          onClick={() => onUpdateConnections({ ip1Connected: !c.ip1Connected })}
          title="Invasive Pressure Channel P1"
        >
          <span className="lp-port-socket" />
          <span className="lp-port-meta">
            <b>P1 ({device.ip1Label})</b>
            <small>{c.ip1Connected ? (device.ip1Zeroed ? 'ZEROED' : lang === 'zh' ? '未调零' : 'UNZEROED') : lang === 'zh' ? '已拔出' : 'OFF'}</small>
          </span>
        </button>

        <button
          type="button"
          className={`lp-port is-ip ${c.ip2Connected ? 'is-plugged' : ''}`}
          onClick={() => onUpdateConnections({ ip2Connected: !c.ip2Connected })}
          title="Invasive Pressure Channel P2"
        >
          <span className="lp-port-socket" />
          <span className="lp-port-meta">
            <b>P2 ({device.ip2Label})</b>
            <small>{c.ip2Connected ? (device.ip2Zeroed ? 'ZEROED' : lang === 'zh' ? '未调零' : 'UNZEROED') : lang === 'zh' ? '已拔出' : 'OFF'}</small>
          </span>
        </button>

        {/* TEMP */}
        <button
          type="button"
          className={`lp-port is-temp ${c.tempConnected ? 'is-plugged' : ''}`}
          onClick={() => onUpdateConnections({ tempConnected: !c.tempConnected })}
          title="Core / Surface Temperature Probe"
        >
          <span className="lp-port-socket" />
          <span className="lp-port-meta">
            <b>TEMP</b>
            <small>{c.tempConnected ? (lang === 'zh' ? '已接探头' : 'Probe IN') : lang === 'zh' ? '已拔出' : 'OFF'}</small>
          </span>
        </button>

        {/* ECG Green Port */}
        <button
          type="button"
          className={`lp-port is-ecg ${c.ecgConnected ? 'is-plugged' : ''}`}
          onClick={() => onUpdateConnections({ ecgConnected: !c.ecgConnected })}
          title="ECG Main Trunk Cable"
        >
          <span className="lp-port-socket" />
          <span className="lp-port-meta">
            <b>ECG</b>
            <small>
              {!c.ecgConnected
                ? lang === 'zh'
                  ? '已拔出'
                  : 'OFF'
                : c.looseEcgLead
                ? `OFF: ${c.looseEcgLead}`
                : c.ecg12LeadAttached
                ? '12-Lead'
                : '4-Lead'}
            </small>
          </span>
        </button>

        {/* 12-Lead Precordial Extension */}
        <button
          type="button"
          className={`lp-port is-ecg12 ${c.ecgConnected && c.ecg12LeadAttached ? 'is-plugged' : ''}`}
          disabled={!c.ecgConnected}
          onClick={() => onUpdateConnections({ ecg12LeadAttached: !c.ecg12LeadAttached })}
          title="V1–V6 Precordial 12-Lead Cable"
        >
          <span className="lp-port-socket" />
          <span className="lp-port-meta">
            <b>V1–V6</b>
            <small>{c.ecg12LeadAttached ? (lang === 'zh' ? '12导联全贴' : 'Attached') : lang === 'zh' ? '仅肢体导联' : 'Limb Only'}</small>
          </span>
        </button>
      </div>

      {/* AHA / IEC Color Legend */}
      <div className="lp-lead-legend">
        <span>{device.setup.leadColorStandard.toUpperCase()}:</span>
        {leadLegend.map((l) => (
          <span key={l.code} className="lp-lead-dot-pill" title={`${l.code} (${lang === 'zh' ? l.limbZh : l.limbEn})`}>
            <i style={{ background: l.hex }} />
            {l.code}
          </span>
        ))}
      </div>

      {/* Therapy Cable & Pads quick control */}
      <div className="lp-bay-subbox">
        <div className="lp-bay-title">{t.therapyPort}</div>
        <button type="button" className="lp-therapy-btn" onClick={cycleTherapy}>
          <span className={`lp-therapy-dot ${c.therapyAccessory !== 'none' ? 'on' : ''}`} />
          <span>{lang === 'zh' ? therapyLabel[c.therapyAccessory].zh : therapyLabel[c.therapyAccessory].en}</span>
          <small>{lang === 'zh' ? '点击切换' : 'Cycle'}</small>
        </button>
        {c.therapyAccessory !== 'none' && c.therapyAccessory !== 'test_load' && (
          <button
            type="button"
            className={`lp-pads-chest-btn ${c.padsOnChest ? 'is-on' : ''}`}
            onClick={() => onUpdateConnections({ padsOnChest: !c.padsOnChest })}
          >
            {c.padsOnChest
              ? lang === 'zh'
                ? '✓ 电极片/手柄已贴合胸壁'
                : '✓ Electrodes Applied to Chest'
              : lang === 'zh'
              ? '✕ 电极未贴胸（点击贴敷）'
              : '✕ Electrodes OFF Chest (Apply)'}
          </button>
        )}
      </div>

      {/* Dual Battery Wells & External Aux Power */}
      <div className="lp-bay-subbox">
        <div className="lp-bay-title">{t.batteryBayTitle}</div>
        <div className="lp-batt-wells">
          <div className={`lp-well ${device.activeBattery === 1 ? 'is-active' : ''}`}>
            <div className="lp-well-head">
              <span>{t.battery1}</span>
              <b>{device.battery1Present ? `${Math.round(device.battery1)}%` : '--'}</b>
            </div>
            <div className="lp-well-bars">
              {[25, 50, 75, 95].map((th) => (
                <i
                  key={th}
                  className={
                    device.battery1Present && device.battery1 >= th - 15
                      ? device.battery1 <= 15
                        ? 'red'
                        : device.battery1 <= 35
                        ? 'amber'
                        : 'green'
                      : ''
                  }
                />
              ))}
            </div>
            <div className="lp-well-actions">
              <button
                type="button"
                onClick={() => onUpdateBattery({ battery1Present: !device.battery1Present })}
              >
                {device.battery1Present ? (lang === 'zh' ? '拔出' : 'Remove') : lang === 'zh' ? '装入' : 'Insert'}
              </button>
              <button type="button" onClick={() => onUpdateBattery({ battery1: 100, battery1Present: true })}>
                100%
              </button>
            </div>
          </div>

          <div className={`lp-well ${device.activeBattery === 2 ? 'is-active' : ''}`}>
            <div className="lp-well-head">
              <span>{t.battery2}</span>
              <b>{device.battery2Present ? `${Math.round(device.battery2)}%` : '--'}</b>
            </div>
            <div className="lp-well-bars">
              {[25, 50, 75, 95].map((th) => (
                <i
                  key={th}
                  className={
                    device.battery2Present && device.battery2 >= th - 15
                      ? device.battery2 <= 15
                        ? 'red'
                        : device.battery2 <= 35
                        ? 'amber'
                        : 'green'
                      : ''
                  }
                />
              ))}
            </div>
            <div className="lp-well-actions">
              <button
                type="button"
                onClick={() => onUpdateBattery({ battery2Present: !device.battery2Present })}
              >
                {device.battery2Present ? (lang === 'zh' ? '拔出' : 'Remove') : lang === 'zh' ? '装入' : 'Insert'}
              </button>
              <button type="button" onClick={() => onUpdateBattery({ battery2: 100, battery2Present: true })}>
                100%
              </button>
            </div>
          </div>
        </div>

        <button
          type="button"
          className={`lp-aux-btn ${device.auxPowerConnected ? 'is-on' : ''}`}
          onClick={() => onUpdateBattery({ auxPowerConnected: !device.auxPowerConnected })}
        >
          ⚡ {t.auxPower}: {device.auxPowerConnected ? 'CONNECTED' : 'BATTERY'}
        </button>
      </div>
    </div>
  );
};
