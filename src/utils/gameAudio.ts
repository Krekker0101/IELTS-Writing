class GameAudioEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  setMuted(m: boolean) {
    this.muted = m;
  }

  isMuted(): boolean {
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType = 'triangle',
    gainPeak = 0.08,
    delaySec = 0,
    endFreq?: number
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq && endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + durationSec);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  playCorrect(combo = 1) {
    const step = Math.min(8, Math.max(0, combo - 1));
    const root = 523.25 * Math.pow(1.05946, step);
    this.playTone(root, 0.11, 'triangle', 0.085, 0);
    this.playTone(root * 1.25, 0.14, 'sine', 0.075, 0.06);
  }

  playWrong() {
    this.playTone(190, 0.16, 'sawtooth', 0.06, 0, 125);
    this.playTone(140, 0.18, 'triangle', 0.06, 0.08, 105);
  }

  playFlip() {
    this.playTone(420, 0.06, 'sine', 0.05, 0, 580);
  }

  playBossHit() {
    this.playTone(165, 0.14, 'square', 0.07, 0, 75);
    this.playTone(640, 0.09, 'triangle', 0.06, 0.02, 880);
  }

  playPowerup() {
    this.playTone(440, 0.09, 'sine', 0.07, 0);
    this.playTone(659.25, 0.1, 'sine', 0.07, 0.06);
    this.playTone(880, 0.16, 'triangle', 0.08, 0.12);
  }

  playVictory() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.18, 'triangle', 0.085, idx * 0.09);
    });
  }

  playGameOver() {
    this.playTone(330, 0.18, 'triangle', 0.07, 0, 260);
    this.playTone(246.94, 0.25, 'triangle', 0.07, 0.14, 175);
  }
}

export const gameAudio = new GameAudioEngine();

export function speakEnglishWord(text: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'en-US';
    utter.rate = 0.94;
    window.speechSynthesis.speak(utter);
  } catch {
    // Speech synthesis unavailable in headless or restricted context
  }
}
