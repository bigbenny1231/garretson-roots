// Synthesized WebAudio feedback (zero external assets, $0 budget)
class SoundFX {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensure(): AudioContext | null {
    if (this.muted) return null;
    try {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      if (!AC) return null;
      if (!this.ctx) this.ctx = new AC();
      if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
      return this.ctx;
    } catch {
      return null;
    }
  }

  private tone(freq: number, dur: number, type: OscillatorType, gainVal: number, delay = 0): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(gainVal, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  public tap(): void {
    this.tone(420, 0.06, "triangle", 0.06);
  }

  public assign(): void {
    this.tone(330, 0.08, "triangle", 0.07, 0);
    this.tone(440, 0.1, "triangle", 0.07, 0.055);
  }

  public choreDone(): void {
    this.tone(523.25, 0.14, "sine", 0.08, 0);
    this.tone(659.25, 0.18, "sine", 0.08, 0.07);
    this.tone(783.99, 0.24, "sine", 0.07, 0.14);
  }

  public coin(): void {
    this.tone(1174.66, 0.09, "sine", 0.06, 0);
    this.tone(1567.98, 0.16, "sine", 0.06, 0.06);
  }

  public seasonChange(): void {
    const notes = [293.66, 369.99, 440.0, 587.33];
    notes.forEach((n, i) => this.tone(n, 0.35, "triangle", 0.065, i * 0.09));
  }

  public eventBell(): void {
    this.tone(493.88, 0.22, "sine", 0.08, 0);
    this.tone(392.0, 0.32, "sine", 0.07, 0.14);
  }

  public censusChord(): void {
    const notes = [261.63, 329.63, 392.0, 523.25, 659.25];
    notes.forEach((n, i) => this.tone(n, 0.55, "sine", 0.06, i * 0.08));
  }
}

export const soundFX = new SoundFX();
