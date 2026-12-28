/**
 * Zero-asset procedural monsoon soundscape engine using the Web Audio API.
 * Synthesizes seamless rain, modulated night wind, distant soft thunder/hum,
 * and a delicate singing-bowl chime with smooth gain fades (no MP3 downloads).
 */

export interface MonsoonMix {
  rain: number;    // 0..1
  wind: number;    // 0..1
  thunder: number; // 0..1
}

class MonsoonAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private freqBuf: Uint8Array<ArrayBuffer> | null = null;
  private waveBuf: Uint8Array<ArrayBuffer> | null = null;
  private rainGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private thunderGain: GainNode | null = null;
  private running = false;
  private sources: AudioNode[] = [];
  private oscillators: OscillatorNode[] = [];

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtor();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext, brown: boolean): AudioBuffer {
    const length = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      if (brown) {
        data[i] = (lastOut + 0.02 * white) / 1.02;
        lastOut = data[i];
        data[i] *= 3.2;
      } else {
        data[i] = white * 0.55;
      }
    }
    return buffer;
  }

  start(mix: MonsoonMix): boolean {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    if (this.running) {
      this.setMix(mix);
      return true;
    }

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, ctx.currentTime);
    master.gain.setTargetAtTime(0.85, ctx.currentTime, 0.25);

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 128;
    analyser.smoothingTimeConstant = 0.82;
    master.connect(analyser);
    analyser.connect(ctx.destination);

    this.masterGain = master;
    this.analyser = analyser;
    this.freqBuf = new Uint8Array(analyser.frequencyBinCount);
    this.waveBuf = new Uint8Array(analyser.fftSize);

    // 1. Soft Rain — white noise shaped by HP (460Hz) + LP (5600Hz) + breathing BP
    const rainSource = ctx.createBufferSource();
    rainSource.buffer = this.createNoiseBuffer(ctx, false);
    rainSource.loop = true;

    const rainHp = ctx.createBiquadFilter();
    rainHp.type = 'highpass';
    rainHp.frequency.value = 460;

    const rainLp = ctx.createBiquadFilter();
    rainLp.type = 'lowpass';
    rainLp.frequency.value = 5400;

    const rainGain = ctx.createGain();
    rainGain.gain.setValueAtTime(Math.max(0.0001, mix.rain * 0.26), ctx.currentTime);

    rainSource.connect(rainHp);
    rainHp.connect(rainLp);
    rainLp.connect(rainGain);
    rainGain.connect(master);
    rainSource.start();

    // 2. Night Wind — brown noise swept by slow LFO low-pass filter
    const windSource = ctx.createBufferSource();
    windSource.buffer = this.createNoiseBuffer(ctx, true);
    windSource.loop = true;

    const windLp = ctx.createBiquadFilter();
    windLp.type = 'lowpass';
    windLp.frequency.value = 340;
    windLp.Q.value = 1.6;

    const windLfo = ctx.createOscillator();
    windLfo.type = 'sine';
    windLfo.frequency.value = 0.08;
    const windLfoDepth = ctx.createGain();
    windLfoDepth.gain.value = 190;
    windLfo.connect(windLfoDepth);
    windLfoDepth.connect(windLp.frequency);
    windLfo.start();

    const windGain = ctx.createGain();
    windGain.gain.setValueAtTime(Math.max(0.0001, mix.wind * 0.38), ctx.currentTime);

    windSource.connect(windLp);
    windLp.connect(windGain);
    windGain.connect(master);
    windSource.start();

    // 3. Distant Warm Thunder / Deep Monsoon Hum — low-passed brown noise + gentle swell
    const thunderSource = ctx.createBufferSource();
    thunderSource.buffer = this.createNoiseBuffer(ctx, true);
    thunderSource.loop = true;

    const thunderLp = ctx.createBiquadFilter();
    thunderLp.type = 'lowpass';
    thunderLp.frequency.value = 115;

    const thunderLfo = ctx.createOscillator();
    thunderLfo.type = 'sine';
    thunderLfo.frequency.value = 0.055;
    const thunderLfoDepth = ctx.createGain();
    thunderLfoDepth.gain.value = 48;
    thunderLfo.connect(thunderLfoDepth);
    thunderLfoDepth.connect(thunderLp.frequency);
    thunderLfo.start();

    const thunderGain = ctx.createGain();
    thunderGain.gain.setValueAtTime(Math.max(0.0001, mix.thunder * 0.55), ctx.currentTime);

    thunderSource.connect(thunderLp);
    thunderLp.connect(thunderGain);
    thunderGain.connect(master);
    thunderSource.start();

    this.rainGain = rainGain;
    this.windGain = windGain;
    this.thunderGain = thunderGain;
    this.sources = [rainSource, windSource, thunderSource];
    this.oscillators = [windLfo, thunderLfo];
    this.running = true;
    return true;
  }

  setMix(mix: MonsoonMix): void {
    if (!this.ctx || !this.running) return;
    const t = this.ctx.currentTime;
    this.rainGain?.gain.setTargetAtTime(Math.max(0.0001, mix.rain * 0.26), t, 0.16);
    this.windGain?.gain.setTargetAtTime(Math.max(0.0001, mix.wind * 0.38), t, 0.16);
    this.thunderGain?.gain.setTargetAtTime(Math.max(0.0001, mix.thunder * 0.55), t, 0.16);
  }

  stop(): void {
    if (!this.ctx || !this.running) return;
    const ctx = this.ctx;
    const master = this.masterGain;
    const sourcesToStop = [...this.sources];
    const oscsToStop = [...this.oscillators];
    this.running = false;
    this.sources = [];
    this.oscillators = [];
    this.rainGain = null;
    this.windGain = null;
    this.thunderGain = null;
    this.masterGain = null;
    this.analyser = null;
    this.freqBuf = null;
    this.waveBuf = null;

    if (master) {
      master.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.12);
    }
    window.setTimeout(() => {
      for (const s of sourcesToStop) {
        try {
          if ('stop' in s && typeof (s as AudioBufferSourceNode).stop === 'function') {
            (s as AudioBufferSourceNode).stop();
          }
          s.disconnect();
        } catch {
          // ignore already stopped
        }
      }
      for (const o of oscsToStop) {
        try {
          o.stop();
          o.disconnect();
        } catch {
          // ignore
        }
      }
      try {
        master?.disconnect();
      } catch {
        // ignore
      }
    }, 450);
  }

  playChime(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(528, now);
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(792, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.14, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.2);
    osc.connect(gain);
    osc2.connect(gain);
    if (this.analyser) {
      gain.connect(this.analyser);
    } else {
      gain.connect(ctx.destination);
    }
    osc.start(now);
    osc2.start(now);
    osc.stop(now + 2.3);
    osc2.stop(now + 2.3);
  }

  /**
   * Copies real-time FFT frequency bins (0..255) into a pre-allocated buffer
   * for zero-allocation 60fps canvas rendering.
   */
  getSpectrum(): Uint8Array | null {
    if (!this.analyser || !this.freqBuf || !this.running) return null;
    this.analyser.getByteFrequencyData(this.freqBuf);
    return this.freqBuf;
  }

  getWaveform(): Uint8Array | null {
    if (!this.analyser || !this.waveBuf || !this.running) return null;
    this.analyser.getByteTimeDomainData(this.waveBuf);
    return this.waveBuf;
  }

  getEnergyLevel(): number {
    const bins = this.getSpectrum();
    if (!bins || bins.length === 0) return 0;
    let sum = 0;
    for (let i = 0; i < bins.length; i++) sum += bins[i];
    return Math.min(1, sum / (bins.length * 180));
  }

  isRunning(): boolean {
    return this.running;
  }
}

export const monsoonAudio = new MonsoonAudioEngine();
