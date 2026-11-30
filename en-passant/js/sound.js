// Synthesized retro wooden chess sound effects via Web Audio API
(function (Skak) {
class SoundFX {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  _ensure() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  _tone(freq, endFreq, duration, type = 'triangle', volume = 0.14, delay = 0) {
    const ctx = this._ensure();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  move() {
    this._tone(240, 110, 0.065, 'triangle', 0.16);
    this._tone(520, 260, 0.03, 'sine', 0.06);
  }

  capture() {
    this._tone(320, 90, 0.09, 'sawtooth', 0.14);
    this._tone(180, 70, 0.11, 'triangle', 0.18, 0.02);
  }

  castle() {
    this._tone(260, 130, 0.06, 'triangle', 0.14, 0);
    this._tone(310, 150, 0.06, 'triangle', 0.14, 0.07);
  }

  check() {
    this._tone(620, 520, 0.1, 'square', 0.09, 0);
    this._tone(840, 740, 0.14, 'square', 0.09, 0.08);
  }

  promote() {
    this._tone(440, 440, 0.08, 'triangle', 0.12, 0);
    this._tone(554, 554, 0.08, 'triangle', 0.12, 0.07);
    this._tone(659, 880, 0.15, 'triangle', 0.14, 0.14);
  }

  gameOver() {
    this._tone(392, 392, 0.12, 'triangle', 0.13, 0);
    this._tone(330, 330, 0.12, 'triangle', 0.13, 0.12);
    this._tone(262, 240, 0.28, 'triangle', 0.15, 0.24);
  }

  quake() {
    for (let i = 0; i < 8; i++) {
      this._tone(75 + (i % 3) * 14, 42, 0.14, 'sawtooth', 0.12, i * 0.11);
    }
  }

  crumble() {
    for (let i = 0; i < 12; i++) {
      this._tone(130 + (i % 5) * 22, 45, 0.1, 'square', 0.08, i * 0.13);
    }
  }

  flash() {
    this._tone(220, 880, 0.45, 'sine', 0.14, 0);
    this._tone(440, 1100, 0.55, 'triangle', 0.08, 0.05);
  }

  textBlip() {
    this._tone(520, 480, 0.025, 'square', 0.04, 0);
  }

  step() {
    this._tone(190, 120, 0.045, 'triangle', 0.1, 0);
  }

  land() {
    this._tone(140, 48, 0.14, 'triangle', 0.2, 0);
    this._tone(95, 38, 0.16, 'square', 0.1, 0.01);
  }

  thunder() {
    const ctx = this._ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = 1.9;
    const sampleRate = ctx.sampleRate;
    const len = Math.floor(sampleRate * dur);
    const buf = ctx.createBuffer(1, len, sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      // Brownish/rumble noise
      const white = Math.random() * 2 - 1;
      last = (last + 0.06 * white) / 1.06;
      data[i] = last * 3.5;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(340, now);
    filter.frequency.exponentialRampToValueAtTime(65, now + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.36, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.18, now + 0.35);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.55);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + dur);

    // Sharp initial crack
    this._tone(120, 32, 0.22, 'sawtooth', 0.14, 0);
  }

  setRainLevel(level) {
    if (this.muted || level <= 0.01) {
      if (this._rainGain && this.ctx) {
        this._rainGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.15);
      }
      return;
    }
    const ctx = this._ensure();
    if (!ctx) return;

    if (!this._rainNode) {
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1400;
      filter.Q.value = 0.7;

      const gain = ctx.createGain();
      gain.gain.value = 0.0001;

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start();

      this._rainNode = src;
      this._rainGain = gain;
    }

    this._rainGain.gain.setTargetAtTime(0.045 * Math.min(1, level), ctx.currentTime, 0.25);
  }
}

  Skak.soundFX = new SoundFX();
})(window.Skak = window.Skak || {});
