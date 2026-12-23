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

test('l’application fait répondre sur le clavier dès le début puis joue les notes', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const elements = new Map();
  const listeners = {};
  const saved = [];
  const audioContexts = [];
  const element = (selector) => {
    if (!elements.has(selector)) elements.set(selector, createElement(selector));
    return elements.get(selector);
  };

  let allowResume = false;
  const flushPromises = async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  };

  class FakeAudioContext {
    constructor() {
      this.state = 'suspended';
      this.currentTime = 4;
      this.destination = {};
      this.oscillators = [];
      audioContexts.push(this);
    }
    async resume() {
      if (!allowResume) throw new Error('Autoplay bloqué');
      this.state = 'running';
    }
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
  await flushPromises();

  const pianoButtons = (html) => [...html.matchAll(/<button type="button" class="piano-key[\s\S]*?<\/button>/g)].map((match) => match[0]);
  const assertLabelsHidden = (html) => {
    const buttons = pianoButtons(html);
    assert.equal(buttons.length, 26);
    for (const button of buttons) {
      assert.match(button, /aria-label="Touche \d+"/);
      assert.doesNotMatch(button, /<span|<small|Répondre |Écouter /);
    }
    assert.doesNotMatch(html, /piano-black-note/);
  };

  const initialHtml = element('#exercise-content').innerHTML;
  assertLabelsHidden(initialHtml);
  assert.doesNotMatch(initialHtml, /class="answer-button/);
  assert.doesNotMatch(initialHtml, /accidental-picker/);
  assert.match(initialHtml, /data-upper-dot-y/);
  assert.match(element('#guide-staff').innerHTML, /guide-note/);
  assert.match(element('#guide-staff').innerHTML, /data-lower-dot-y/);
  assert.equal(element('#french-scale').textContent, 'do – ré – mi – fa – sol – la – si – do');
  assert.match(element('#progress-content').innerHTML, /Notes travaillées/);
  assert.equal(element('#session-counter').textContent, 'Note 1 sur 10');
  assert.match(initialHtml, /piano-keyboard/);
  assert.match(initialHtml, /Mi2 \(basse\) → Fa4 \(baryton\)/);
  assert.match(initialHtml, /data-action="answer-key"/);
  assert.doesNotMatch(initialHtml, /data-action="play-key"/);
  assert.equal((initialHtml.match(/data-action="answer-key"/g) || []).length, 26);
  assert.equal((initialHtml.match(/piano-key piano-white/g) || []).length, 16);
  assert.equal((initialHtml.match(/piano-key piano-black/g) || []).length, 10);
  assert.equal((initialHtml.match(/piano-key piano-(?:white|black) is-current/g) || []).length, 0);
  assert.doesNotMatch(initialHtml, /is-playing/);
  assert.equal(audioContexts.length, 1);
  assert.equal(audioContexts[0].oscillators.length, 0);
  assert.match(element('#toast').textContent, /chaque nouvelle note/);

  const clickAction = (action, extra = {}) => {
    const button = { dataset: { action, ...extra }, disabled: false };
    listeners.click({ target: { closest: (selector) => selector === '[data-action]' ? button : null } });
  };
  allowResume = true;
  clickAction('answer-key', { midi: '60' });
  assert.match(element('#exercise-content').innerHTML, /feedback (success|error)/);
  assert.equal(saved.at(-1).value.stats.total, 1);
  await flushPromises();

  const answeredHtml = element('#exercise-content').innerHTML;
  const answeredButtons = pianoButtons(answeredHtml);
  assert.equal(answeredButtons.length, 26);
  assert.equal(answeredButtons.filter((button) => button.includes('<span')).length, 26);
  assert.equal(answeredButtons.filter((button) => button.includes('<small>')).length, 26);
  assert.equal(answeredButtons.filter((button) => button.includes('piano-black-note')).length, 10);
  assert.ok(answeredButtons.every((button) => /aria-label="Écouter /.test(button)));
  assert.match(answeredHtml, /piano-keyboard/);
  assert.match(answeredHtml, /data-action="play-key"/);
  assert.doesNotMatch(answeredHtml, /data-action="answer-key"/);
  assert.doesNotMatch(answeredHtml, /class="answer-button/);
  assert.equal((answeredHtml.match(/piano-key piano-white/g) || []).length, 16);
  assert.equal((answeredHtml.match(/piano-key piano-black/g) || []).length, 10);
  assert.equal((answeredHtml.match(/piano-key piano-(?:white|black) is-current/g) || []).length, 1);
  assert.equal((answeredHtml.match(/is-selected/g) || []).length, 1);

  const oscillatorsBeforeKey = audioContexts[0].oscillators.length;
  clickAction('play-key', { midi: '60' });
  await flushPromises();
  assert.equal(audioContexts[0].oscillators.length, oscillatorsBeforeKey + 8);
  assert.match(element('#toast').textContent, /Do4/);

  const oscillatorsBeforeAuto = audioContexts[0]?.oscillators.length || 0;
  clickAction('next');
  await flushPromises();
  assert.equal(element('#session-counter').textContent, 'Note 2 sur 10');
  assert.doesNotMatch(element('#exercise-content').innerHTML, /feedback (success|error)/);
  const nextHtml = element('#exercise-content').innerHTML;
  assertLabelsHidden(nextHtml);
  assert.match(nextHtml, /piano-keyboard/);
  assert.match(nextHtml, /data-action="answer-key"/);
  assert.doesNotMatch(element('#exercise-content').innerHTML, /piano-key piano-(?:white|black) is-current/);
  assert.doesNotMatch(element('#exercise-content').innerHTML, /is-playing/);
  assert.ok(audioContexts[0].oscillators.length >= oscillatorsBeforeAuto + 8);

  const oscillatorsBefore = audioContexts[0].oscillators.length;
  clickAction('listen');
  await flushPromises();
  assert.equal(audioContexts.length, 1);
  assert.equal(audioContexts[0].oscillators.length, oscillatorsBefore + 8);
  assert.match(element('#toast').textContent, /lecture piano à la fréquence réelle/);

  t.mock.timers.reset();
});
