import { loadSoundEnabled } from './storage';

let ctx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (!loadSoundEnabled()) return null;
  if (typeof window === 'undefined') return null;
  const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtor) return null;
  if (!ctx) ctx = new AudioCtor();
  if (ctx.state === 'suspended') {
    void ctx.resume();
  }
  return ctx;
}

function playTone(freq: number, durationMs: number, type: OscillatorType = 'sine', delayMs = 0, gainVal = 0.12): void {
  const audio = getCtx();
  if (!audio) return;
  const start = audio.currentTime + delayMs / 1000;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  gain.gain.setValueAtTime(gainVal, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + durationMs / 1000);
  osc.connect(gain);
  gain.connect(audio.destination);
  osc.start(start);
  osc.stop(start + durationMs / 1000 + 0.02);
}

export function playCorrectFx(): void {
  playTone(587.33, 90, 'triangle', 0, 0.11);
  playTone(880, 140, 'triangle', 75, 0.12);
}

export function playWrongFx(): void {
  playTone(240, 140, 'sawtooth', 0, 0.08);
  playTone(190, 180, 'sawtooth', 120, 0.08);
}

export function playWarningChime(): void {
  playTone(659.25, 160, 'sine', 0, 0.13);
  playTone(783.99, 160, 'sine', 180, 0.13);
  playTone(1046.5, 280, 'sine', 360, 0.14);
}

export function playTimeUpBell(): void {
  playTone(880, 260, 'triangle', 0, 0.16);
  playTone(659.25, 260, 'triangle', 280, 0.16);
  playTone(523.25, 450, 'triangle', 560, 0.18);
}
