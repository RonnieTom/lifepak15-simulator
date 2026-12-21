import React from 'react';
import { UiLanguage } from '../types/lifepak';
import { TRANSLATIONS } from '../i18n/translations';

interface DisclaimerModalProps {
  open: boolean;
  lang: UiLanguage;
  onChangeLang: (l: UiLanguage) => void;
  onAccept: () => void;
}

export const DisclaimerModal: React.FC<DisclaimerModalProps> = ({
  open,
  lang,
  onChangeLang,
  onAccept,
}) => {
  if (!open) return null;
  const t = TRANSLATIONS[lang];

  return (
    <div className="lp-modal-backdrop is-disclaimer">
      <div className="lp-disclaimer-card">
        <div className="lp-disc-top">
          <div className="lp-disc-icon">⚠</div>
          <div>
            <h2>{t.disclaimerTitle}</h2>
            <p>{t.disclaimerLead}</p>
          </div>
          <div className="lp-disc-lang">
            <button type="button" className={lang === 'zh' ? 'is-on' : ''} onClick={() => onChangeLang('zh')}>
              中文
            </button>
            <button type="button" className={lang === 'en' ? 'is-on' : ''} onClick={() => onChangeLang('en')}>
              English
            </button>
          </div>
        </div>

        <div className="lp-disc-body">
          <section className="lp-disc-sec is-warn">
            <h4>{t.disclaimerPoint1Title}</h4>
            <p>{t.disclaimerPoint1Body}</p>
          </section>
          <section className="lp-disc-sec">
            <h4>{t.disclaimerPoint2Title}</h4>
            <p>{t.disclaimerPoint2Body}</p>
          </section>
          <section className="lp-disc-sec">
            <h4>{t.disclaimerPoint3Title}</h4>
            <p>{t.disclaimerPoint3Body}</p>
          </section>
        </div>

        <div className="lp-disc-foot">
          <span className="lp-disc-ref">
            Ref: Stryker / Physio-Control LIFEPAK 15 Operating Instructions (V4+) · Operator&apos;s Checklist
          </span>
          <button type="button" className="ui-btn primary lg" onClick={onAccept}>
            ✓ {t.disclaimerAck}
          </button>
        </div>
      </div>
    </div>
  );
};
