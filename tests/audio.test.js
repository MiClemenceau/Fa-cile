import test from 'node:test';
import assert from 'node:assert/strict';
import { createAudioEngine, MINIMUM_NOTE_FREQUENCY } from '../src/audio.js';
import { frequency, makeNote } from '../src/music.js';

function fakeContext(initialState = 'running') {
  const oscillators = [];
  const gains = [];
  const context = {
    state: initialState,
    currentTime: 12,
    destination: { name: 'destination' },
    resumeCalls: 0,
    async resume() {
      this.resumeCalls += 1;
      this.state = 'running';
    },
    createOscillator() {
      const oscillator = {
        type: '',
        frequency: {
          value: null,
          start: null,
          setValueAtTime(value, start) {
            this.value = value;
            this.start = start;
          }
        },
        connect(target) { this.connectedTo = target; },
        start(start) { this.startedAt = start; },
        stop(start) { this.stoppedAt = start; },
        disconnect() { this.disconnected = true; },
        onended: null
      };
      oscillators.push(oscillator);
      return oscillator;
    },
    createGain() {
      const gain = {
        gain: {
          events: [],
          setValueAtTime(value, start) { this.events.push(['set', value, start]); },
          exponentialRampToValueAtTime(value, start) { this.events.push(['ramp', value, start]); }
        },
        connect(target) { this.connectedTo = target; },
        disconnect() { this.disconnected = true; }
      };
      gains.push(gain);
      return gain;
    }
  };
  return { context, oscillators, gains };
}

test('le registre audio commence au Mi2 et refuse les fréquences inférieures', async () => {
  assert.ok(Math.abs(MINIMUM_NOTE_FREQUENCY - 82.406889) < 0.00001);
  const fake = fakeContext();
  const engine = createAudioEngine(() => fake.context);
  await assert.rejects(engine.playNote(MINIMUM_NOTE_FREQUENCY / 2), (error) => error.code === 'NOTE_TOO_LOW');
  await assert.rejects(engine.playNote(0), RangeError);
  assert.equal(fake.oscillators.length, 0);
});

test('le piano utilise la fréquence réelle, huit harmoniques et un sustain', async () => {
  const fake = fakeContext('interrupted');
  const engine = createAudioEngine(() => fake.context);
  const value = frequency(makeNote('Mi', 2));
  const result = await engine.playNote(value);
  assert.equal(result.frequency, value);
  assert.equal(result.octaves, 0);
  assert.equal(fake.context.resumeCalls, 1);
  assert.equal(fake.oscillators.length, 8);
  assert.equal(fake.oscillators[0].frequency.value, value);
  assert.deepEqual(fake.oscillators.map((oscillator) => oscillator.type), ['triangle', 'sine', 'sine', 'sine', 'sine', 'sine', 'sine', 'sine']);
  assert.ok(Math.abs(fake.oscillators[1].frequency.value - value * 2 * (1 + 0.00025 * 4)) < 0.000001);
  assert.ok(fake.oscillators.every((oscillator) => oscillator.startedAt === 12));
  assert.ok(fake.oscillators.every((oscillator) => oscillator.stoppedAt === 13.65));
  const envelope = fake.gains[0].gain.events;
  assert.ok(envelope.some(([type, , time]) => type === 'set' && time === 12.85));
  assert.ok(envelope.some(([type, , time]) => type === 'ramp' && time === 13.55));
  for (const oscillator of fake.oscillators) oscillator.onended();
  assert.ok(fake.oscillators.every((oscillator) => oscillator.disconnected));
  assert.ok(fake.gains.every((gain) => gain.disconnected));
});

test('unlock reprend un contexte iOS interrupted une seule fois', async () => {
  const fake = fakeContext('interrupted');
  const engine = createAudioEngine(() => fake.context);
  await engine.unlock();
  await engine.unlock();
  assert.equal(fake.context.resumeCalls, 1);
  assert.equal(fake.context.state, 'running');
});

test('les retours sonores courts conservent leur fréquence et leur délai', async () => {
  const fake = fakeContext();
  const engine = createAudioEngine(() => fake.context);
  await engine.playTone(660, 0.12, 0.045, 0.09);
  assert.equal(fake.context.resumeCalls, 0);
  assert.equal(fake.oscillators.length, 1);
  assert.equal(fake.oscillators[0].frequency.value, 660);
  assert.equal(fake.oscillators[0].startedAt, 12.09);
});

test('un contexte qui reste suspendu signale un son bloqué', async () => {
  const fake = fakeContext('suspended');
  fake.context.resume = async function () { this.resumeCalls += 1; };
  const engine = createAudioEngine(() => fake.context);
  await assert.rejects(engine.playNote(440), (error) => error.code === 'AUDIO_BLOCKED');
});

test('un AudioContext indisponible produit une erreur explicite', async () => {
  const engine = createAudioEngine(() => { throw new Error('absent'); });
  await assert.rejects(engine.playNote(440), (error) => error.code === 'AUDIO_UNAVAILABLE');
});
