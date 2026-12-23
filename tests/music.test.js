import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GAMME_FRANCAISE,
  NOTE_NAMES,
  absoluteStep,
  calculateDayStreak,
  dateKey,
  frequency,
  generateSession,
  getGuideNotes,
  getNotePool,
  getPianoKeyboard,
  getStaffReferenceNotes,
  isAnswerCorrect,
  isOnLine,
  isSamePitch,
  ledgerLineSteps,
  makeNote,
  midiNumber,
  noteFromMidi,
  noteId,
  noteLabel,
  positionDescription,
  staffOffset
} from '../src/music.js';

test('la nomenclature française est complète, du premier do au do octave', () => {
  assert.deepEqual(GAMME_FRANCAISE, ['Do', 'Ré', 'Mi', 'Fa', 'Sol', 'La', 'Si', 'Do']);
  assert.deepEqual(NOTE_NAMES, ['Do', 'Ré', 'Mi', 'Fa', 'Sol', 'La', 'Si']);
  for (const profile of ['bass', 'baritone']) {
    for (const level of ['beginner', 'intermediate', 'advanced']) {
      assert.ok(getNotePool(profile, level).every((note) => NOTE_NAMES.includes(note.name)));
    }
  }
});

test('les cinq lignes de la clé de Fa sont Sol2, Si2, Ré3, Fa3 et La3', () => {
  const { lines } = getStaffReferenceNotes();
  assert.deepEqual(lines.map((note) => noteLabel(note)), ['Sol2', 'Si2', 'Ré3', 'Fa3', 'La3']);
  assert.deepEqual(lines.map(staffOffset), [0, 2, 4, 6, 8]);
  assert.ok(lines.every(isOnLine));
});

test('les quatre espaces sont La2, Do3, Mi3 et Sol3', () => {
  const { spaces } = getStaffReferenceNotes();
  assert.deepEqual(spaces.map((note) => noteLabel(note)), ['La2', 'Do3', 'Mi3', 'Sol3']);
  assert.deepEqual(spaces.map(staffOffset), [1, 3, 5, 7]);
  assert.ok(spaces.every((note) => !isOnLine(note)));
});

test('les lignes supplémentaires sont placées des deux côtés de la portée', () => {
  const lowMi = makeNote('Mi', 2);
  const lowDo = makeNote('Do', 2);
  const highDo = makeNote('Do', 4);
  const highMi = makeNote('Mi', 4);
  assert.deepEqual(ledgerLineSteps(lowMi), [absoluteStep(lowMi)]);
  assert.deepEqual(ledgerLineSteps(lowDo), [absoluteStep(lowMi), absoluteStep(lowDo)]);
  assert.deepEqual(ledgerLineSteps(highDo), [absoluteStep(highDo)]);
  assert.deepEqual(ledgerLineSteps(highMi), [absoluteStep(highDo), absoluteStep(highMi)]);
  assert.equal(ledgerLineSteps(makeNote('Fa', 2)).length, 0);
  assert.equal(ledgerLineSteps(makeNote('Si', 3)).length, 0);
});

test('les hauteurs MIDI et les fréquences sont exactes', () => {
  assert.equal(midiNumber(makeNote('Do', 4)), 60);
  assert.equal(midiNumber(makeNote('La', 4)), 69);
  assert.equal(midiNumber(makeNote('Mi', 1)), 28);
  assert.equal(midiNumber(makeNote('Do', 4, 1)), 61);
  assert.equal(midiNumber(makeNote('Ré', 4, -1)), 61);
  assert.equal(frequency(makeNote('La', 4)), 440);
  assert.ok(Math.abs(frequency(makeNote('Do', 4)) - 261.6255653) < 0.000001);
});

test('le clavier chromatique couvre Mi2 à Fa4 avec les bonnes touches', () => {
  const keys = getPianoKeyboard();
  assert.equal(keys.length, 26);
  assert.equal(keys.filter((key) => !key.black).length, 16);
  assert.equal(keys.filter((key) => key.black).length, 10);
  assert.equal(noteLabel(keys[0].note), 'Mi2');
  assert.equal(noteLabel(keys.at(-1).note), 'Fa4');
  assert.equal(midiNumber(keys[0].note), 40);
  assert.equal(midiNumber(keys.at(-1).note), 65);
});

test('la conversion MIDI utilise la nomenclature française', () => {
  assert.equal(noteLabel(noteFromMidi(40)), 'Mi2');
  assert.equal(noteLabel(noteFromMidi(60)), 'Do4');
  assert.equal(noteLabel(noteFromMidi(61)), 'Do♯4');
  assert.equal(midiNumber(noteFromMidi(65)), 65);
  assert.throws(() => noteFromMidi(128), RangeError);
});

test('le niveau débutant reste sur la portée et sans altération', () => {
  for (const profile of ['bass', 'baritone']) {
    const pool = getNotePool(profile, 'beginner');
    assert.equal(pool.length, 9);
    assert.ok(pool.every((note) => note.accidental === 0));
    assert.ok(pool.every((note) => staffOffset(note) >= 0 && staffOffset(note) <= 8));
    assert.ok(pool.every((note) => ledgerLineSteps(note).length === 0));
  }
});

test('les registres étendus contiennent des notes graves et aiguës', () => {
  const bass = getNotePool('bass', 'intermediate');
  const baritone = getNotePool('baritone', 'intermediate');
  assert.ok(bass.some((note) => noteLabel(note) === 'Mi2'));
  assert.ok(bass.some((note) => noteLabel(note) === 'La3'));
  assert.ok(bass.every((note) => frequency(note) >= frequency(makeNote('Mi', 2))));
  assert.ok(baritone.some((note) => noteLabel(note) === 'Fa2'));
  assert.ok(baritone.some((note) => noteLabel(note) === 'Fa4'));
  assert.ok(bass.some((note) => ledgerLineSteps(note).length > 0));
});

test('le niveau avancé propose des altérations courantes dans le registre', () => {
  const pool = getNotePool('baritone', 'advanced');
  assert.ok(pool.some((note) => noteLabel(note) === 'Fa♯2'));
  assert.ok(pool.some((note) => noteLabel(note) === 'Si♭2'));
  assert.ok(pool.every((note) => midiNumber(note) >= midiNumber(makeNote('Fa', 2))));
  assert.ok(pool.every((note) => midiNumber(note) <= midiNumber(makeNote('Fa', 4))));
  assert.ok(pool.every((note) => !['Do♭', 'Si♯', 'Mi♯', 'Fa♭'].includes(noteLabel(note, false))));
});

test('la correction tient compte de l’altération seulement au niveau avancé', () => {
  const note = makeNote('Fa', 2, 1);
  assert.equal(isAnswerCorrect(note, { name: 'Fa', accidental: 0 }), true);
  assert.equal(isAnswerCorrect(note, { name: 'Fa', accidental: 0 }, true), false);
  assert.equal(isAnswerCorrect(note, { name: 'Fa', accidental: 1 }, true), true);
  assert.equal(isAnswerCorrect(note, { name: 'Sol', accidental: 1 }, true), false);
});

test('les enharmonies sur la même touche de piano sont acceptées', () => {
  const sharp = makeNote('Do', 4, 1);
  const flat = makeNote('Ré', 4, -1);
  assert.equal(midiNumber(sharp), 61);
  assert.equal(midiNumber(flat), 61);
  assert.equal(isSamePitch(sharp, flat), true);
  assert.equal(isSamePitch(sharp, makeNote('Do', 4)), false);
});

test('une session a la longueur demandée et évite les répétitions immédiates', () => {
  const notes = generateSession({ profile: 'bass', level: 'beginner', length: 40, random: () => 0.42 });
  assert.equal(notes.length, 40);
  for (let index = 1; index < notes.length; index += 1) {
    assert.notEqual(noteId(notes[index]), noteId(notes[index - 1]));
  }
});

test('une session ciblée peut privilégier les notes difficiles', () => {
  const pool = [makeNote('Do', 3), makeNote('Ré', 3), makeNote('Mi', 3)];
  const weights = { [noteId(pool[0])]: 20, [noteId(pool[1])]: 0.1, [noteId(pool[2])]: 0.1 };
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const notes = generateSession({ pool, weights, length: 200, random });
  const count = (note) => notes.filter((candidate) => noteId(candidate) === noteId(note)).length;
  assert.ok(count(pool[0]) > count(pool[1]));
  assert.ok(count(pool[0]) > count(pool[2]));
});

test('les repères décrivent les lignes, espaces et débords', () => {
  assert.match(positionDescription(makeNote('Sol', 2)), /1re ligne/);
  assert.match(positionDescription(makeNote('La', 2)), /1er espace/);
  assert.match(positionDescription(makeNote('Mi', 2)), /1re ligne supplémentaire sous/);
  assert.match(positionDescription(makeNote('Do', 4)), /1re ligne supplémentaire au-dessus/);
});

test('le guide couvre le premier Mi grave jusqu’au Do central', () => {
  const notes = getGuideNotes();
  assert.equal(noteLabel(notes[0]), 'Mi2');
  assert.equal(noteLabel(notes.at(-1)), 'Do4');
  assert.equal(notes.length, 13);
});

test('la série quotidienne accepte une journée en cours sans réponse', () => {
  const today = new Date(2025, 4, 15, 12);
  const daily = {
    [dateKey(new Date(2025, 4, 13))]: { answers: 2, correct: 2 },
    [dateKey(new Date(2025, 4, 14))]: { answers: 3, correct: 2 }
  };
  assert.equal(calculateDayStreak(daily, today), 2);
  daily[dateKey(today)] = { answers: 1, correct: 1 };
  assert.equal(calculateDayStreak(daily, today), 3);
});
