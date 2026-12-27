class SoundFxEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  public muted = false;
  private duckFactor = 1;

  public setDucking(ducked: boolean): void {
    this.duckFactor = ducked ? 0.38 : 1;
  }

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const durationSec = 2.6;
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  public unlock(): void {
    this.getContext();
  }

  public playBid(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(780, now + 0.08);
    gain.gain.setValueAtTime(0.08 * this.duckFactor, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playTick(urgent = false): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(urgent ? 980 : 720, now);
    gain.gain.setValueAtTime((urgent ? 0.065 : 0.035) * this.duckFactor, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  public playGavelSlam(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const punchScale = Math.max(this.duckFactor, 0.55);
    const noiseBuf = this.getNoiseBuffer(ctx);

    // Double resonant wooden gavel knock + crisp wood transient
    [0, 0.115].forEach((offset, idx) => {
      const t = now + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(idx === 0 ? 175 : 155, t);
      osc.frequency.exponentialRampToValueAtTime(52, t + 0.1);
      gain.gain.setValueAtTime((idx === 0 ? 0.22 : 0.26) * punchScale, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.15);

      // Sharp wooden block crack
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1450, t);
      filter.Q.setValueAtTime(3.2, t);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.14 * punchScale, t);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
      src.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);
      src.start(t, 0, 0.05);
    });
  }

  private playStadiumCheer(ctx: AudioContext, startAt: number, durationSec: number, volume: number): void {
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);

    // Crowd roar bandpass shaping (warm mid-band applause/cheer bed)
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(980, startAt);
    bp.frequency.linearRampToValueAtTime(1480, startAt + durationSec * 0.35);
    bp.frequency.linearRampToValueAtTime(860, startAt + durationSec);
    bp.Q.setValueAtTime(0.65, startAt);

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(320, startAt);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0008, startAt);
    gain.gain.linearRampToValueAtTime(volume, startAt + 0.14);
    gain.gain.setValueAtTime(volume * 0.85, startAt + durationSec * 0.42);
    gain.gain.exponentialRampToValueAtTime(0.0008, startAt + durationSec);

    noise.connect(bp);
    bp.connect(hp);
    hp.connect(gain);
    gain.connect(ctx.destination);
    noise.start(startAt, Math.random() * 0.4, durationSec + 0.05);
  }

  private playBrassNote(
    ctx: AudioContext,
    freq: number,
    startAt: number,
    durationSec: number,
    volume: number
  ): void {
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc2.type = 'triangle';
    osc.frequency.setValueAtTime(freq, startAt);
    osc2.frequency.setValueAtTime(freq * 1.003, startAt);

    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(freq * 2.2, startAt);
    lp.frequency.exponentialRampToValueAtTime(Math.max(400, freq * 4.2), startAt + 0.06);
    lp.frequency.exponentialRampToValueAtTime(Math.max(350, freq * 1.6), startAt + durationSec);

    gain.gain.setValueAtTime(0.0008, startAt);
    gain.gain.linearRampToValueAtTime(volume, startAt + 0.03);
    gain.gain.setValueAtTime(volume * 0.72, startAt + durationSec * 0.55);
    gain.gain.exponentialRampToValueAtTime(0.0008, startAt + durationSec);

    osc.connect(lp);
    osc2.connect(lp);
    lp.connect(gain);
    gain.connect(ctx.destination);

    osc.start(startAt);
    osc2.start(startAt);
    osc.stop(startAt + durationSec + 0.03);
    osc2.stop(startAt + durationSec + 0.03);
  }

  /**
   * Tiered post-purchase celebration SFX:
   * gavel slam + stadium horn fanfare + crowd cheer + sparkle chimes scaled by sale price & RTM drama.
   */
  public playSold(priceCr = 2, rtmUsed = false): void {
    const ctx = this.getContext();
    if (!ctx) return;

    this.playGavelSlam();

    const sfxScale = Math.max(this.duckFactor, 0.45);
    const fanfareStart = ctx.currentTime + 0.16;

    const isBlockbuster = priceCr >= 12;
    const isBigBuy = priceCr >= 5;

    if (rtmUsed) {
      // Dramatic RTM retention horn & sparkling resolve
      this.playBrassNote(ctx, 392.0, fanfareStart, 0.24, 0.075 * sfxScale); // G4
      this.playBrassNote(ctx, 523.25, fanfareStart + 0.16, 0.24, 0.082 * sfxScale); // C5
      this.playBrassNote(ctx, 659.25, fanfareStart + 0.32, 0.58, 0.092 * sfxScale); // E5
      this.playBrassNote(ctx, 783.99, fanfareStart + 0.32, 0.58, 0.068 * sfxScale); // G5
      this.playStadiumCheer(ctx, fanfareStart + 0.08, 1.85, 0.095 * sfxScale);
    } else if (isBlockbuster) {
      // Blockbuster IPL ₹12 Cr+ stadium horn blast + roaring crowd + confetti sparkle chimes
      this.playBrassNote(ctx, 261.63, fanfareStart, 0.22, 0.075 * sfxScale); // C4
      this.playBrassNote(ctx, 329.63, fanfareStart + 0.12, 0.22, 0.078 * sfxScale); // E4
      this.playBrassNote(ctx, 392.0, fanfareStart + 0.24, 0.26, 0.085 * sfxScale); // G4
      // Final triumph chord
      this.playBrassNote(ctx, 523.25, fanfareStart + 0.38, 0.82, 0.095 * sfxScale); // C5
      this.playBrassNote(ctx, 659.25, fanfareStart + 0.38, 0.82, 0.072 * sfxScale); // E5
      this.playBrassNote(ctx, 783.99, fanfareStart + 0.38, 0.82, 0.062 * sfxScale); // G5
      // Sparkling chime cascade
      [1046.5, 1318.5, 1567.98, 2093.0].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        const t = fanfareStart + 0.42 + idx * 0.065;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.055 * sfxScale, t);
        gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.42);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.44);
      });
      this.playStadiumCheer(ctx, fanfareStart + 0.05, 2.35, 0.12 * sfxScale);
    } else if (isBigBuy) {
      // Big Buy (₹5–11.99 Cr): Energetic rising IPL brass chord + warm applause swell
      this.playBrassNote(ctx, 329.63, fanfareStart, 0.18, 0.068 * sfxScale); // E4
      this.playBrassNote(ctx, 440.0, fanfareStart + 0.12, 0.18, 0.072 * sfxScale); // A4
      this.playBrassNote(ctx, 523.25, fanfareStart + 0.24, 0.56, 0.08 * sfxScale); // C5
      this.playBrassNote(ctx, 659.25, fanfareStart + 0.24, 0.56, 0.06 * sfxScale); // E5
      this.playStadiumCheer(ctx, fanfareStart + 0.08, 1.65, 0.085 * sfxScale);
    } else {
      // Standard Buy (< ₹5 Cr): Crisp celebratory chime triad + subtle room applause
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        const t = fanfareStart + idx * 0.055;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.07 * sfxScale, t);
        gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.34);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.36);
      });
      this.playStadiumCheer(ctx, fanfareStart + 0.06, 1.05, 0.055 * sfxScale);
    }
  }

  public playUnsold(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const scale = Math.max(this.duckFactor, 0.5);
    // Single muted gavel tap
    const tap = ctx.createOscillator();
    const tapGain = ctx.createGain();
    tap.type = 'triangle';
    tap.frequency.setValueAtTime(140, now);
    tap.frequency.exponentialRampToValueAtTime(55, now + 0.09);
    tapGain.gain.setValueAtTime(0.14 * scale, now);
    tapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    tap.connect(tapGain);
    tapGain.connect(ctx.destination);
    tap.start(now);
    tap.stop(now + 0.12);

    // Gentle low descending tone
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(260, now + 0.08);
    osc.frequency.exponentialRampToValueAtTime(175, now + 0.34);
    gain.gain.setValueAtTime(0.065 * scale, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + 0.08);
    osc.stop(now + 0.38);
  }

  public playRtmAlert(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [660, 880, 660, 987.77].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.08);
      gain.gain.setValueAtTime(0.08, now + idx * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.18);
    });
  }

  public playAcceleratedCue(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [587.33, 880].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.07);
      gain.gain.setValueAtTime(0.07, now + idx * 0.07);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.07 + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.07);
      osc.stop(now + idx * 0.07 + 0.2);
    });
  }

  public playChatAlert(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [784, 1046.5].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.065);
      gain.gain.setValueAtTime(0.05, now + idx * 0.065);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.065 + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.065);
      osc.stop(now + idx * 0.065 + 0.15);
    });
  }

  public playTradeAlert(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.06);
      gain.gain.setValueAtTime(0.06, now + idx * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.06);
      osc.stop(now + idx * 0.06 + 0.17);
    });
  }
}

export const soundFx = new SoundFxEngine();
