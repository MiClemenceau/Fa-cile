export const MINIMUM_PREVIEW_FREQUENCY = 160;

function audioError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

export function previewTransposition(value, minimumFrequency = MINIMUM_PREVIEW_FREQUENCY) {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError('Fréquence invalide');
  let frequency = value;
  let octaves = 0;
  while (frequency < minimumFrequency && octaves < 4) {
    frequency *= 2;
    octaves += 1;
  }
  return { frequency, octaves };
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

  function schedule(context, value, { duration, volume, delay, type }) {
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
    oscillator.onended = () => {
      oscillator.disconnect();
      gain.disconnect();
    };
    oscillator.start(start);
    oscillator.stop(start + duration + 0.03);
    return oscillator;
  }

  async function playTone(value, duration = 0.5, volume = 0.1, delay = 0, type = 'sine') {
    const context = await getContext();
    return schedule(context, value, { duration, volume, delay, type });
  }

  async function playNote(value) {
    const preview = previewTransposition(value);
    const context = await getContext();
    const common = { delay: 0 };
    schedule(context, preview.frequency, { ...common, duration: 0.72, volume: 0.16, type: 'triangle' });
    schedule(context, preview.frequency * 2, { ...common, duration: 0.5, volume: 0.055, type: 'sine' });
    schedule(context, preview.frequency * 3, { ...common, duration: 0.35, volume: 0.025, type: 'sine' });
    return preview;
  }

  return { playTone, playNote };
}
