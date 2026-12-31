/** Short tones around a change of target */
export class Tones {
  private ctx = new AudioContext();
  on = true;

  soon(): void {
    this.play([660, 0, 0.12]);
  }

  change(up: boolean): void {
    this.play([660, 0, 0.14], [up ? 990 : 440, 0.17, 0.25]);
  }

  close(): void {
    void this.ctx.close();
  }

  private play(...notes: Array<[hz: number, at: number, length: number]>): void {
    if (!this.on) return;
    void this.ctx.resume();
    for (const [frequency, at, length] of notes) {
      const start = this.ctx.currentTime + 0.05 + at;
      const osc = new OscillatorNode(this.ctx, { frequency });
      const gain = new GainNode(this.ctx, { gain: 0 });
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.25, start + 0.02);
      gain.gain.linearRampToValueAtTime(0, start + length);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(start);
      osc.stop(start + length);
    }
  }
}
