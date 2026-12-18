// ============================================================================
// Bộ tạo âm thanh bằng Web Audio API thuần (không cần file .mp3 bên ngoài)
// ============================================================================

const SOUND_STORAGE_KEY = 'ctp_sound_enabled';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private enabled: boolean;

  constructor() {
    this.enabled = this.loadPreference();
  }

  private loadPreference(): boolean {
    try {
      const saved = localStorage.getItem(SOUND_STORAGE_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(next: boolean): void {
    this.enabled = next;
    try {
      localStorage.setItem(SOUND_STORAGE_KEY, String(next));
    } catch {
      // Ignore storage errors
    }
  }

  public toggle(): boolean {
    const next = !this.enabled;
    this.setEnabled(next);
    if (next) {
      this.playClick();
    }
    return next;
  }

  private getContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private playTone(
    freq: number,
    startOffset: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.14,
    endFreq?: number
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime + startOffset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== undefined) {
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(20, endFreq),
          now + duration
        );
      }

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch {
      // Ignore audio scheduling errors in restricted sandboxes
    }
  }

  /** Nhấn nút nhẹ */
  public playClick(): void {
    this.playTone(620, 0, 0.055, 'triangle', 0.09, 760);
  }

  /** Tiếng lắc xúc xắc gỗ lách cách */
  public playDiceRoll(): void {
    const taps = [
      { t: 0.0, f: 340 },
      { t: 0.06, f: 460 },
      { t: 0.13, f: 390 },
      { t: 0.2, f: 520 },
      { t: 0.28, f: 430 },
      { t: 0.36, f: 580 },
    ];
    for (const tap of taps) {
      this.playTone(tap.f, tap.t, 0.045, 'triangle', 0.12, tap.f * 0.72);
    }
  }

  /** Tiếng bước nhảy quân cờ từng ô một */
  public playStep(stepIndex = 0): void {
    const baseFreq = 440 + (stepIndex % 6) * 32;
    this.playTone(baseFreq, 0, 0.055, 'sine', 0.09, baseFreq * 1.12);
  }

  /** Tiếng ting tiền (mua đất, xây nhà, nhận lương, giao dịch thành công) */
  public playCashDing(): void {
    this.playTone(1318.5, 0, 0.14, 'sine', 0.14); // E6
    this.playTone(1975.5, 0.09, 0.28, 'sine', 0.15); // B6
    this.playTone(2637.0, 0.09, 0.2, 'triangle', 0.05); // Harmonic
  }

  /** Tiếng trả tiền thuê / nộp thuế */
  public playPayMoney(): void {
    this.playTone(440, 0, 0.11, 'triangle', 0.11, 370);
    this.playTone(330, 0.1, 0.16, 'triangle', 0.1, 280);
  }

  /** Tiếng rút thẻ Cơ Hội / Khí Vận */
  public playCardDraw(): void {
    this.playTone(587.3, 0, 0.09, 'sine', 0.11); // D5
    this.playTone(784.0, 0.07, 0.1, 'sine', 0.12); // G5
    this.playTone(1046.5, 0.14, 0.22, 'sine', 0.13); // C6
  }

  /** Tiếng trả giá đấu giá */
  public playAuctionBid(): void {
    this.playTone(880, 0, 0.07, 'triangle', 0.11, 1046);
  }

  /** Tiếng vào tù / cảnh báo nợ */
  public playJail(): void {
    this.playTone(293.7, 0, 0.15, 'sawtooth', 0.075); // D4
    this.playTone(277.2, 0.14, 0.15, 'sawtooth', 0.075); // C#4
    this.playTone(261.6, 0.28, 0.16, 'sawtooth', 0.075); // C4
    this.playTone(196.0, 0.42, 0.35, 'sawtooth', 0.08, 175); // G3
  }

  /** Tiếng chiến thắng (Fanfare) */
  public playVictory(): void {
    const notes = [
      { f: 523.25, t: 0.0, d: 0.14 }, // C5
      { f: 659.25, t: 0.12, d: 0.14 }, // E5
      { f: 783.99, t: 0.24, d: 0.14 }, // G5
      { f: 1046.5, t: 0.36, d: 0.48 }, // C6
      { f: 783.99, t: 0.36, d: 0.45 }, // G5 harmony
      { f: 659.25, t: 0.36, d: 0.45 }, // E5 harmony
    ];
    for (const n of notes) {
      this.playTone(n.f, n.t, n.d, 'triangle', 0.13);
    }
  }
}

export const soundEngine = new SoundEngine();
