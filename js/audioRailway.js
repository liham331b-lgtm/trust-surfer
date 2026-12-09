export class RailwayAudio {
  constructor(getSoundEnabled) {
    this.getSoundEnabled = getSoundEnabled;
    this.ctx = null;
    this.masterGain = null;
    this.railNoiseGain = null;
    this.ambienceGain = null;
    this.ambienceFilter = null;
    this.zone = 'station';
    this.stepTimer = 0;
    this.initialized = false;
  }

  ensureContext() {
    if (!this.getSoundEnabled()) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.36;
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
    const noiseBuf = this._createNoiseBuffer(2);

    // Rail clatter bed
    const railSrc = this.ctx.createBufferSource();
    railSrc.buffer = noiseBuf;
    railSrc.loop = true;

    const railFilter = this.ctx.createBiquadFilter();
    railFilter.type = 'bandpass';
    railFilter.frequency.value = 440;
    railFilter.Q.value = 1.5;

    this.railNoiseGain = this.ctx.createGain();
    this.railNoiseGain.gain.value = 0.0001;

    railSrc.connect(railFilter);
    railFilter.connect(this.railNoiseGain);
    this.railNoiseGain.connect(this.masterGain);
    railSrc.start();

    // Zone ambience bed (tunnel reverb-like resonance vs station vs open track)
    const ambSrc = this.ctx.createBufferSource();
    ambSrc.buffer = noiseBuf;
    ambSrc.loop = true;

    this.ambienceFilter = this.ctx.createBiquadFilter();
    this.ambienceFilter.type = 'bandpass';
    this.ambienceFilter.frequency.value = 280;
    this.ambienceFilter.Q.value = 0.8;

    this.ambienceGain = this.ctx.createGain();
    this.ambienceGain.gain.value = 0.025;

    ambSrc.connect(this.ambienceFilter);
    this.ambienceFilter.connect(this.ambienceGain);
    this.ambienceGain.connect(this.masterGain);
    ambSrc.start();
  }

  setZone(zoneName) {
    this.zone = zoneName;
    if (!this.initialized || !this.ctx || !this.ambienceGain || !this.ambienceFilter) return;
    const now = this.ctx.currentTime;
    if (zoneName === 'tunnel') {
      this.ambienceFilter.frequency.setTargetAtTime(620, now, 0.25);
      this.ambienceFilter.Q.setTargetAtTime(4.2, now, 0.25);
      this.ambienceGain.gain.setTargetAtTime(0.068, now, 0.25);
    } else if (zoneName === 'station') {
      this.ambienceFilter.frequency.setTargetAtTime(340, now, 0.25);
      this.ambienceFilter.Q.setTargetAtTime(1.4, now, 0.25);
      this.ambienceGain.gain.setTargetAtTime(0.042, now, 0.25);
    } else {
      this.ambienceFilter.frequency.setTargetAtTime(220, now, 0.25);
      this.ambienceFilter.Q.setTargetAtTime(0.7, now, 0.25);
      this.ambienceGain.gain.setTargetAtTime(0.022, now, 0.25);
    }
  }

  playFootstep(onTrain = false) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = onTrain ? 'triangle' : 'sine';
    const startFreq = onTrain ? 185 : 135;
    osc.frequency.setValueAtTime(startFreq + (Math.random() - 0.5) * 20, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.055);

    gain.gain.setValueAtTime(onTrain ? 0.065 : 0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  updateContinuous(dt, isPlaying, speedRatio, grounded, onTrain) {
    if (!this.initialized || !this.ctx || !this.railNoiseGain) return;
    const now = this.ctx.currentTime;
    if (!isPlaying || !this.getSoundEnabled()) {
      this.railNoiseGain.gain.setTargetAtTime(0.0001, now, 0.08);
      this.stepTimer = 0;
      return;
    }
    const level = Math.min(0.14, 0.03 + speedRatio * 0.05);
    this.railNoiseGain.gain.setTargetAtTime(level, now, 0.08);

    if (grounded) {
      this.stepTimer -= dt * Math.max(0.8, 0.75 + speedRatio * 0.55);
      if (this.stepTimer <= 0) {
        this.stepTimer = 0.24;
        this.playFootstep(onTrain);
      }
    }
  }

  // "CHOUUU CHOUUU" train horn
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
      gain.gain.linearRampToValueAtTime(0.15, now + startOffset + 0.04);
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

    blast(0, 0.26, 195);
    blast(0.3, 0.38, 178);
  }

  playTrainPass(intensity = 0.8) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = 0.5;
    const src = ctx.createBufferSource();
    src.buffer = this._createNoiseBuffer(1);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(240, now);
    filter.frequency.exponentialRampToValueAtTime(720, now + dur * 0.45);
    filter.frequency.exponentialRampToValueAtTime(190, now + dur);
    filter.Q.value = 1.4;

    const gain = ctx.createGain();
    const peak = Math.min(0.2, 0.07 + intensity * 0.11);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(peak, now + dur * 0.4);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    src.start(now);
    src.stop(now + dur + 0.02);
  }

  playBrake() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1120, now);
    osc.frequency.exponentialRampToValueAtTime(410, now + 0.2);

    gain.gain.setValueAtTime(0.065, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  // Fast "WHOOSH" on takeoff
  playJump() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = 0.14;
    const src = ctx.createBufferSource();
    src.buffer = this._createNoiseBuffer(0.4);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(320, now);
    filter.frequency.exponentialRampToValueAtTime(1450, now + dur);
    filter.Q.value = 1.2;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + dur + 0.02);
  }

  // Soft "BOUM" landing thud
  playLand(onTrain = false) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = onTrain ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(onTrain ? 175 : 130, now);
    osc.frequency.exponentialRampToValueAtTime(44, now + 0.12);

    gain.gain.setValueAtTime(onTrain ? 0.14 : 0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  // "SWOOOCH" friction slide
  playSlide() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = 0.2;
    const src = ctx.createBufferSource();
    src.buffer = this._createNoiseBuffer(0.5);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(520, now + dur);
    filter.Q.value = 1.6;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + dur + 0.02);
  }

  // Snappy lane-switch tick
  playLaneSwitch() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(440, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.045);

    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  // Bright metallic "TING!"
  playCoinPickup() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    overtone.type = 'triangle';
    osc.frequency.setValueAtTime(1318.5, now);
    overtone.frequency.setValueAtTime(2637, now);

    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(gain);
    overtone.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    overtone.start(now);
    osc.stop(now + 0.19);
    overtone.stop(now + 0.19);
  }

  playCrash() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(40, now + 0.32);

    gain.gain.setValueAtTime(0.17, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.35);
  }
}