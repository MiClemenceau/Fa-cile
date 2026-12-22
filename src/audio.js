import { frequency, makeNote } from './music.js';

export const MINIMUM_NOTE_FREQUENCY = frequency(makeNote('Mi', 2));
const PIANO_HARMONICS = [1, 0.42, 0.22, 0.12, 0.08, 0.05, 0.03, 0.02];

function audioError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

function validateNoteFrequency(value) {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError('Fréquence invalide');
  if (value < MINIMUM_NOTE_FREQUENCY - 0.001) throw audioError('NOTE_TOO_LOW');
}

export function createAudioEngine(contextFactory) {
  let context = null;

  async function getContext() {
    if (!context) {
      try {
        context = contextFactory();
      } catch {
        throw audioError('AUDIO_UNAVAILABLE');
      }
    }
    if (!context || context.state === 'closed') throw audioError('AUDIO_UNAVAILABLE');
    if (context.state !== 'running') {
      try {
        await context.resume();
      } catch {
        throw audioError('AUDIO_BLOCKED');
      }
    }
    if (context.state !== 'running') throw audioError('AUDIO_BLOCKED');
    return context;
  }

  function cleanUp(oscillator, gain) {
    oscillator.onended = () => {
      oscillator.disconnect();
      gain.disconnect();
    };
  }

  function scheduleTone(context, value, { duration, volume, delay, type }) {
    const start = context.currentTime + delay;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(value, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(gain);
    gain.connect(context.destination);
    cleanUp(oscillator, gain);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.03);
    return oscillator;
  }

  function schedulePiano(context, value) {
    const start = context.currentTime;
    return PIANO_HARMONICS.map((amplitude, index) => {
      const harmonic = index + 1;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const harmonicFrequency = harmonic === 1 ? value : value * harmonic * (1 + 0.00025 * harmonic * harmonic);
      const peak = 0.12 * amplitude;
      const sustain = Math.max(0.0001, peak * (harmonic === 1 ? 0.34 : 0.16));
      oscillator.type = harmonic === 1 ? 'triangle' : 'sine';
      oscillator.frequency.setValueAtTime(harmonicFrequency, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(peak, start + 0.006 + harmonic * 0.001);
      gain.gain.exponentialRampToValueAtTime(sustain, start + 0.3 - harmonic * 0.02);
      gain.gain.setValueAtTime(sustain, start + 0.85);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.55);
      oscillator.connect(gain);
      gain.connect(context.destination);
      cleanUp(oscillator, gain);
      oscillator.start(start);
      oscillator.stop(start + 1.65);
      return oscillator;
    });
  }

  async function playTone(value, duration = 0.5, volume = 0.1, delay = 0, type = 'sine') {
    const context = await getContext();
    return scheduleTone(context, value, { duration, volume, delay, type });
  }

  async function playNote(value) {
    validateNoteFrequency(value);
    const context = await getContext();
    schedulePiano(context, value);
    return { frequency: value, octaves: 0 };
  }

  return { playTone, playNote, unlock: getContext };
}
