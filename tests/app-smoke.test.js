import test from 'node:test';
import assert from 'node:assert/strict';

function createElement(selector) {
  return {
    selector,
    innerHTML: '',
    textContent: '',
    hidden: false,
    disabled: false,
    open: false,
    dataset: {},
    style: { setProperty(name, value) { this[name] = value; } },
    classList: { add() {}, remove() {}, toggle() {} },
    setAttribute() {},
    addEventListener() {},
    showModal() { this.open = true; },
    close() { this.open = false; },
    getBoundingClientRect() { return { left: 0, right: 500, top: 0, bottom: 500 }; }
  };
}

test('l’application répond, avance et joue une note depuis le bouton Écouter', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const elements = new Map();
  const listeners = {};
  const saved = [];
  const audioContexts = [];
  const element = (selector) => {
    if (!elements.has(selector)) elements.set(selector, createElement(selector));
    return elements.get(selector);
  };

  class FakeAudioContext {
    constructor() {
      this.state = 'running';
      this.currentTime = 4;
      this.destination = {};
      this.oscillators = [];
      audioContexts.push(this);
    }
    async resume() { this.state = 'running'; }
    createOscillator() {
      const oscillator = {
        frequency: { setValueAtTime(value) { this.value = value; } },
        connect() {},
        start() {},
        stop() {},
        disconnect() {}
      };
      this.oscillators.push(oscillator);
      return oscillator;
    }
    createGain() {
      return {
        gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
        disconnect() {}
      };
    }
  }

  globalThis.document = {
    title: '',
    querySelector: element,
    querySelectorAll: () => [],
    addEventListener: (type, listener) => { listeners[type] = listener; }
  };
  globalThis.window = { scrollTo() {}, confirm: () => true, AudioContext: FakeAudioContext };
  globalThis.localStorage = {
    getItem: () => null,
    setItem: (key, value) => saved.push({ key, value: JSON.parse(value) })
  };

  await import('../src/app.js');

  assert.match(element('#exercise-content').innerHTML, /answer-button/);
  assert.match(element('#exercise-content').innerHTML, /data-upper-dot-y/);
  assert.match(element('#guide-staff').innerHTML, /guide-note/);
  assert.match(element('#guide-staff').innerHTML, /data-lower-dot-y/);
  assert.equal(element('#french-scale').textContent, 'do – ré – mi – fa – sol – la – si – do');
  assert.match(element('#progress-content').innerHTML, /Notes travaillées/);
  assert.equal(element('#session-counter').textContent, 'Note 1 sur 10');

  const clickAction = (action, extra = {}) => {
    const button = { dataset: { action, ...extra }, disabled: false };
    listeners.click({ target: { closest: (selector) => selector === '[data-action]' ? button : null } });
  };
  const flushPromises = async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  };

  clickAction('answer', { note: 'Do' });
  assert.match(element('#exercise-content').innerHTML, /feedback (success|error)/);
  assert.equal(saved.at(-1).value.stats.total, 1);
  await flushPromises();

  clickAction('next');
  assert.equal(element('#session-counter').textContent, 'Note 2 sur 10');
  assert.doesNotMatch(element('#exercise-content').innerHTML, /feedback (success|error)/);

  const oscillatorsBefore = audioContexts[0]?.oscillators.length || 0;
  clickAction('listen');
  await flushPromises();
  assert.equal(audioContexts.length, 1);
  assert.equal(audioContexts[0].oscillators.length, oscillatorsBefore + 3);
  assert.match(element('#toast').textContent, /lecture/);
  t.mock.timers.reset();
});
