import test from 'node:test';
import assert from 'node:assert/strict';
import { createAudioEngine, previewTransposition } from '../src/audio.js';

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

test('les graves sont transposés par octaves jusqu’à une fréquence audible', () => {
  const low = previewTransposition(41.203);
  assert.equal(low.octaves, 2);
  assert.ok(Math.abs(low.frequency - 164.812) < 0.000001);
  assert.deepEqual(previewTransposition(98), { frequency: 196, octaves: 1 });
  assert.deepEqual(previewTransposition(220), { frequency: 220, octaves: 0 });
  assert.throws(() => previewTransposition(0), RangeError);
});

test('la lecture reprend un AudioContext iOS interrupted et synchronise les harmoniques', async () => {
  const fake = fakeContext('interrupted');
  const engine = createAudioEngine(() => fake.context);
  const preview = await engine.playNote(41.203);
  assert.equal(fake.context.resumeCalls, 1);
  assert.equal(preview.octaves, 2);
  assert.equal(fake.oscillators.length, 3);
  assert.deepEqual(fake.oscillators.map((oscillator) => oscillator.type), ['triangle', 'sine', 'sine']);
  assert.ok(Math.abs(fake.oscillators[0].frequency.value - preview.frequency) < 0.000001);
  assert.ok(Math.abs(fake.oscillators[1].frequency.value - preview.frequency * 2) < 0.000001);
  assert.ok(Math.abs(fake.oscillators[2].frequency.value - preview.frequency * 3) < 0.000001);
  assert.ok(fake.oscillators.every((oscillator) => oscillator.startedAt === 12));
  assert.ok(fake.oscillators.every((oscillator) => oscillator.stoppedAt > oscillator.startedAt));
  for (const oscillator of fake.oscillators) oscillator.onended();
  assert.ok(fake.oscillators.every((oscillator) => oscillator.disconnected));
  assert.ok(fake.gains.every((gain) => gain.disconnected));
});

test('les retours sonores courts ne sont pas transposés', async () => {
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
