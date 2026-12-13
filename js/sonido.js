export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.silenciado = false;
    this.motorOsc = null;
    this.motorGain = null;
    this.noiseBuffer = null;
    this.ultimoCrujido = 0;
    this.ultimaCizalla = 0;
  }

  desbloquear() {
    if (this.silenciado) return;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.42;
      this.master.connect(this.ctx.destination);
      this.noiseBuffer = this._crearRuidoBuffer(1.5);
      this._iniciarMotor();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  _crearRuidoBuffer(duracion) {
    const sr = this.ctx.sampleRate;
    const length = Math.floor(sr * duracion);
    const buffer = this.ctx.createBuffer(1, length, sr);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.08 * white) / 1.08;
      data[i] = last * 2.8;
    }
    return buffer;
  }

  _iniciarMotor() {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 34;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 115;

    const gain = this.ctx.createGain();
    gain.gain.value = 0.04;

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    osc.start();

    this.motorOsc = osc;
    this.motorGain = gain;
  }

  setSilenciado(v) {
    this.silenciado = Boolean(v);
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.silenciado ? 0 : 0.42, this.ctx.currentTime, 0.05);
    }
  }

  actualizarMotor(carga = 0) {
    if (!this.ctx || !this.motorOsc || this.silenciado) return;
    const now = this.ctx.currentTime;
    const freq = 34 + Math.min(1, Math.max(0, carga)) * 28;
    const amp = 0.035 + Math.min(1, Math.max(0, carga)) * 0.045;
    this.motorOsc.frequency.setTargetAtTime(freq, now, 0.08);
    this.motorGain.gain.setTargetAtTime(amp, now, 0.08);
  }

  reproducirGolpeBola(intensidad = 1.0) {
    if (this.silenciado || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const vol = Math.min(1.0, 0.35 + intensidad * 0.45);

    // Golpe subgrave metálico + hormigón
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(26, now + 0.38);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol * 0.85, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);

    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.5);

    // Crujido de escombros
    this._reproducirRuidoBanda(180, 620, 0.55, vol * 0.65);
  }

  reproducirCizalla(intensidad = 0.8) {
    if (this.silenciado || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (now - this.ultimaCizalla < 0.14) return;
    this.ultimaCizalla = now;

    // Presión hidráulica aguda + mordisco metálico
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(210 + Math.random() * 60, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.13);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 640;
    filter.Q.value = 2.4;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.18 * Math.min(1.2, intensidad), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.16);

    this._reproducirRuidoBanda(900, 1800, 0.14, 0.18 * intensidad);
  }

  reproducirDerrumbe(cantidadBloques = 1) {
    if (this.silenciado || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (now - this.ultimoCrujido < 0.22) return;
    this.ultimoCrujido = now;

    const peso = Math.min(1.0, 0.35 + cantidadBloques * 0.08);
    this._reproducirRuidoBanda(85, 290, 0.95, peso * 0.72);
  }

  reproducirVictoria() {
    if (this.silenciado || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const notas = [261.63, 329.63, 392.0, 523.25];
    notas.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = f;
      const g = this.ctx.createGain();
      const t0 = now + idx * 0.1;
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.18, t0 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.45);
      osc.connect(g);
      g.connect(this.master);
      osc.start(t0);
      osc.stop(t0 + 0.5);
    });
  }

  _reproducirRuidoBanda(freqMin, freqMax, duracion, ganancia) {
    if (!this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freqMax, now);
    filter.frequency.exponentialRampToValueAtTime(freqMin, now + duracion);
    filter.Q.value = 0.9;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(ganancia, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + duracion);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(now, Math.random() * 0.3, duracion);
  }
}
