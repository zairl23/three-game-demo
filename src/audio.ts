// Procedural WebAudio synth for SFX + ambient drone.
// (ELEVENLABS_API_KEY missing per credential probe → procedural audio fallback.)

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicGain!: GainNode;
  private sfxGain!: GainNode;
  private ambientNodes: AudioNode[] = [];
  private started = false;
  enabled = true;

  resume() {
    if (!this.ctx) this.init();
    if (this.ctx?.state === "suspended") this.ctx.resume();
  }

  private init() {
    try {
      this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    } catch {
      this.enabled = false;
      return;
    }
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.6;
    this.master.connect(this.ctx.destination);

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.25;
    this.musicGain.connect(this.master);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.7;
    this.sfxGain.connect(this.master);
  }

  startAmbient() {
    if (!this.enabled) return;
    this.resume();
    if (!this.ctx || this.started) return;
    this.started = true;
    const ctx = this.ctx;

    // Deep drone — two detuned oscillators
    const droneFreqs = [55, 55.4, 82.5];
    droneFreqs.forEach((f, i) => {
      const osc = ctx.createOscillator();
      osc.type = i === 2 ? "triangle" : "sawtooth";
      osc.frequency.value = f;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 220;
      const g = ctx.createGain();
      g.gain.value = 0.05;
      osc.connect(lp); lp.connect(g); g.connect(this.musicGain);
      osc.start();
      this.ambientNodes.push(osc, lp, g);

      // LFO modulates gain for slow breathing
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.05 + i * 0.02;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 0.03;
      lfo.connect(lfoGain); lfoGain.connect(g.gain);
      lfo.start();
      this.ambientNodes.push(lfo, lfoGain);
    });

    // High shimmer pad
    const pad = ctx.createOscillator();
    pad.type = "sine";
    pad.frequency.value = 660;
    const padGain = ctx.createGain();
    padGain.gain.value = 0.012;
    pad.connect(padGain); padGain.connect(this.musicGain);
    pad.start();
    this.ambientNodes.push(pad, padGain);
  }

  setEnabled(v: boolean) {
    this.enabled = v;
    if (this.master) this.master.gain.value = v ? 0.6 : 0;
  }

  private blip(opts: {
    freq: number; freqEnd?: number; type?: OscillatorType;
    dur: number; gain?: number; attack?: number; decay?: number;
    filter?: number; detune?: number;
  }) {
    if (!this.enabled || !this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = opts.type ?? "square";
    osc.frequency.setValueAtTime(opts.freq, t);
    if (opts.freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.freqEnd), t + opts.dur);
    }
    if (opts.detune) osc.detune.value = opts.detune;
    const g = ctx.createGain();
    const peak = opts.gain ?? 0.3;
    const atk = opts.attack ?? 0.005;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t + opts.dur);
    let node: AudioNode = g;
    if (opts.filter) {
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = opts.filter;
      osc.connect(lp); lp.connect(g);
    } else {
      osc.connect(g);
    }
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + opts.dur + 0.02);
  }

  private noise(opts: { dur: number; gain?: number; filter?: number; type?: BiquadFilterType; freq?: number }) {
    if (!this.enabled || !this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const len = Math.floor(ctx.sampleRate * opts.dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = opts.gain ?? 0.2;
    const lp = ctx.createBiquadFilter();
    lp.type = opts.type ?? "lowpass";
    lp.frequency.value = opts.filter ?? 1200;
    src.connect(lp); lp.connect(g); g.connect(this.sfxGain);
    src.start(t);
  }

  shootPulse() { this.blip({ freq: 880, freqEnd: 440, type: "square", dur: 0.08, gain: 0.18, filter: 2400 }); }
  shootRail()  { this.blip({ freq: 220, freqEnd: 90, type: "sawtooth", dur: 0.22, gain: 0.22, filter: 1600 }); }
  shootTesla() {
    this.noise({ dur: 0.18, gain: 0.18, filter: 5200, type: "highpass" });
    this.blip({ freq: 1400, freqEnd: 600, type: "sawtooth", dur: 0.14, gain: 0.12 });
  }
  shootMissile() { this.blip({ freq: 180, freqEnd: 90, type: "triangle", dur: 0.18, gain: 0.18, filter: 800 }); }

  hit() { this.blip({ freq: 320, freqEnd: 140, type: "square", dur: 0.05, gain: 0.1, filter: 1800 }); }
  explosion() {
    this.noise({ dur: 0.45, gain: 0.32, filter: 800 });
    this.blip({ freq: 80, freqEnd: 40, type: "sine", dur: 0.4, gain: 0.25 });
  }

  place() {
    this.blip({ freq: 440, freqEnd: 660, type: "triangle", dur: 0.12, gain: 0.22, filter: 3000 });
    this.blip({ freq: 880, type: "sine", dur: 0.1, gain: 0.12 });
  }
  upgrade() {
    this.blip({ freq: 520, freqEnd: 780, type: "triangle", dur: 0.16, gain: 0.22 });
    this.blip({ freq: 1040, type: "sine", dur: 0.12, gain: 0.12 });
  }
  sell() {
    this.blip({ freq: 660, freqEnd: 330, type: "triangle", dur: 0.18, gain: 0.2 });
  }
  error() { this.blip({ freq: 180, freqEnd: 120, type: "square", dur: 0.12, gain: 0.18 }); }

  leak() {
    this.blip({ freq: 140, freqEnd: 60, type: "sawtooth", dur: 0.5, gain: 0.3, filter: 600 });
    this.noise({ dur: 0.3, gain: 0.15, filter: 400 });
  }
  waveStart() {
    this.blip({ freq: 330, freqEnd: 660, type: "sawtooth", dur: 0.3, gain: 0.22, filter: 2200 });
    this.blip({ freq: 660, freqEnd: 880, type: "triangle", dur: 0.25, gain: 0.16 });
  }
  waveClear() {
    [523, 659, 784, 1046].forEach((f, i) => {
      window.setTimeout(() => this.blip({ freq: f, type: "triangle", dur: 0.18, gain: 0.18 }), i * 90);
    });
  }
  win() {
    [523, 659, 784, 1046, 1318].forEach((f, i) => {
      window.setTimeout(() => this.blip({ freq: f, type: "triangle", dur: 0.3, gain: 0.2 }), i * 140);
    });
  }
  lose() {
    [440, 330, 220, 110].forEach((f, i) => {
      window.setTimeout(() => this.blip({ freq: f, freqEnd: f * 0.7, type: "sawtooth", dur: 0.4, gain: 0.22 }), i * 180);
    });
  }
}
