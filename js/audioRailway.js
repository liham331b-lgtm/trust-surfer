export class RailwayAudio {
  constructor(getSoundEnabled) {
    this.getSoundEnabled = getSoundEnabled;
    this.ctx = null;
    this.masterGain = null;
    this.railNoiseGain = null;
    this.ambienceGain = null;
    this.zone = 'station';
    this.initialized = false;
  }

  ensureContext() {
    if (!this.getSoundEnabled()) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.35;
      this.masterGain.connect(this.ctx.destination);

      this._setupContinuousRailAndZone();
      this.initialized = true;
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  _createNoiseBuffer(seconds = 2) {
    const length = Math.max(1, Math.floor(this.ctx.sampleRate * seconds));
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  _setupContinuousRailAndZone() {
    // Continuous rail clatter bed
    const noiseBuf = this._createNoiseBuffer(2);
    const railSrc = this.ctx.createBufferSource();
    railSrc.buffer = noiseBuf;
    railSrc.loop = true;

    const railFilter = this.ctx.createBiquadFilter();
    railFilter.type = 'bandpass';
    railFilter.frequency.value = 420;
    railFilter.Q.value = 1.6;

    this.railNoiseGain = this.ctx.createGain();
    this.railNoiseGain.gain.value = 0.0001;

    railSrc.connect(railFilter);
    railFilter.connect(this.railNoiseGain);
    this.railNoiseGain.connect(this.masterGain);
    railSrc.start();

    // Subtle zone ambience bed
    const ambSrc = this.ctx.createBufferSource();
    ambSrc.buffer = noiseBuf;
    ambSrc.loop = true;

    const ambFilter = this.ctx.createBiquadFilter();
    ambFilter.type = 'lowpass';
    ambFilter.frequency.value = 260;

    this.ambienceGain = this.ctx.createGain();
    this.ambienceGain.gain.value = 0.025;

    ambSrc.connect(ambFilter);
    ambFilter.connect(this.ambienceGain);
    this.ambienceGain.connect(this.masterGain);
    ambSrc.start();
  }

  setZone(zoneName) {
    this.zone = zoneName;
    if (!this.initialized || !this.ctx || !this.ambienceGain) return;
    const now = this.ctx.currentTime;
    const target = zoneName === 'tunnel' ? 0.065 : zoneName === 'station' ? 0.04 : 0.022;
    this.ambienceGain.gain.setTargetAtTime(target, now, 0.25);
  }

  updateContinuous(isPlaying, speedRatio) {
    if (!this.initialized || !this.ctx || !this.railNoiseGain) return;
    const now = this.ctx.currentTime;
    if (!isPlaying || !this.getSoundEnabled()) {
      this.railNoiseGain.gain.setTargetAtTime(0.0001, now, 0.08);
      return;
    }
    const level = Math.min(0.14, 0.03 + speedRatio * 0.05);
    this.railNoiseGain.gain.setTargetAtTime(level, now, 0.08);
  }

  // "CHOUUU CHOUUU" train horn / whistle
  playChouChou() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const blast = (startOffset, dur, baseFreq) => {
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc1.type = 'sawtooth';
      osc2.type = 'triangle';
      osc1.frequency.setValueAtTime(baseFreq, now + startOffset);
      osc2.frequency.setValueAtTime(baseFreq * 1.5, now + startOffset);
      osc1.frequency.exponentialRampToValueAtTime(baseFreq * 0.88, now + startOffset + dur);
      osc2.frequency.exponentialRampToValueAtTime(baseFreq * 1.32, now + startOffset + dur);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(980, now + startOffset);

      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.linearRampToValueAtTime(0.16, now + startOffset + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + dur);

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);

      osc1.start(now + startOffset);
      osc2.start(now + startOffset);
      osc1.stop(now + startOffset + dur + 0.02);
      osc2.stop(now + startOffset + dur + 0.02);
    };

    blast(0, 0.28, 195);
    blast(0.32, 0.42, 178);
  }

  // Train whoosh passing nearby
  playTrainPass(intensity = 0.8) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = 0.55;
    const src = ctx.createBufferSource();
    src.buffer = this._createNoiseBuffer(1);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(240, now);
    filter.frequency.exponentialRampToValueAtTime(720, now + dur * 0.45);
    filter.frequency.exponentialRampToValueAtTime(190, now + dur);
    filter.Q.value = 1.4;

    const gain = ctx.createGain();
    const peak = Math.min(0.22, 0.08 + intensity * 0.12);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(peak, now + dur * 0.4);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    src.start(now);
    src.stop(now + dur + 0.02);
  }

  // Steel wheel braking screech / hiss
  playBrake() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1150, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.22);

    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  playJump() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(590, now + 0.14);

    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  playLand(onTrain = false) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = onTrain ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(onTrain ? 190 : 145, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.12);

    gain.gain.setValueAtTime(onTrain ? 0.15 : 0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  playSlide() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = 0.22;
    const src = ctx.createBufferSource();
    src.buffer = this._createNoiseBuffer(0.5);

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(900, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + dur + 0.02);
  }

  playCoinPickup() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.setValueAtTime(1320, now + 0.055);

    gain.gain.setValueAtTime(0.13, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  playCrash() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.34);

    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.36);
  }
}