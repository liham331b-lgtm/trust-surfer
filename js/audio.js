export class AudioManager {
  constructor(storage) {
    this.storage = storage;
    this.ctx = null;
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  playTone(freq, endFreq, duration, type = 'sine', volume = 0.15) {
    if (!this.storage.data.settings.sound) return;
    this.ensureContext();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);

    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(now);
    osc.stop(now + duration);
  }

  playLane() { this.playTone(320, 480, 0.08, 'triangle', 0.12); }
  playJump() { this.playTone(260, 620, 0.16, 'sine', 0.16); }
  playSlam() { this.playTone(420, 95, 0.14, 'sawtooth', 0.16); }
  playBuy()  { this.playTone(520, 980, 0.22, 'triangle', 0.18); }
  playShield() { this.playTone(700, 300, 0.25, 'square', 0.14); }
  playCrash() { this.playTone(180, 42, 0.45, 'sawtooth', 0.25); }
}