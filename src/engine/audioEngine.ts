import { MetronomeProfile } from '../types/lifepak';
import { METRONOME_PROFILES } from './constants';

export type SoundId =
  | 'post'
  | 'tone_a'
  | 'tone_b'
  | 'tone_c'
  | 'tone_d'
  | 'tone_e'
  | 'charging'
  | 'metronome'
  | 'ventilate'
  | 'ventilate_word'
  | 'analyzing_now'
  | 'shock_advised'
  | 'push_to_shock'
  | 'no_shock_advised'
  | 'check_patient'
  | 'check_for_pulse'
  | 'no_pulse_start_cpr'
  | 'push_analyze'
  // Cloned & EQ-matched LIFEPAK 15 voice prompts (replaces robotic browser TTS!)
  | 'connect_electrodes'
  | 'motion_detected'
  | 'shock_delivered'
  | 'no_shock_delivered'
  | 'replace_battery'
  // Supplemental real Stryker CR2 recordings
  | 'cr2_motion_detected'
  | 'cr2_shock_delivered'
  | 'cr2_shock_not_delivered'
  | 'cr2_replace_battery'
  | 'cr2_check_pads';

const SOUND_FILES: Record<SoundId, string> = {
  post: './sounds/lifepak/post.wav',
  tone_a: './sounds/lifepak/tone_a.mp3',
  tone_b: './sounds/lifepak/tone_b.mp3',
  tone_c: './sounds/lifepak/tone_c.mp3',
  tone_d: './sounds/lifepak/tone_d.mp3',
  tone_e: './sounds/lifepak/tone_e.mp3',
  charging: './sounds/lifepak/charging.mp3',
  metronome: './sounds/lifepak/metronome.mp3',
  ventilate: './sounds/lifepak/ventilate.mp3',
  ventilate_word: './sounds/lifepak/ventilate_word.wav',
  analyzing_now: './sounds/lifepak/analzing_now.mp3',
  shock_advised: './sounds/lifepak/shock_advised.mp3',
  push_to_shock: './sounds/lifepak/push_to_shock.mp3',
  no_shock_advised: './sounds/lifepak/no_shock_advised.mp3',
  check_patient: './sounds/lifepak/check_patient.mp3',
  check_for_pulse: './sounds/lifepak/check_for_pulse.mp3',
  no_pulse_start_cpr: './sounds/lifepak/no_pulse_start_cpr.mp3',
  push_analyze: './sounds/lifepak/push_analyze.mp3',
  connect_electrodes: './sounds/lifepak/connect_electrodes.mp3',
  motion_detected: './sounds/lifepak/motion_detected.mp3',
  shock_delivered: './sounds/lifepak/shock_delivered.mp3',
  no_shock_delivered: './sounds/lifepak/no_shock_delivered.mp3',
  replace_battery: './sounds/lifepak/replace_battery.mp3',
  cr2_motion_detected: './sounds/extra/motion_detected_stop_motion.wav',
  cr2_shock_delivered: './sounds/extra/shock_delivered.wav',
  cr2_shock_not_delivered: './sounds/extra/shock_not_delivered.wav',
  cr2_replace_battery: './sounds/extra/replace_battery.wav',
  cr2_check_pads: './sounds/extra/check_pads_for_good_contact_to_bare_skin.wav',
};

interface LoopPoints {
  trimStart: number;
  trimEnd: number;
  loopStart: number;
  loopEnd: number;
  cycleLocked: boolean;
}

class LifepakAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private buffers = new Map<SoundId, AudioBuffer>();
  private loopCache = new Map<SoundId, LoopPoints>();
  private loading = new Map<SoundId, Promise<AudioBuffer | null>>();

  private masterVolume = 0.78;
  private muted = false;
  private voicePack: 'us_synth' | 'cr2_real' = 'us_synth';

  // Looping sources & exclusive voice prompt channel
  private chargeSource: AudioBufferSourceNode | null = null;
  private readySource: AudioBufferSourceNode | null = null;
  private voiceSource: AudioBufferSourceNode | null = null;
  private voicePlaySeq = 0;
  private alarmLoopSource: AudioBufferSourceNode | null = null;
  private alarmLoopGain: GainNode | null = null;
  private alarmP3Timer: number | null = null;
  private currentAlarmPriority: 0 | 1 | 2 | 3 = 0;

  // NIBP pneumatic loop
  private nibpOsc: OscillatorNode | null = null;
  private nibpNoise: AudioBufferSourceNode | null = null;
  private nibpGain: GainNode | null = null;
  private printerSource: AudioBufferSourceNode | null = null;

  // Metronome scheduler
  private metroTimer: number | null = null;
  private metroVentTimers: number[] = [];
  private metroVentSource: AudioBufferSourceNode | null = null;
  private metroRunId = 0;
  private metroCount = 0;
  private metroNextTickAt = 0;
  private metroProfile: MetronomeProfile = 'adult_noairway';
  private metroBpm: 100 | 104 | 110 = 104;

  // Activity listener for speaker grille visual pulse
  private onActivity: ((label: string) => void) | null = null;

  public setActivityListener(cb: ((label: string) => void) | null) {
    this.onActivity = cb;
  }

  private emitActivity(label: string) {
    if (this.onActivity && !this.muted) {
      this.onActivity(label);
    }
  }

  public unlock(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;
      this.masterGain.connect(this.ctx.destination);
      this.preloadCore();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setMasterVolume(vol: number) {
    this.masterVolume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.masterVolume, this.ctx.currentTime, 0.02);
    }
  }

  public getMasterVolume(): number {
    return this.masterVolume;
  }

  public setMuted(m: boolean) {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : this.masterVolume, this.ctx.currentTime, 0.02);
    }
    if (m) {
      this.stopVoicePrompt();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setVoicePack(pack: 'us_synth' | 'cr2_real') {
    this.voicePack = pack;
  }

  private preloadCore() {
    const core: SoundId[] = [
      'post', 'tone_a', 'tone_b', 'tone_c', 'tone_d', 'tone_e', 'charging',
      'metronome', 'ventilate', 'ventilate_word',
      'analyzing_now', 'shock_advised', 'push_to_shock', 'no_shock_advised',
      'check_patient', 'check_for_pulse', 'no_pulse_start_cpr', 'push_analyze',
      'connect_electrodes', 'motion_detected', 'shock_delivered', 'no_shock_delivered', 'replace_battery',
    ];
    core.forEach((id) => void this.loadBuffer(id));
  }

  private async loadBuffer(id: SoundId): Promise<AudioBuffer | null> {
    if (this.buffers.has(id)) return this.buffers.get(id)!;
    if (this.loading.has(id)) return this.loading.get(id)!;
    const ctx = this.unlock();
    if (!ctx) return null;

    const p = fetch(SOUND_FILES[id])
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .then((ab) => (ab ? ctx.decodeAudioData(ab) : null))
      .then((buf) => {
        if (buf) this.buffers.set(id, buf);
        return buf;
      })
      .catch(() => null);
    this.loading.set(id, p);
    return p;
  }

  /**
   * Sample-accurate DSP analyzer for MP3/WAV buffers:
   *  1. Trims MP3 encoder leading & trailing silence padding.
   *  2. Finds phase-locked & envelope-locked (loopStart, loopEnd) via two-stage
   *     cross-correlation so warbles (tone_a.mp3) and steady alarms (tone_b.mp3)
   *     loop infinitely with ZERO pause, ZERO rhythm stutter, and ZERO click.
   */
  private getLoopPoints(id: SoundId, buf: AudioBuffer, findCycleLoop: boolean): LoopPoints {
    const cached = this.loopCache.get(id);
    if (cached && (!findCycleLoop || cached.cycleLocked)) {
      return cached;
    }

    const sr = buf.sampleRate;
    const ch = buf.getChannelData(0);
    const n = ch.length;

    let peak = 0;
    for (let i = 0; i < n; i += 4) {
      const a = Math.abs(ch[i]);
      if (a > peak) peak = a;
    }
    const thresh = Math.max(0.003, peak * 0.04);

    let first = 0;
    while (first < n - 1 && Math.abs(ch[first]) < thresh) first++;
    // Snap backward to clean zero-crossing
    while (first > 1 && !(ch[first - 1] <= 0 && ch[first] > 0) && Math.abs(ch[first]) > thresh * 0.2) {
      first--;
    }

    let last = n - 1;
    while (last > first && Math.abs(ch[last]) < thresh) last--;

    let loopStartIdx = first;
    let loopEndIdx = last;

    if (findCycleLoop && last - first > sr * 0.9) {
      // Pick clean upward zero-crossing safely past leading MP3 padding & fade-in
      let startIdx = Math.min(first + Math.floor(sr * 0.35), first + Math.floor((last - first) * 0.2));
      while (startIdx < last - Math.floor(sr * 0.6) && !(ch[startIdx - 1] <= 0 && ch[startIdx] > 0)) {
        startIdx++;
      }

      // Stage 1 (Coarse): match full ~0.30s warble envelope + carrier phase before trailing padding
      const winCoarse = Math.min(Math.floor(sr * 0.3), Math.floor((last - startIdx) * 0.25));
      const searchMax = last - Math.floor(sr * 0.22) - winCoarse;
      const searchMin = Math.max(startIdx + Math.floor(sr * 0.6), searchMax - Math.floor(sr * 1.15));

      let bestCoarse = searchMax;
      let bestCoarseScore = -Infinity;

      if (searchMax > searchMin + 64) {
        const subStep = 12;
        for (let cand = searchMin; cand <= searchMax; cand += 24) {
          let dot = 0;
          let eA = 0;
          let eB = 0;
          for (let k = 0; k < winCoarse; k += subStep) {
            const a = ch[startIdx + k];
            const b = ch[cand + k];
            dot += a * b;
            eA += a * a;
            eB += b * b;
          }
          const score = dot / (Math.sqrt(eA * eB) + 1e-9);
          if (score > bestCoarseScore) {
            bestCoarseScore = score;
            bestCoarse = cand;
          }
        }

        // Stage 2 (Fine): sample-exact lock onto upward zero-crossing with continuous waveform & slope
        const winFine = Math.floor(sr * 0.025);
        const fineMin = Math.max(startIdx + Math.floor(sr * 0.5), bestCoarse - 550);
        const fineMax = Math.min(last - winFine - 10, bestCoarse + 550);
        let bestFine = bestCoarse;
        let bestFineScore = -Infinity;

        for (let cand = fineMin; cand <= fineMax; cand++) {
          if (!(ch[cand - 1] <= 0 && ch[cand] > 0)) continue;
          let dot = 0;
          let eA = 0;
          let eB = 0;
          for (let k = 0; k < winFine; k += 2) {
            const a = ch[startIdx + k];
            const b = ch[cand + k];
            dot += a * b;
            eA += a * a;
            eB += b * b;
          }
          const score = dot / (Math.sqrt(eA * eB) + 1e-9);
          if (score > bestFineScore) {
            bestFineScore = score;
            bestFine = cand;
          }
        }

        loopStartIdx = startIdx;
        loopEndIdx = bestFine;
      }
    }

    const pts: LoopPoints = {
      trimStart: first / sr,
      trimEnd: Math.max((first + 64) / sr, last / sr),
      loopStart: loopStartIdx / sr,
      loopEnd: Math.max((loopStartIdx + 64) / sr, loopEndIdx / sr),
      cycleLocked: findCycleLoop,
    };
    this.loopCache.set(id, pts);
    return pts;
  }

  public async playSample(id: SoundId, gain = 0.85, rate = 1.0): Promise<void> {
    const ctx = this.unlock();
    if (!ctx || !this.masterGain || this.muted) return;
    const buf = this.buffers.get(id) ?? (await this.loadBuffer(id));
    if (!buf) return;
    const pts = this.getLoopPoints(id, buf, false);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(g);
    g.connect(this.masterGain);
    src.start(0, pts.trimStart);
    this.emitActivity(id);
  }

  /** Power-On Self-Test rising chime (830 -> 1390 -> 1760 Hz) */
  public playPost() {
    void this.playSample('post', 0.9);
  }

  /** Double beep (Event logged, Shock confirm, Silence reminder) */
  public playDoubleBeep() {
    void this.playSample('tone_c', 0.72);
  }

  /** Single crisp beep */
  public playSingleBeep() {
    void this.playSample('tone_d', 0.55);
  }

  /** Priority 3 triple beep — authentic recorded LIFEPAK 15 tone_e.mp3 */
  public playPriority3Burst(alarmVol1To10 = 7) {
    const vol = Math.min(0.92, 0.28 + 0.06 * Math.max(1, Math.min(10, alarmVol1To10)));
    void this.playSample('tone_e', vol);
  }

  /**
   * Continuous SpO2 Pitch-Modulated Pulse Tone OR QRS Beep
   * Real LIFEPAK 15 / Masimo SET behavior:
   *  - When SpO2 is connected & perfusing, pitch glides dynamically with SpO2 % (50% ~ 260 Hz -> 100% ~ 840 Hz)
   *  - When only ECG is connected, plays fixed crisp QRS tone (~980 Hz / tone_d)
   */
  public playQrsOrSpo2Tone(spo2: number | null, useSpo2Pitch: boolean, volumeScale = 0.45) {
    const ctx = this.unlock();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;

    if (useSpo2Pitch && spo2 !== null && spo2 > 0) {
      const clamped = Math.max(50, Math.min(100, spo2));
      // Logarithmic clinical pitch curve (50% -> 262 Hz C4, 100% -> 840 Hz ~G#5)
      const freq = 262 * Math.pow(840 / 262, (clamped - 50) / 50);
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(volumeScale * 0.55, now + 0.005);
      g.gain.setValueAtTime(volumeScale * 0.55, now + 0.055);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.085);
      this.emitActivity(`spo2_tone_${Math.round(freq)}hz`);
    } else {
      // Crisp QRS beep (~1000 Hz)
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1020, now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(volumeScale * 0.48, now + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.048);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.052);
      this.emitActivity('qrs_beep');
    }
  }

  /** Pacing pulse distinct audio marker */
  public playPacerPulseBeep() {
    const ctx = this.unlock();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1520, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.022);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.025);
    this.emitActivity('pacer_pulse');
  }

  /** Front-panel membrane button beep — authentic recorded LIFEPAK 15 tone_d.mp3 */
  public playKeyClick(enabled = true) {
    if (!enabled) return;
    void this.playSample('tone_d', 0.36);
  }

  /** Speed Dial physical rotary encoder detent tick */
  public playDialDetent(press = false, enabled = true) {
    if (!enabled) return;
    const ctx = this.unlock();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(press ? 920 : 2100, now);
    osc.frequency.exponentialRampToValueAtTime(press ? 280 : 680, now + (press ? 0.028 : 0.012));
    g.gain.setValueAtTime(press ? 0.22 : 0.14, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + (press ? 0.032 : 0.014));
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.035);
  }

  /** Capacitor charging rising whine (real LIFEPAK charging.mp3, MP3 silence trimmed, seamless handoff) */
  public async startChargingTone(durationSec: number) {
    this.stopChargingTone();
    this.stopReadyTone();
    const ctx = this.unlock();
    if (!ctx || !this.masterGain || this.muted) return;
    const buf = this.buffers.get('charging') ?? (await this.loadBuffer('charging'));
    if (!buf) return;
    const pts = this.getLoopPoints('charging', buf, false);
    const activeDur = Math.max(0.5, pts.trimEnd - pts.trimStart);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    // Scale gently so the rising capacitor pitch climbs cleanly to its peak right as charge hits 100%
    const rate = Math.max(0.65, Math.min(1.5, activeDur / Math.max(1.2, durationSec)));
    src.playbackRate.value = rate;
    src.loop = false;
    const g = ctx.createGain();
    g.gain.value = 0.72;
    src.connect(g);
    g.connect(this.masterGain);
    src.start(0, pts.trimStart, activeDur);
    this.chargeSource = src;
    this.emitActivity('charging');
  }

  public stopChargingTone() {
    if (this.chargeSource) {
      try {
        this.chargeSource.stop();
      } catch {
        // ignore
      }
      this.chargeSource = null;
    }
  }

  /** Authentic LIFEPAK 15 Charged / Ready-to-Shock rapid warble (real tone_a.mp3, ZERO-GAP seamless phase-locked loop!) */
  public async startReadyTone() {
    const ctx = this.unlock();
    if (!ctx || !this.masterGain || this.muted) return;
    const buf = this.buffers.get('tone_a') ?? (await this.loadBuffer('tone_a'));
    if (!buf) return;
    this.stopChargingTone();
    this.stopReadyTone();
    const pts = this.getLoopPoints('tone_a', buf, true);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.loopStart = pts.loopStart;
    src.loopEnd = pts.loopEnd;
    const g = ctx.createGain();
    g.gain.value = 0.68;
    src.connect(g);
    g.connect(this.masterGain);
    src.start(0, pts.trimStart);
    this.readySource = src;
    this.emitActivity('ready_to_shock_tone_a');
  }

  public stopReadyTone() {
    if (this.readySource) {
      try {
        this.readySource.stop();
      } catch {
        // ignore
      }
      this.readySource = null;
    }
  }

  /** High-voltage vacuum relay discharge thump + confirmation tone */
  public playShockDeliveredRelay() {
    this.stopChargingTone();
    this.stopReadyTone();
    const ctx = this.unlock();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;

    // Mechanical HV relay clack + low thump
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.09);
    g.gain.setValueAtTime(0.45, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.12);

    // Crisp transient click
    const clickBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.025), ctx.sampleRate);
    const ch = clickBuf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) {
      ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.005));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = clickBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1800;
    const ng = ctx.createGain();
    ng.gain.value = 0.55;
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(this.masterGain);
    noise.start(now);

    // Follow with LIFEPAK tone_c confirmation
    setTimeout(() => void this.playSample('tone_c', 0.72), 95);
    this.emitActivity('shock_relay');
  }

  /** Internal capacitor disarm / energy dump (stops warble + real LIFEPAK disarm relay & advisory) */
  public playDisarmDump() {
    this.stopChargingTone();
    this.stopReadyTone();
    const ctx = this.unlock();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    // Subtle internal dump relay click
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(70, now + 0.06);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.075);
    // Authentic LIFEPAK tone_e advisory burst
    setTimeout(() => void this.playSample('tone_e', 0.55), 40);
    this.emitActivity('disarm_dump');
  }

  /** NIBP pneumatic cuff inflation pump hum & stepwise valve clicks */
  public startNibpPump() {
    this.stopNibpPump();
    const ctx = this.unlock();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;

    // Realistic medical diaphragm NIBP air pump (fundamental + 2nd harmonic + subtle air flow)
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(118, now);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(310, now);
    lp.Q.value = 1.6;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.14, now + 0.16);

    osc.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    osc.start(now);

    // Soft internal air-pump airflow texture
    const nBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = nBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * 0.22;
    const ns = ctx.createBufferSource();
    ns.buffer = nBuf;
    ns.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 620;
    bp.Q.value = 1.2;
    ns.connect(bp);
    bp.connect(g);
    ns.start(now);

    this.nibpOsc = osc;
    this.nibpNoise = ns;
    this.nibpGain = g;
    this.emitActivity('nibp_pump');
  }

  /** Modulate pump motor pitch slightly lower under higher cuff back-pressure (15 -> 200 mmHg) */
  public updateNibpPumpPressure(cuffMmHg: number) {
    if (!this.nibpOsc || !this.ctx) return;
    const load = Math.max(0, Math.min(1, cuffMmHg / 200));
    const freq = 122 - load * 26; // motor labors gently as cuff tightens
    this.nibpOsc.frequency.setTargetAtTime(freq, this.ctx.currentTime, 0.08);
  }

  /** Stepwise oscillometric solenoid bleed valve (subtle micro-click + short soft air release) */
  public playNibpValveStep() {
    const ctx = this.unlock();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;

    // Tiny mechanical solenoid tick
    const click = ctx.createOscillator();
    const cg = ctx.createGain();
    click.type = 'triangle';
    click.frequency.setValueAtTime(520, now);
    click.frequency.exponentialRampToValueAtTime(170, now + 0.018);
    cg.gain.setValueAtTime(0.055, now);
    cg.gain.exponentialRampToValueAtTime(0.0001, now + 0.022);
    click.connect(cg);
    cg.connect(this.masterGain);
    click.start(now);
    click.stop(now + 0.025);

    // Brief soft stepwise air bleed puff (~95ms)
    const len = Math.floor(ctx.sampleRate * 0.095);
    const nBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = nBuf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const u = i / len;
      const env = Math.sin(Math.min(1, u * 5) * (Math.PI / 2)) * Math.exp(-u * 3.4);
      d[i] = (Math.random() * 2 - 1) * env;
    }
    const ns = ctx.createBufferSource();
    ns.buffer = nBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1850;
    bp.Q.value = 1.1;
    const g = ctx.createGain();
    g.gain.value = 0.075;
    ns.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    ns.start(now);
  }

  /** Final rapid cuff exhaust dump hiss when NIBP measurement finishes or cancels */
  public playNibpFinalDeflate() {
    const ctx = this.unlock();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    const dur = 0.58;
    const len = Math.floor(ctx.sampleRate * dur);
    const nBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = nBuf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const u = i / len;
      const attack = Math.min(1, u / 0.06);
      const decay = Math.exp(-u * 3.6);
      d[i] = (Math.random() * 2 - 1) * attack * decay;
    }
    const ns = ctx.createBufferSource();
    ns.buffer = nBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2400, now);
    bp.frequency.exponentialRampToValueAtTime(950, now + dur);
    bp.Q.value = 0.85;
    const g = ctx.createGain();
    g.gain.value = 0.16;
    ns.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    ns.start(now);
    this.emitActivity('nibp_deflate');
  }

  public stopNibpPump() {
    // Capture local refs BEFORE clearing fields so a newly started pump is NEVER killed by the 80ms fade timer!
    const oldOsc = this.nibpOsc;
    const oldNoise = this.nibpNoise;
    const oldGain = this.nibpGain;
    this.nibpOsc = null;
    this.nibpNoise = null;
    this.nibpGain = null;

    if (!oldOsc && !oldNoise && !oldGain) return;
    if (oldGain && this.ctx) {
      try {
        oldGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.03);
      } catch {
        // ignore
      }
    }
    setTimeout(() => {
      try {
        oldOsc?.stop();
        oldNoise?.stop();
      } catch {
        // ignore
      }
    }, 90);
  }

  /** 100mm thermal strip chart printer stepper feed motor sound */
  public playPrinterFeed(durationSec = 5.2) {
    this.stopPrinterFeed();
    const ctx = this.unlock();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    const len = Math.floor(ctx.sampleRate * durationSec);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / ctx.sampleRate;
      const motor = 0.32 * Math.sin(2 * Math.PI * 188 * t) + 0.18 * Math.sin(2 * Math.PI * 376 * t);
      const paper = (Math.random() * 2 - 1) * 0.42;
      const env = t < 0.08 ? t / 0.08 : t > durationSec - 0.12 ? (durationSec - t) / 0.12 : 1;
      data[i] = (motor * 0.35 + paper * 0.65) * env * 0.14;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1120;
    bp.Q.value = 0.85;
    src.connect(bp);
    bp.connect(this.masterGain);
    src.onended = () => {
      if (this.printerSource === src) this.printerSource = null;
    };
    src.start(now);
    this.printerSource = src;
    this.emitActivity('printer_feed');
  }

  public stopPrinterFeed() {
    if (this.printerSource) {
      try {
        this.printerSource.stop();
      } catch {
        // ignore
      }
      this.printerSource = null;
    }
  }

  /**
   * Authentic LIFEPAK 15 Alarm Engine Manager (using real OEM recordings):
   *  - Priority 1 (VF/VT / Asystole): Real LIFEPAK tone_b.mp3 looped at fixed loud floor (non-silenceable)
   *  - Priority 2 (Parameter Limit / Apnea): Real LIFEPAK tone_b.mp3 looped at adjustable alarm volume
   *  - Priority 3 (Leads Off / Low Battery / Advisory): Real LIFEPAK tone_e.mp3 triple-beep every 3.2s
   */
  public setActiveAlarmAudio(priority: 0 | 1 | 2 | 3, alarmVol1To10: number) {
    if (priority === this.currentAlarmPriority) {
      if (priority === 2 && this.alarmLoopGain && this.ctx) {
        const vol = Math.min(0.85, 0.22 + 0.055 * Math.max(1, Math.min(10, alarmVol1To10)));
        this.alarmLoopGain.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.04);
      }
      return;
    }
    this.stopAllAlarms();
    this.currentAlarmPriority = priority;
    if (priority === 0 || this.muted) return;

    const ctx = this.unlock();
    if (!ctx || !this.masterGain) return;

    if (priority === 1 || priority === 2) {
      const targetPriority = priority;
      const gainVal =
        priority === 1
          ? 0.74
          : Math.min(0.85, 0.22 + 0.055 * Math.max(1, Math.min(10, alarmVol1To10)));
      const startAlarmBuf = (buf: AudioBuffer | null) => {
        if (!buf || this.currentAlarmPriority !== targetPriority || !this.ctx || !this.masterGain) return;
        const pts = this.getLoopPoints('tone_b', buf, true);
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        src.loopStart = pts.loopStart;
        src.loopEnd = pts.loopEnd;
        const g = this.ctx.createGain();
        g.gain.value = gainVal;
        src.connect(g);
        g.connect(this.masterGain);
        src.start(0, pts.trimStart);
        this.alarmLoopSource = src;
        this.alarmLoopGain = g;
        this.emitActivity(targetPriority === 1 ? 'alarm_p1_tone_b' : 'alarm_p2_tone_b');
      };
      const cached = this.buffers.get('tone_b');
      if (cached) startAlarmBuf(cached);
      else void this.loadBuffer('tone_b').then(startAlarmBuf);
    } else if (priority === 3) {
      this.playPriority3Burst(alarmVol1To10);
      this.alarmP3Timer = window.setInterval(() => {
        if (this.currentAlarmPriority === 3) {
          this.playPriority3Burst(alarmVol1To10);
        }
      }, 3200);
    }
  }

  public stopAllAlarms() {
    this.currentAlarmPriority = 0;
    if (this.alarmLoopSource) {
      try {
        this.alarmLoopSource.stop();
      } catch {
        // ignore
      }
      this.alarmLoopSource = null;
      this.alarmLoopGain = null;
    }
    if (this.alarmP3Timer !== null) {
      clearInterval(this.alarmP3Timer);
      this.alarmP3Timer = null;
    }
  }

  /** Stop any currently playing AED voice prompt (prevents double/overlapping speech) */
  public stopVoicePrompt() {
    this.voicePlaySeq += 1;
    if (this.voiceSource) {
      try {
        this.voiceSource.stop();
      } catch {
        // ignore
      }
      this.voiceSource = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  private async playExclusiveVoiceSample(id: SoundId, gain = 0.95): Promise<void> {
    this.stopVoicePrompt();
    const seq = this.voicePlaySeq;
    const ctx = this.unlock();
    if (!ctx || !this.masterGain || this.muted) return;
    const buf = this.buffers.get(id) ?? (await this.loadBuffer(id));
    if (!buf || seq !== this.voicePlaySeq || this.muted) return;
    const pts = this.getLoopPoints(id, buf, false);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(g);
    g.connect(this.masterGain);
    src.onended = () => {
      if (this.voiceSource === src) this.voiceSource = null;
    };
    this.voiceSource = src;
    src.start(0, pts.trimStart);
    this.emitActivity(id);
  }

  /** AED Voice Prompt Playback (single exclusive channel — NEVER overlaps two voices!) */
  public playAedPrompt(
    prompt:
      | 'analyzing_now'
      | 'shock_advised'
      | 'push_to_shock'
      | 'no_shock_advised'
      | 'check_patient'
      | 'check_for_pulse'
      | 'no_pulse_start_cpr'
      | 'push_analyze'
      | 'connect_electrodes'
      | 'motion_detected'
      | 'shock_delivered'
      | 'no_shock_delivered'
      | 'replace_battery'
  ) {
    if (this.muted) return;
    // Direct authentic LIFEPAK 15 recordings
    const directMap: Partial<Record<typeof prompt, SoundId>> = {
      analyzing_now: 'analyzing_now',
      shock_advised: 'shock_advised',
      push_to_shock: 'push_to_shock',
      no_shock_advised: 'no_shock_advised',
      check_patient: 'check_patient',
      check_for_pulse: 'check_for_pulse',
      no_pulse_start_cpr: 'no_pulse_start_cpr',
      push_analyze: 'push_analyze',
    };
    const direct = directMap[prompt];
    if (direct) {
      void this.playExclusiveVoiceSample(direct, 0.95);
      return;
    }

    // Supplemental prompts: either real Stryker CR2 WAVs or our cloned & EQ-matched LIFEPAK 15 MP3s!
    const cr2Map: Partial<Record<typeof prompt, SoundId>> = {
      motion_detected: 'cr2_motion_detected',
      shock_delivered: 'cr2_shock_delivered',
      no_shock_delivered: 'cr2_shock_not_delivered',
      replace_battery: 'cr2_replace_battery',
      connect_electrodes: 'cr2_check_pads',
    };

    if (this.voicePack === 'cr2_real' && cr2Map[prompt]) {
      void this.playExclusiveVoiceSample(cr2Map[prompt]!, 0.92);
      return;
    }

    const clonedLp15Map: Partial<Record<typeof prompt, SoundId>> = {
      connect_electrodes: 'connect_electrodes',
      motion_detected: 'motion_detected',
      shock_delivered: 'shock_delivered',
      no_shock_delivered: 'no_shock_delivered',
      replace_battery: 'replace_battery',
    };
    if (clonedLp15Map[prompt]) {
      void this.playExclusiveVoiceSample(clonedLp15Map[prompt]!, 0.95);
      return;
    }

    this.stopVoicePrompt();
    const speechText: Record<string, string> = {
      connect_electrodes: 'Connect electrodes.',
      motion_detected: 'Motion detected. Stop motion.',
      shock_delivered: 'Shock delivered.',
      no_shock_delivered: 'No shock delivered.',
      replace_battery: 'Replace battery.',
    };
    this.speakUsEnglish(speechText[prompt] || prompt);
  }

  public speakUsEnglish(text: string) {
    if (this.muted || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-US';
      u.rate = 0.96;
      u.pitch = 1.05;
      u.volume = Math.min(1, this.masterVolume);
      const voices = window.speechSynthesis.getVoices();
      const preferred =
        voices.find((v) => /en-US/i.test(v.lang) && /(Zira|Aria|Jenny|Samantha|Google US English|Female)/i.test(v.name)) ||
        voices.find((v) => /en-US/i.test(v.lang)) ||
        voices.find((v) => /en/i.test(v.lang));
      if (preferred) u.voice = preferred;
      window.speechSynthesis.speak(u);
      this.emitActivity(`voice_${text}`);
    } catch {
      // ignore
    }
  }

  /**
   * Authentic LIFEPAK 15 psychoacoustic CPR ventilation tone wave ("声音波"):
   * Smooth, resonant rising-then-falling breath-envelope harmonic wave designed
   * to sit in a distinct spectral band so it NEVER masks or interrupts the dry
   * percussive compression "pop/tock" clicks.
   */
  public playVentilationToneWave() {
    const ctx = this.unlock();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    const dur = 0.72;

    // Master smooth breath-contour envelope (gentle rise -> hold -> smooth fall)
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.24, now + 0.18);
    env.gain.setValueAtTime(0.24, now + 0.36);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    // Warm low-pass shaping so it sounds silky & acoustic (never harsh alarm buzz)
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1150, now);
    lp.frequency.linearRampToValueAtTime(1650, now + 0.28);
    lp.frequency.linearRampToValueAtTime(920, now + dur);
    lp.Q.value = 1.2;

    // Primary fundamental glide (smooth breath inhale/exhale arc: 440 -> 587 -> 494 Hz)
    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(430, now);
    osc1.frequency.exponentialRampToValueAtTime(590, now + 0.28);
    osc1.frequency.exponentialRampToValueAtTime(485, now + dur);

    // Soft 2nd harmonic warmth (gentle triangle a fifth/octave above, low level)
    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(860, now);
    osc2.frequency.exponentialRampToValueAtTime(1180, now + 0.28);
    osc2.frequency.exponentialRampToValueAtTime(970, now + dur);
    const g2 = ctx.createGain();
    g2.gain.value = 0.22;

    // Subtle airy filtered breath whoosh texture layered underneath
    const nLen = Math.floor(ctx.sampleRate * dur);
    const nBuf = ctx.createBuffer(1, nLen, ctx.sampleRate);
    const ch = nBuf.getChannelData(0);
    for (let i = 0; i < nLen; i++) {
      const u = i / nLen;
      const bell = Math.sin(Math.PI * u);
      ch[i] = (Math.random() * 2 - 1) * bell * bell * 0.22;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = nBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(780, now);
    bp.frequency.linearRampToValueAtTime(1280, now + 0.28);
    bp.frequency.linearRampToValueAtTime(700, now + dur);
    bp.Q.value = 2.4;
    const ng = ctx.createGain();
    ng.gain.value = 0.32;

    osc1.connect(lp);
    osc2.connect(g2);
    g2.connect(lp);
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(lp);

    lp.connect(env);
    env.connect(this.masterGain);

    osc1.start(now);
    osc2.start(now);
    noise.start(now);
    osc1.stop(now + dur + 0.03);
    osc2.stop(now + dur + 0.03);
    noise.stop(now + dur + 0.03);

    this.emitActivity('cpr_vent_tone_wave');
  }

  private stopMetronomeVentVoice() {
    if (this.metroVentSource) {
      try {
        this.metroVentSource.stop();
      } catch {
        // ignore
      }
      this.metroVentSource = null;
    }
  }

  private async playMetronomeVentVoice(id: 'ventilate' | 'ventilate_word', runId: number, gain: number): Promise<void> {
    this.stopMetronomeVentVoice();
    const ctx = this.unlock();
    if (!ctx || !this.masterGain || this.muted || runId !== this.metroRunId) return;
    const buf = this.buffers.get(id) ?? (await this.loadBuffer(id));
    if (!buf || runId !== this.metroRunId || this.muted) return;
    const pts = this.getLoopPoints(id, buf, false);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(g);
    g.connect(this.masterGain);
    src.onended = () => {
      if (this.metroVentSource === src) this.metroVentSource = null;
    };
    this.metroVentSource = src;
    src.start(0, pts.trimStart);
    this.emitActivity(id);
  }

  /**
   * CPR Metronome Engine matching the newer reference script (index.BD_9pFBO.js):
   *  - Compression beat: metronome.mp3 (gain 0.90) at 110 BPM (~545ms) default, drift-corrected
   *  - Ventilation prompt: ventilate_word.wav ("ventilate", gain 0.56)
   *  - No-Airway (30:2 / 15:2, pauseForVent=true): after 30/15 compressions, pause 4000ms
   *    to deliver 2 spaced "ventilate" prompts (2000ms apart), then resume compressions cleanly
   *  - Airway (10:1, pauseForVent=false): NEVER pauses compressions; overlays "ventilate"
   *    cleanly on every 10th compression without cutting off the voice on the next beat
   */
  public startMetronome(profile: MetronomeProfile, bpm: 100 | 104 | 110) {
    this.stopMetronome();
    this.metroProfile = profile;
    this.metroBpm = bpm;
    this.metroCount = 0;
    const runId = ++this.metroRunId;

    const tickMs = 60000 / this.metroBpm;
    this.metroNextTickAt = performance.now();

    const step = () => {
      if (runId !== this.metroRunId) return;
      const prof = METRONOME_PROFILES[this.metroProfile];
      void this.playSample('metronome', 0.9);
      this.metroCount += 1;

      if (this.metroCount >= prof.compressions) {
        this.metroCount = 0;
        if (prof.pauseForVent) {
          // 30:2 or 15:2: after final compression beat wait 1 tick, then 4000ms ventilation pause
          const breaths = Math.max(1, prof.breaths || 2);
          const breathGapMs = Math.round(4000 / breaths);
          const runBreath = (bIdx: number) => {
            if (runId !== this.metroRunId) return;
            void this.playMetronomeVentVoice('ventilate_word', runId, 0.56);
            this.metroTimer = window.setTimeout(() => {
              if (runId !== this.metroRunId) return;
              if (bIdx + 1 < breaths) {
                runBreath(bIdx + 1);
              } else {
                this.metroNextTickAt = performance.now();
                step();
              }
            }, breathGapMs);
          };
          this.metroTimer = window.setTimeout(() => runBreath(0), Math.round(tickMs));
          return;
        } else {
          // 10:1 Airway: overlay "ventilate" cleanly WITHOUT pausing or interrupting compression ticks
          void this.playMetronomeVentVoice('ventilate_word', runId, 0.56);
        }
      }

      // Drift-corrected next beat so compression cadence stays rock-steady
      this.metroNextTickAt += tickMs;
      const waitMs = Math.max(16, Math.round(this.metroNextTickAt - performance.now()));
      this.metroTimer = window.setTimeout(step, waitMs);
    };

    step();
  }

  public stopMetronome() {
    this.metroRunId += 1;
    if (this.metroTimer !== null) {
      clearTimeout(this.metroTimer);
      this.metroTimer = null;
    }
    this.metroVentTimers.forEach((id) => clearTimeout(id));
    this.metroVentTimers = [];
    this.stopMetronomeVentVoice();
    this.metroCount = 0;
  }

  public stopAll() {
    this.stopChargingTone();
    this.stopReadyTone();
    this.stopVoicePrompt();
    this.stopAllAlarms();
    this.stopMetronome();
    this.stopNibpPump();
    this.stopPrinterFeed();
  }
}

export const audioEngine = new LifepakAudioEngine();
