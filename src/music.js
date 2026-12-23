export const GAMME_FRANCAISE = ['Do', 'Ré', 'Mi', 'Fa', 'Sol', 'La', 'Si', 'Do'];
export const NOTE_NAMES = GAMME_FRANCAISE.slice(0, -1);

export const PROFILES = {
  bass: {
    id: 'bass',
    label: 'Basse',
    longLabel: 'Basse / contrebasse',
    description: 'Le registre grave, à partir du Mi2 jusqu’à l’aigu de la portée.',
    min: { name: 'Mi', octave: 2, accidental: 0 },
    max: { name: 'La', octave: 3, accidental: 0 },
    rangeLabel: 'Mi2 – La3'
  },
  baritone: {
    id: 'baritone',
    label: 'Baryton',
    longLabel: 'Baryton',
    description: 'Un registre médium, avec davantage de notes aiguës.',
    min: { name: 'Fa', octave: 2, accidental: 0 },
    max: { name: 'Fa', octave: 4, accidental: 0 },
    rangeLabel: 'Fa2 – Fa4'
  }
};

export const LEVELS = {
  beginner: {
    id: 'beginner',
    label: 'Premiers repères',
    shortLabel: 'Débutant',
    description: 'Les notes naturelles sur les lignes et dans les espaces.',
    accidentals: false,
    ledger: false
  },
  intermediate: {
    id: 'intermediate',
    label: 'Registre étendu',
    shortLabel: 'Intermédiaire',
    description: 'Toutes les notes naturelles du registre, lignes supplémentaires comprises.',
    accidentals: false,
    ledger: true
  },
  advanced: {
    id: 'advanced',
    label: 'Altérations',
    shortLabel: 'Avancé',
    description: 'Des dièses et des bémols pour affiner ta lecture.',
    accidentals: true,
    ledger: true
  }
};

const STEP_BY_NAME = Object.fromEntries(NOTE_NAMES.map((name, index) => [name, index]));
const PITCH_CLASS_BY_NAME = [0, 2, 4, 5, 7, 9, 11];
const COMMON_ACCIDENTALS = {
  Do: [0, 1],
  Ré: [-1, 0, 1],
  Mi: [-1, 0],
  Fa: [0, 1],
  Sol: [-1, 0, 1],
  La: [-1, 0, 1],
  Si: [-1, 0]
};

export function makeNote(name, octave, accidental = 0) {
  if (!NOTE_NAMES.includes(name)) throw new Error(`Nom de note inconnu : ${name}`);
  if (!Number.isInteger(octave)) throw new Error(`Octave invalide : ${octave}`);
  if (![-1, 0, 1].includes(accidental)) throw new Error(`Altération invalide : ${accidental}`);
  return { name, octave, accidental };
}

export function isValidNote(note) {
  return Boolean(
    note &&
    NOTE_NAMES.includes(note.name) &&
    Number.isInteger(note.octave) &&
    [-1, 0, 1].includes(note.accidental)
  );
}

export function absoluteStep(note) {
  return note.octave * 7 + STEP_BY_NAME[note.name];
}

export function noteFromAbsoluteStep(step, accidental = 0) {
  const octave = Math.floor(step / 7);
  const name = NOTE_NAMES[((step % 7) + 7) % 7];
  return makeNote(name, octave, accidental);
}

export function noteId(note) {
  return `${note.name}:${note.accidental}:${note.octave}`;
}

export function accidentalSymbol(accidental) {
  if (accidental === 1) return '♯';
  if (accidental === -1) return '♭';
  return '';
}

export function noteLabel(note, includeOctave = true) {
  return `${note.name}${accidentalSymbol(note.accidental)}${includeOctave ? note.octave : ''}`;
}

export function spokenNoteLabel(note) {
  const accidental = note.accidental === 1 ? ' dièse' : note.accidental === -1 ? ' bémol' : '';
  return `${note.name}${accidental} ${note.octave}`;
}

export function midiNumber(note) {
  return (note.octave + 1) * 12 + PITCH_CLASS_BY_NAME[STEP_BY_NAME[note.name]] + note.accidental;
}

export function isSamePitch(a, b) {
  return midiNumber(a) === midiNumber(b);
}

export function frequency(note) {
  return 440 * 2 ** ((midiNumber(note) - 69) / 12);
}

const BLACK_KEY_SPELLINGS = {
  1: { name: 'Do', accidental: 1 },
  3: { name: 'Ré', accidental: 1 },
  6: { name: 'Fa', accidental: 1 },
  8: { name: 'Sol', accidental: 1 },
  10: { name: 'La', accidental: 1 }
};

export function noteFromMidi(midi) {
  if (!Number.isInteger(midi) || midi < 0 || midi > 127) throw new RangeError('Note MIDI invalide');
  const octave = Math.floor(midi / 12) - 1;
  const pitchClass = ((midi % 12) + 12) % 12;
  const naturalName = NOTE_NAMES.find((name) => PITCH_CLASS_BY_NAME[STEP_BY_NAME[name]] === pitchClass);
  if (naturalName) return makeNote(naturalName, octave);
  const spelling = BLACK_KEY_SPELLINGS[pitchClass];
  return makeNote(spelling.name, octave, spelling.accidental);
}

export function getPianoKeyboard(start = makeNote('Mi', 2), end = makeNote('Fa', 4)) {
  const first = midiNumber(start);
  const last = midiNumber(end);
  if (first > last) throw new RangeError('Clavier invalide');
  return Array.from({ length: last - first + 1 }, (_, index) => {
    const midi = first + index;
    const note = noteFromMidi(midi);
    return { note, midi, black: note.accidental !== 0 };
  });
}

export function comparePitch(a, b) {
  return midiNumber(a) - midiNumber(b) || absoluteStep(a) - absoluteStep(b) || a.accidental - b.accidental;
}

const BOTTOM_LINE_STEP = absoluteStep(makeNote('Sol', 2));
const TOP_LINE_STEP = absoluteStep(makeNote('La', 3));

export function staffOffset(note) {
  return absoluteStep(note) - BOTTOM_LINE_STEP;
}

export function isOnLine(note) {
  return ((staffOffset(note) % 2) + 2) % 2 === 0;
}

export function ledgerLineSteps(note) {
  const step = absoluteStep(note);
  const lines = [];
  if (step < BOTTOM_LINE_STEP) {
    for (let current = BOTTOM_LINE_STEP - 2; current >= step; current -= 2) lines.push(current);
  }
  if (step > TOP_LINE_STEP) {
    for (let current = TOP_LINE_STEP + 2; current <= step; current += 2) lines.push(current);
  }
  return lines;
}

function ordinal(number, feminine = true) {
  if (number === 1) return feminine ? '1re' : '1er';
  return `${number}e`;
}

export function positionDescription(note) {
  const offset = staffOffset(note);
  if (offset >= 0 && offset <= 8) {
    if (offset % 2 === 0) {
      const line = offset / 2 + 1;
      return `sur la ${ordinal(line)} ligne en partant du bas`;
    }
    const space = (offset + 1) / 2;
    return `dans le ${ordinal(space, false)} espace en partant du bas`;
  }
  if (offset < 0) {
    if (offset === -1) return 'dans l’espace juste sous la portée';
    const ledgerIndex = Math.floor((-offset) / 2);
    if (offset % 2 === 0) return `sur la ${ordinal(ledgerIndex)} ligne supplémentaire sous la portée`;
    return `dans l’espace sous la ${ordinal(ledgerIndex)} ligne supplémentaire`;
  }
  if (offset === 9) return 'dans l’espace juste au-dessus de la portée';
  const ledgerIndex = Math.floor((offset - 8) / 2);
  if (offset % 2 === 0) return `sur la ${ordinal(ledgerIndex)} ligne supplémentaire au-dessus de la portée`;
  return `dans l’espace au-dessus de la ${ordinal(ledgerIndex)} ligne supplémentaire`;
}

export function staffHint(note) {
  return `Cette note est ${positionDescription(note)}. Lignes du bas vers le haut : Sol, Si, Ré, Fa, La.`;
}

export function getNotePool(profileId = 'bass', levelId = 'beginner') {
  const profile = PROFILES[profileId];
  const level = LEVELS[levelId];
  if (!profile) throw new Error(`Profil inconnu : ${profileId}`);
  if (!level) throw new Error(`Niveau inconnu : ${levelId}`);

  const minMidi = midiNumber(profile.min);
  const maxMidi = midiNumber(profile.max);
  const minStep = absoluteStep(profile.min);
  const maxStep = absoluteStep(profile.max);
  const notes = [];

  for (let step = minStep; step <= maxStep; step += 1) {
    const natural = noteFromAbsoluteStep(step);
    if (levelId === 'beginner' && (step < BOTTOM_LINE_STEP || step > TOP_LINE_STEP)) continue;
    const accidentals = level.accidentals ? COMMON_ACCIDENTALS[natural.name] : [0];
    for (const accidental of accidentals) {
      const note = makeNote(natural.name, natural.octave, accidental);
      const pitch = midiNumber(note);
      if (pitch < minMidi || pitch > maxMidi) continue;
      if (!level.ledger && ledgerLineSteps(note).length > 0) continue;
      notes.push(note);
    }
  }
  return notes;
}

export function isAnswerCorrect(note, answer, requireAccidental = false) {
  if (!note || !answer || note.name !== answer.name) return false;
  return !requireAccidental || note.accidental === answer.accidental;
}

export function generateSession({
  profile = 'bass',
  level = 'beginner',
  length = 10,
  pool,
  weights = {},
  random = Math.random
} = {}) {
  const available = pool?.length ? pool : getNotePool(profile, level);
  if (!available.length) throw new Error('Aucune note disponible pour cette session.');
  const count = Math.max(1, Math.floor(length));
  const notes = [];
  let previous = null;

  for (let index = 0; index < count; index += 1) {
    let candidates = available.filter((note) => !previous || noteId(note) !== noteId(previous));
    if (!candidates.length) candidates = available;
    const varied = candidates.filter((note) => !previous || note.name !== previous.name);
    if (varied.length && available.length > 1) candidates = varied;
    const totalWeight = candidates.reduce((sum, note) => sum + Math.max(0.1, weights[noteId(note)] ?? 1), 0);
    let ticket = random() * totalWeight;
    let selected = candidates[candidates.length - 1];
    for (const note of candidates) {
      ticket -= Math.max(0.1, weights[noteId(note)] ?? 1);
      if (ticket <= 0) {
        selected = note;
        break;
      }
    }
    notes.push({ ...selected });
    previous = selected;
  }
  return notes;
}

export function dateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function calculateDayStreak(daily, today = new Date()) {
  const cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (!daily[dateKey(cursor)]?.answers) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (daily[dateKey(cursor)]?.answers > 0) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function getStaffReferenceNotes() {
  return {
    lines: [makeNote('Sol', 2), makeNote('Si', 2), makeNote('Ré', 3), makeNote('Fa', 3), makeNote('La', 3)],
    spaces: [makeNote('La', 2), makeNote('Do', 3), makeNote('Mi', 3), makeNote('Sol', 3)]
  };
}

export function getGuideNotes() {
  const notes = [];
  for (let step = absoluteStep(makeNote('Mi', 2)); step <= absoluteStep(makeNote('Do', 4)); step += 1) {
    notes.push(noteFromAbsoluteStep(step));
  }
  return notes;
}
