// Встроенный синтезатор звуков на Web Audio API (работает без интернета и внешних mp3!)
class SoundEngine {
  constructor() {
    this.enabled = true;
    this.voiceEnabled = false; // Озвучка ИИ-ведущего через SpeechSynthesis (можно включить кнопкой)
    this.ctx = null;
  }

  _ensureCtx() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  _tone(freq, duration, type = 'sine', volume = 0.18, delay = 0, slideTo = null) {
    if (!this.enabled) return;
    const ctx = this._ensureCtx();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    }

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playJoin() {
    this._tone(523.25, 0.12, 'triangle', 0.18, 0);
    this._tone(659.25, 0.12, 'triangle', 0.18, 0.09);
    this._tone(783.99, 0.22, 'triangle', 0.2, 0.18);
  }

  playQuestionOpen() {
    this._tone(392, 0.12, 'sine', 0.16, 0);
    this._tone(523.25, 0.22, 'sine', 0.18, 0.1);
  }

  playBuzz() {
    this._tone(880, 0.09, 'sawtooth', 0.22, 0);
    this._tone(1174.66, 0.22, 'triangle', 0.24, 0.07);
  }

  playCorrect() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      this._tone(n, 0.18 + (i === 3 ? 0.25 : 0), 'triangle', 0.2, i * 0.08);
    });
  }

  playWrong() {
    this._tone(240, 0.22, 'sawtooth', 0.18, 0, 175);
    this._tone(170, 0.38, 'sawtooth', 0.18, 0.2, 110);
  }

  playCat() {
    this._tone(550, 0.18, 'triangle', 0.2, 0, 880);
    this._tone(880, 0.28, 'triangle', 0.2, 0.18, 420);
  }

  playFanfare() {
    const seq = [
      [523.25, 0.14, 0],
      [659.25, 0.14, 0.14],
      [783.99, 0.14, 0.28],
      [1046.5, 0.45, 0.42],
      [783.99, 0.14, 0.65],
      [1046.5, 0.65, 0.8]
    ];
    seq.forEach(([f, d, t]) => this._tone(f, d, 'triangle', 0.22, t));
  }

  playTick() {
    this._tone(900, 0.04, 'square', 0.06, 0);
  }

  speak(text) {
    if (!this.voiceEnabled || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const clean = text.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '');
      const u = new SpeechSynthesisUtterance(clean);
      u.lang = 'ru-RU';
      u.rate = 1.08;
      u.pitch = 1.02;
      const voices = window.speechSynthesis.getVoices();
      const ru = voices.find(v => v.lang && v.lang.toLowerCase().startsWith('ru'));
      if (ru) u.voice = ru;
      window.speechSynthesis.speak(u);
    } catch {}
  }
}

window.SFX = new SoundEngine();
