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
}

  Skak.soundFX = new SoundFX();
})(window.Skak = window.Skak || {});
