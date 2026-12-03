// Synthesised sound for Coastline GP: every sound is made with WebAudio,
// no audio files. Engine hum follows speed, tyres hiss on a skid, and the
// countdown, lap and finish cues are short oscillator phrases.

export function makeAudio() {
  const audio = {
    ctx: null, muted: false, engine: null, engineGain: null, skidGain: null,
    ensure() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.engine = this.ctx.createOscillator();
        this.engine.type = 'sawtooth';
        this.engine.frequency.value = 60;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass'; filter.frequency.value = 900;
        this.engineGain = this.ctx.createGain();
        this.engineGain.gain.value = 0;
        this.engine.connect(filter).connect(this.engineGain).connect(this.ctx.destination);
        this.engine.start();
        // Looping noise buffer for tyre skid.
        const len = this.ctx.sampleRate * 1;
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        const noise = this.ctx.createBufferSource();
        noise.buffer = buf; noise.loop = true;
        const band = this.ctx.createBiquadFilter();
        band.type = 'bandpass'; band.frequency.value = 1100; band.Q.value = 0.8;
        this.skidGain = this.ctx.createGain();
        this.skidGain.gain.value = 0;
        noise.connect(band).connect(this.skidGain).connect(this.ctx.destination);
        noise.start();
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
    },
    setEngine(speedRatio, onTrack) {
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      this.engine.frequency.setTargetAtTime(55 + speedRatio * 210, t, 0.08);
      this.engineGain.gain.setTargetAtTime(onTrack ? 0.03 + speedRatio * 0.05 : 0, t, 0.1);
    },
    setSkid(amount) {
      if (!this.ctx || this.muted) return;
      this.skidGain.gain.setTargetAtTime(amount * 0.12, this.ctx.currentTime, 0.05);
    },
    beep(freq, dur, when = 0, type = 'sine', vol = 0.18) {
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime + when;
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type; o.frequency.value = freq;
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g).connect(this.ctx.destination);
      o.start(t); o.stop(t + dur + 0.02);
    },
    countdown(final) {
      this.beep(final ? 880 : 440, final ? 0.5 : 0.18, 0, 'square', 0.15);
    },
    // NITRO whoosh: a rising sweep as the boost kicks in.
    boost() {
      this.beep(220, 0.12, 0, 'sawtooth', 0.12);
      this.beep(440, 0.16, 0.08, 'sawtooth', 0.12);
      this.beep(660, 0.22, 0.16, 'sawtooth', 0.1);
    },
    lapJingle() { this.beep(660, 0.12); this.beep(880, 0.2, 0.12); },
    finishFanfare() {
      [523, 659, 784, 1047].forEach((f, i) => this.beep(f, 0.28, i * 0.14, 'triangle', 0.2));
    },
    toggleMute() {
      this.muted = !this.muted;
      if (this.ctx) {
        this.engineGain.gain.value = 0;
        this.skidGain.gain.value = 0;
      }
      return this.muted;
    },
  };
  return audio;
}
