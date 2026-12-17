/**
 * pwaSoundHelper.js
 * ─────────────────────────────────────────────────
 * Synthesizes audio feedback & haptic vibration for the Guard PWA Scanner.
 * Uses Web Audio API & Navigator Vibration API for native app experience.
 * ─────────────────────────────────────────────────
 */

class PWASoundHelper {
  constructor() {
    this.audioCtx = null;
  }

  getAudioContext() {
    if (!this.audioCtx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) {
        this.audioCtx = new AudioContext();
      }
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume();
    }
    return this.audioCtx;
  }

  playSuccess() {
    try {
      const ctx = this.getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, now); // C5
      osc.frequency.setValueAtTime(659.25, now + 0.1); // E5
      osc.frequency.setValueAtTime(783.99, now + 0.2); // G5

      gain.gain.setValueAtTime(0.3, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.4);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.4);

      // Haptic Vibration for success
      if ('vibrate' in navigator) {
        navigator.vibrate(120);
      }
    } catch (err) {
      console.warn('[PWA Sound] Could not play success sound:', err);
    }
  }

  playDenied() {
    try {
      const ctx = this.getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, now); // A3
      osc.frequency.setValueAtTime(180, now + 0.15);

      gain.gain.setValueAtTime(0.4, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.4);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.4);

      // Haptic Vibration pattern for denied (warning double buzz)
      if ('vibrate' in navigator) {
        navigator.vibrate([150, 80, 150]);
      }
    } catch (err) {
      console.warn('[PWA Sound] Could not play denied sound:', err);
    }
  }
}

export const soundHelper = new PWASoundHelper();
