import {
  GAMME_FRANCAISE,
  NOTE_NAMES,
  PROFILES,
  LEVELS,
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
  isValidNote,
  ledgerLineSteps,
  makeNote,
  midiNumber,
  noteFromMidi,
  noteId,
  noteLabel,
  positionDescription,
  spokenNoteLabel,
  staffHint,
  staffOffset
} from './music.js';
import { renderBassClef } from './clef.js';
import { createAudioEngine } from './audio.js';

const STORAGE_KEY = 'facile.bass-clef.v1';
const BOTTOM_LINE_STEP = absoluteStep(makeNote('Sol', 2));
const MINIMUM_MIDI = midiNumber(makeNote('Mi', 2));
const DEFAULT_SETTINGS = { profile: 'bass', level: 'beginner', length: 10, dailyGoal: 20, sound: true };
const VIEW_TITLES = {
  training: 'Bonjour, prêt à lire ?',
  progress: 'Ta progression',
  guide: 'Le guide de la clé de Fa'
};
const GAMME_FRANCAISE_LABEL = GAMME_FRANCAISE.map((name) => name.toLocaleLowerCase('fr-FR')).join(' – ');

const $ = (selector) => document.querySelector(selector);
const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="#icon-${name}"/></svg>`;
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#039;'
})[character]);

function freshStats() {
  return { total: 0, correct: 0, answerStreak: 0, bestAnswerStreak: 0, daily: {}, notes: {} };
}

function loadPersisted() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    return value && typeof value === 'object' ? value : {};
  } catch {
    return {};
  }
}

function normalizeSettings(saved = {}) {
  return {
    profile: Object.hasOwn(PROFILES, saved.profile) ? saved.profile : DEFAULT_SETTINGS.profile,
    level: Object.hasOwn(LEVELS, saved.level) ? saved.level : DEFAULT_SETTINGS.level,
    length: [5, 10, 20].includes(Number(saved.length)) ? Number(saved.length) : DEFAULT_SETTINGS.length,
    dailyGoal: [10, 20, 30, 50].includes(Number(saved.dailyGoal)) ? Number(saved.dailyGoal) : DEFAULT_SETTINGS.dailyGoal,
    sound: typeof saved.sound === 'boolean' ? saved.sound : DEFAULT_SETTINGS.sound
  };
}

function normalizeStats(saved = {}) {
  const clean = freshStats();
  clean.total = Math.max(0, Number(saved.total) || 0);
  clean.correct = Math.min(clean.total, Math.max(0, Number(saved.correct) || 0));
  clean.answerStreak = Math.max(0, Number(saved.answerStreak) || 0);
  clean.bestAnswerStreak = Math.max(clean.answerStreak, Number(saved.bestAnswerStreak) || 0);
  for (const [key, value] of Object.entries(saved.daily || {})) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !value || typeof value !== 'object') continue;
    const answers = Math.max(0, Number(value.answers) || 0);
    clean.daily[key] = { answers, correct: Math.min(answers, Math.max(0, Number(value.correct) || 0)) };
  }
  for (const [key, value] of Object.entries(saved.notes || {})) {
    if (!value || !isValidNote(value.note)) continue;
    const seen = Math.max(0, Number(value.seen) || 0);
    if (!seen) continue;
    clean.notes[key] = {
      note: { ...value.note },
      seen,
      correct: Math.min(seen, Math.max(0, Number(value.correct) || 0)),
      lastSeen: typeof value.lastSeen === 'string' ? value.lastSeen : ''
    };
  }
  return clean;
}

const persisted = loadPersisted();
let settings = normalizeSettings(persisted.settings || {});
let stats = normalizeStats(persisted.stats || {});
let session = null;
let currentView = 'training';
let selectedGuideNote = null;
let guideLabels = true;
let audioUnlocked = false;
let audioPromptShown = false;
const audioEngine = createAudioEngine(() => {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) throw new Error('AUDIO_UNAVAILABLE');
  return new AudioContextClass();
});
let toastTimer = null;
let storageWarningShown = false;

const elements = {
  exerciseContent: $('#exercise-content'),
  exerciseTitle: $('#exercise-title'),
  exerciseBadge: $('#exercise-badge'),
  sessionCounter: $('#session-counter'),
  sessionProgress: $('#session-progress'),
  sessionScore: $('#session-score'),
  progressContent: $('#progress-content'),
  guideStaff: $('#guide-staff'),
  guideDetail: $('#guide-note-detail'),
  guideLabelsButton: $('#guide-labels-button'),
  frenchScale: $('#french-scale'),
  linesReference: $('#lines-reference'),
  spacesReference: $('#spaces-reference'),
  ledgerReference: $('#ledger-reference'),
  settingsDialog: $('#settings-dialog'),
  settingsForm: $('#settings-form'),
  toast: $('#toast')
};

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ settings, stats }));
  } catch {
    if (!storageWarningShown) {
      storageWarningShown = true;
      showToast('La sauvegarde locale est indisponible. Ta progression ne sera pas conservée.');
    }
  }
}

function showToast(message) {
  clearTimeout(toastTimer);
  elements.toast.textContent = message;
  elements.toast.classList.add('show');
  toastTimer = setTimeout(() => elements.toast.classList.remove('show'), 3200);
}

function currentNote() {
  return session?.notes[session.index] || null;
}

function accuracy(correct, total) {
  return total ? Math.round((correct / total) * 100) : 0;
}

function plural(count, singular, pluralForm = `${singular}s`) {
  return count > 1 ? pluralForm : singular;
}

function staffY(step, top = 48, spacing = 18) {
  const bottom = top + spacing * 4;
  return bottom - (step - BOTTOM_LINE_STEP) * (spacing / 2);
}

function renderStaff(note, status = '') {
  const top = 48;
  const spacing = 18;
  const bottom = top + spacing * 4;
  const left = 64;
  const right = 636;
  const noteX = 410;
  const y = staffY(absoluteStep(note), top, spacing);
  const lines = Array.from({ length: 5 }, (_, index) => {
    const lineY = top + index * spacing;
    return `<line class="staff-line" x1="${left}" y1="${lineY}" x2="${right}" y2="${lineY}"/>`;
  }).join('');
  const ledger = ledgerLineSteps(note).map((step) => {
    const ledgerY = staffY(step, top, spacing);
    return `<line class="ledger-line" x1="${noteX - 27}" y1="${ledgerY}" x2="${noteX + 27}" y2="${ledgerY}"/>`;
  }).join('');
  const accidental = note.accidental
    ? `<text class="note-accidental" x="${noteX - 39}" y="${y + 10}">${note.accidental === 1 ? '♯' : '♭'}</text>`
    : '';
  const pulse = status ? '' : `<circle class="note-pulse" cx="${noteX}" cy="${y}" r="25"/>`;
  const label = status
    ? `${spokenNoteLabel(note)}, ${positionDescription(note)}`
    : 'Note à identifier sur une portée en clé de Fa';
  return `<svg class="staff-svg" viewBox="0 0 700 220" role="img" aria-label="${escapeHtml(label)}">
    ${lines}
    <line class="staff-barline" x1="${right}" y1="${top}" x2="${right}" y2="${bottom}"/>
    ${renderBassClef(82, top + spacing, spacing)}
    ${ledger}
    <g class="note-group ${status}">
      ${pulse}
      ${accidental}
      <ellipse class="note-head" cx="${noteX}" cy="${y}" rx="12" ry="8.5" transform="rotate(-18 ${noteX} ${y})"/>
    </g>
  </svg>`;
}

function answerClass(name) {
  if (!session.answered) return '';
  const lastAnswer = session.answers.at(-1);
  const selected = session.selected;
  if (selected?.name === name && !lastAnswer.correct) return 'wrong';
  if (name === currentNote().name) return 'correct';
  return '';
}

function renderAnswerButtons(note) {
  const lastAnswer = session.answers.at(-1);
  return `<div class="answer-grid" role="group" aria-label="Choisis le nom de la note">
    ${NOTE_NAMES.map((name, index) => {
      const stateClass = answerClass(name);
      const mark = stateClass === 'correct'
        ? `<span class="answer-mark">${icon('check')}</span>`
        : stateClass === 'wrong' ? `<span class="answer-mark">${icon('close')}</span>` : '';
      return `<button class="answer-button ${stateClass}" data-action="answer" data-note="${name}" ${session.answered ? 'disabled' : ''} aria-label="${name}, touche ${index + 1}">
        <span class="answer-key">${index + 1}</span><span class="answer-name">${name}</span>${mark}
      </button>`;
    }).join('')}
  </div>${session.answered && !lastAnswer.correct && settings.level === 'advanced' ? `<p class="action-note accidental-reminder">N’oublie pas l’altération : la réponse attendue est <strong>${escapeHtml(noteLabel(note))}</strong>.</p>` : ''}`;
}

function renderAccidentalPicker() {
  if (settings.level !== 'advanced') return '';
  const choices = [
    { value: -1, label: 'Bémol', symbol: '♭', key: '0' },
    { value: 0, label: 'Naturel', symbol: '♮', key: '8' },
    { value: 1, label: 'Dièse', symbol: '♯', key: '9' }
  ];
  return `<div class="accidental-picker"><span>Altération</span><div class="accidental-options" role="group" aria-label="Choisis l’altération">
    ${choices.map((choice) => `<button class="accidental-button ${session.accidental === choice.value ? 'active' : ''}" data-action="accidental" data-value="${choice.value}" ${session.answered ? 'disabled' : ''} aria-pressed="${session.accidental === choice.value}">${choice.label}<b>${choice.symbol}</b><kbd>${choice.key}</kbd></button>`).join('')}
  </div></div>`;
}

function renderFeedback(note) {
  if (!session.answered) {
    return `<div class="exercise-actions"><span class="action-note">Précision d’abord, vitesse ensuite.</span><span class="action-note">Utilise les touches 1 à 7 pour répondre.</span></div>`;
  }
  const answer = session.answers.at(-1);
  const last = session.index === session.notes.length - 1;
  return `<div class="feedback ${answer.correct ? 'success' : 'error'}" role="status">
    <span class="feedback-icon">${icon(answer.correct ? 'check' : 'close')}</span>
    <div class="feedback-copy"><strong>${answer.correct ? 'Bien lu !' : 'Pas tout à fait.'}</strong><p>${answer.correct ? `<b>${escapeHtml(noteLabel(note))}</b> — ${escapeHtml(positionDescription(note))}.` : `La bonne réponse était <b>${escapeHtml(noteLabel(note))}</b>. La note est ${escapeHtml(positionDescription(note))}.`}</p></div>
    <button class="button" data-action="next">${last ? 'Voir le résultat' : 'Note suivante'} ${icon('arrow')}</button>
  </div>`;
}

function renderSummary() {
  const total = session.notes.length;
  const correct = session.answers.filter((answer) => answer.correct).length;
  const score = accuracy(correct, total);
  const averageMs = session.answers.reduce((sum, answer) => sum + answer.responseTime, 0) / Math.max(1, session.answers.length);
  const mistakes = [...new Map(session.answers.filter((answer) => !answer.correct).map((answer) => [noteId(answer.note), answer.note])).values()];
  const title = score >= 90 ? 'Lecture assurée !' : score >= 70 ? 'Bien joué !' : 'Chaque note compte.';
  const message = score >= 90
    ? 'Tu identifies les notes avec beaucoup de précision. Augmente le niveau ou le registre pour continuer.'
    : score >= 70
      ? 'Ta lecture progresse. Reprends les notes manquées pour transformer les hésitations en réflexes.'
      : 'Prends le temps d’utiliser le guide et les indices. La régularité compte plus que la vitesse.';
  elements.exerciseTitle.textContent = 'Session terminée';
  elements.sessionCounter.textContent = `${total} notes travaillées`;
  elements.sessionProgress.style.width = '100%';
  elements.sessionScore.textContent = `${correct} / ${total}`;
  elements.exerciseContent.innerHTML = `<div class="summary">
    <div class="summary-hero"><span class="summary-ring">${icon('trophy')}</span><h3>${title}</h3><p>${message}</p></div>
    <div class="summary-stats"><div><strong>${score} %</strong><span>Précision</span></div><div><strong>${correct} / ${total}</strong><span>Bonnes réponses</span></div><div><strong>${(averageMs / 1000).toFixed(1)} s</strong><span>Temps moyen</span></div></div>
    ${mistakes.length ? `<div class="summary-errors"><strong>Notes à revoir</strong><div class="error-note-list">${mistakes.map((note) => `<span class="error-note-chip">${escapeHtml(noteLabel(note))}<small>${escapeHtml(positionDescription(note))}</small></span>`).join('')}</div></div>` : ''}
    <div class="summary-actions"><button class="button button-primary" data-action="restart">${icon('refresh')} Nouvelle session</button>${mistakes.length ? `<button class="button button-secondary" data-action="review-mistakes">Revoir mes erreurs</button>` : ''}<button class="button button-ghost" data-view="guide">Ouvrir le guide</button></div>
  </div>`;
}

function renderPianoKeyboard(activeNote) {
  const keys = getPianoKeyboard();
  const whiteKeys = keys.filter((key) => !key.black);
  const activeMidi = midiNumber(activeNote);
  const whiteWidth = 100 / whiteKeys.length;
  const whiteHtml = whiteKeys.map(({ note, midi }) => {
    const current = midi === activeMidi;
    return `<button type="button" class="piano-key piano-white${current ? ' is-current' : ''}" data-action="play-key" data-midi="${midi}" aria-label="Écouter ${escapeHtml(spokenNoteLabel(note))}" aria-pressed="${current}"><span>${escapeHtml(note.name)}</span><small>${note.octave}</small></button>`;
  }).join('');
  const blackHtml = keys.filter((key) => key.black).map(({ note, midi }) => {
    const current = midi === activeMidi;
    const whiteBefore = whiteKeys.filter((key) => key.midi < midi).length;
    const left = Number((whiteBefore * whiteWidth).toFixed(3));
    const width = Number((whiteWidth * 0.62).toFixed(3));
    return `<button type="button" class="piano-key piano-black${current ? ' is-current' : ''}" style="left:${left}%;width:${width}%" data-action="play-key" data-midi="${midi}" aria-label="Écouter ${escapeHtml(spokenNoteLabel(note))}" aria-pressed="${current}"></button>`;
  }).join('');
  return `<div class="piano-scroll"><div class="piano-keyboard"><div class="piano-white-keys" style="grid-template-columns:repeat(${whiteKeys.length},1fr)">${whiteHtml}</div>${blackHtml}</div></div>`;
}

function renderExercise() {
  const profile = PROFILES[settings.profile];
  const level = LEVELS[settings.level];
  elements.exerciseBadge.textContent = `${profile.label} · ${level.shortLabel}`;
  if (!session) return;
  if (session.finished) {
    renderSummary();
    updateSessionStats();
    return;
  }

  const note = currentNote();
  const total = session.notes.length;
  const correct = session.answers.filter((answer) => answer.correct).length;
  const lastAnswer = session.answers.at(-1);
  const status = session.answered ? (lastAnswer.correct ? 'correct' : 'wrong') : '';
  elements.exerciseTitle.textContent = 'Trouve la note';
  elements.sessionCounter.textContent = `Note ${session.index + 1} sur ${total}`;
  elements.sessionProgress.style.width = `${((session.index + (session.answered ? 1 : 0)) / total) * 100}%`;
  elements.sessionScore.textContent = `${correct} ${plural(correct, 'bonne réponse', 'bonnes réponses')}`;
  const pianoPanel = session.answered ? `<section class="piano-panel" aria-label="Clavier de piano"><div class="piano-panel-heading"><span>Clavier · Mi2 – Fa4</span><span>Fréquences réelles · timbre grand piano synthétisé</span></div>${renderPianoKeyboard(note)}</section>` : '';
  elements.exerciseContent.innerHTML = `
    <div class="staff-stage">
      <div class="staff-toolbar"><span class="staff-caption">Clé de Fa · ${escapeHtml(profile.longLabel)}</span><button class="listen-button" data-action="listen">${icon('volume')} Écouter <kbd>L</kbd></button></div>
      <div class="staff-wrap">${renderStaff(note, status)}</div>
      <div class="staff-bottom"><span>Do4 = do central</span><button class="hint-button" data-action="hint" ${session.answered ? 'disabled' : ''}>${icon('bulb')} Indice <kbd>H</kbd></button></div>
      ${session.hint ? `<div class="hint-box">${icon('bulb')}<span>${escapeHtml(staffHint(note))}</span></div>` : ''}
    </div>
    ${pianoPanel}
    <div class="question-row"><div class="question-copy"><h3>Quelle est cette note ?</h3><p>${settings.level === 'advanced' ? 'Choisis son nom et son altération en français.' : 'Choisis son nom dans la nomenclature française.'}</p></div><span class="key-hint">Touches 1 à 7</span></div>
    ${renderAccidentalPicker()}
    ${renderAnswerButtons(note)}
    ${renderFeedback(note)}`;
  updateSessionStats();
}

function updateSessionStats() {
  const answers = session?.answers || [];
  const correct = answers.filter((answer) => answer.correct).length;
  const value = answers.length ? accuracy(correct, answers.length) : null;
  $('#accuracy-ring').style.setProperty('--ring-value', `${(value || 0) * 3.6}deg`);
  $('#session-accuracy').textContent = value === null ? '—' : `${value} %`;
  $('#answer-streak').textContent = stats.answerStreak;
  $('#best-streak').textContent = stats.bestAnswerStreak;
  if (!answers.length) {
    $('#session-feedback').textContent = 'À toi de jouer';
    $('#session-feedback-detail').textContent = 'Ta précision apparaîtra après la première note.';
    return;
  }
  const last = answers.at(-1);
  $('#session-feedback').textContent = last.correct ? 'Bien lu !' : 'À retravailler';
  $('#session-feedback-detail').textContent = last.correct
    ? `${noteLabel(last.note)} identifiée. Garde ce rythme.`
    : `La bonne réponse était ${noteLabel(last.note)}.`;
}

function recordAnswer(note, correct) {
  stats.total += 1;
  if (correct) {
    stats.correct += 1;
    stats.answerStreak += 1;
    stats.bestAnswerStreak = Math.max(stats.bestAnswerStreak, stats.answerStreak);
  } else {
    stats.answerStreak = 0;
  }
  const today = dateKey();
  const day = stats.daily[today] || { answers: 0, correct: 0 };
  day.answers += 1;
  if (correct) day.correct += 1;
  stats.daily[today] = day;
  const id = noteId(note);
  const noteStat = stats.notes[id] || { note: { ...note }, seen: 0, correct: 0, lastSeen: '' };
  noteStat.seen += 1;
  if (correct) noteStat.correct += 1;
  noteStat.lastSeen = new Date().toISOString();
  stats.notes[id] = noteStat;
  saveState();
}

function submitAnswer(name) {
  if (!session || session.finished || session.answered || !NOTE_NAMES.includes(name)) return;
  void unlockAudio();
  const note = currentNote();
  const answer = { name, accidental: settings.level === 'advanced' ? session.accidental : 0 };
  const correct = isAnswerCorrect(note, answer, LEVELS[settings.level].accidentals);
  session.answered = true;
  session.selected = answer;
  session.answers.push({
    note: { ...note },
    answer,
    correct,
    hintUsed: session.hint,
    responseTime: Math.max(0, Date.now() - session.noteStartedAt)
  });
  recordAnswer(note, correct);
  playFeedback(correct);
  renderAll();
}

function nextNote() {
  if (!session?.answered || session.finished) return;
  if (session.index >= session.notes.length - 1) {
    session.finished = true;
    renderAll();
    return;
  }
  session.index += 1;
  session.answered = false;
  session.selected = null;
  session.accidental = 0;
  session.hint = false;
  session.noteStartedAt = Date.now();
  renderAll();
  requestAutoPlay();
}

function startSession(pool = null, weights = {}) {
  const customPool = pool?.length ? pool.filter((note) => midiNumber(note) >= MINIMUM_MIDI) : null;
  const notes = generateSession({
    profile: settings.profile,
    level: settings.level,
    length: settings.length,
    pool: customPool?.length ? customPool : undefined,
    weights
  });
  session = {
    notes,
    index: 0,
    answers: [],
    answered: false,
    selected: null,
    accidental: 0,
    hint: false,
    finished: false,
    startedAt: Date.now(),
    noteStartedAt: Date.now(),
    custom: Boolean(customPool?.length)
  };
  currentView = 'training';
  renderAll();
  requestAutoPlay();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function startWeakSession() {
  const weak = Object.values(stats.notes)
    .map((entry) => ({ ...entry, accuracy: accuracy(entry.correct, entry.seen) }))
    .filter((entry) => entry.accuracy < 80)
    .sort((a, b) => a.accuracy - b.accuracy || b.seen - a.seen)
    .slice(0, 8);
  if (!weak.length) {
    showToast('Aucune difficulté récurrente pour le moment. Continue ton entraînement !');
    return;
  }
  const weights = Object.fromEntries(weak.map((entry) => [noteId(entry.note), 3 + (100 - entry.accuracy) / 20]));
  startSession(weak.map((entry) => entry.note), weights);
  showToast(`Session ciblée : ${weak.length} ${plural(weak.length, 'note à retravailler', 'notes à retravailler')}.`);
}

function reviewMistakes() {
  if (!session) return;
  const mistakes = [...new Map(session.answers.filter((answer) => !answer.correct).map((answer) => [noteId(answer.note), answer.note])).values()];
  if (!mistakes.length) return;
  const weights = Object.fromEntries(mistakes.map((note) => [noteId(note), 4]));
  startSession(mistakes, weights);
}

function renderHeader() {
  const now = new Date();
  const formattedDate = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).format(now);
  $('#today-label').textContent = formattedDate.charAt(0).toUpperCase() + formattedDate.slice(1);
  $('#page-title').textContent = VIEW_TITLES[currentView];
  document.title = `${VIEW_TITLES[currentView]} — Fa·cile`;
  const dayStreak = calculateDayStreak(stats.daily);
  $('#day-streak').textContent = dayStreak;
  $('#day-streak-label').textContent = plural(dayStreak, 'jour');
  const soundButton = $('#sound-button');
  soundButton.innerHTML = icon(settings.sound ? 'volume' : 'volume-off');
  soundButton.setAttribute('aria-pressed', String(settings.sound));
  soundButton.setAttribute('aria-label', settings.sound ? 'Couper les sons' : 'Activer les sons');
  $('#sidebar-profile').textContent = PROFILES[settings.profile].label;
  $('#sidebar-level').textContent = LEVELS[settings.level].label;
  $('#profile-avatar').textContent = '𝄢';
  const today = stats.daily[dateKey()] || { answers: 0, correct: 0 };
  const remaining = Math.max(0, settings.dailyGoal - today.answers);
  $('#sidebar-goal-value').textContent = `${today.answers} / ${settings.dailyGoal} notes`;
  $('#sidebar-goal-bar').style.width = `${Math.min(100, (today.answers / settings.dailyGoal) * 100)}%`;
  $('#sidebar-goal-message').textContent = remaining
    ? `Encore ${remaining} ${plural(remaining, 'note')} pour atteindre ton objectif.`
    : 'Objectif atteint, bravo ! Continue si tu le souhaites.';
}

function updateNavigation() {
  document.querySelectorAll('[data-view]').forEach((button) => {
    if (button.classList.contains('nav-item')) button.classList.toggle('active', button.dataset.view === currentView);
  });
  for (const view of Object.keys(VIEW_TITLES)) {
    $(`#view-${view}`).hidden = view !== currentView;
  }
}

function weakEntries() {
  return Object.values(stats.notes)
    .map((entry) => ({ ...entry, accuracy: accuracy(entry.correct, entry.seen) }))
    .filter((entry) => entry.accuracy < 80)
    .sort((a, b) => a.accuracy - b.accuracy || b.seen - a.seen);
}

function renderProgress() {
  const globalAccuracy = stats.total ? accuracy(stats.correct, stats.total) : null;
  const dayStreak = calculateDayStreak(stats.daily);
  const weak = weakEntries();
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setHours(12, 0, 0, 0);
    date.setDate(date.getDate() - (6 - index));
    const key = dateKey(date);
    return {
      key,
      date,
      answers: stats.daily[key]?.answers || 0,
      label: new Intl.DateTimeFormat('fr-FR', { weekday: 'short' }).format(date).replace('.', ''),
      today: key === dateKey()
    };
  });
  const maxAnswers = Math.max(1, ...days.map((day) => day.answers));
  const mastered = Object.values(stats.notes).sort((a, b) => (b.lastSeen || '').localeCompare(a.lastSeen || ''));

  elements.progressContent.innerHTML = `
    <div class="progress-header"><div><p class="section-kicker">Ton carnet de bord</p><h2>Chaque réponse fait progression</h2><p>Tes statistiques sont enregistrées uniquement sur cet appareil.</p></div><button class="button button-primary" data-action="restart">${icon('play')} Nouvelle session</button></div>
    <div class="stats-grid">
      <article class="card stat-card"><span class="stat-card-icon">${icon('note')}</span><div><strong class="stat-value">${stats.total}</strong><span class="stat-label">Notes travaillées</span></div></article>
      <article class="card stat-card"><span class="stat-card-icon green">${icon('target')}</span><div><strong class="stat-value">${globalAccuracy === null ? '—' : `${globalAccuracy} %`}</strong><span class="stat-label">Précision globale</span></div></article>
      <article class="card stat-card"><span class="stat-card-icon orange">${icon('flame')}</span><div><strong class="stat-value">${stats.bestAnswerStreak}</strong><span class="stat-label">Record de bonnes réponses</span></div></article>
      <article class="card stat-card"><span class="stat-card-icon amber">${icon('calendar')}</span><div><strong class="stat-value">${dayStreak} ${plural(dayStreak, 'jour')}</strong><span class="stat-label">Série régulière</span></div></article>
    </div>
    <div class="progress-grid">
      <article class="card chart-card"><div class="card-heading"><div><h3>Les 7 derniers jours</h3><p class="card-subtitle">Nombre de notes identifiées par jour</p></div>${icon('progress')}</div><div class="bar-chart">${days.map((day) => `<div class="chart-column ${day.today ? 'today' : ''}" aria-label="${day.answers} réponses ${day.label}"><span class="bar-value">${day.answers}</span><div class="bar-wrapper"><span class="bar" style="height:${day.answers ? Math.max(8, Math.round((day.answers / maxAnswers) * 100)) : 4}%"></span></div><span class="chart-label">${day.label}</span></div>`).join('')}</div></article>
      <article class="card weak-card"><div class="card-heading"><div><h3>Notes à retravailler</h3><p class="card-subtitle">Précision inférieure à 80 %</p></div>${icon('target')}</div>
        ${weak.length ? `<div class="weak-list">${weak.slice(0, 5).map((entry) => `<div class="weak-item"><span class="weak-note">${escapeHtml(noteLabel(entry.note, false))}</span><div class="weak-meta"><strong>${escapeHtml(noteLabel(entry.note))}</strong><small>${entry.seen} ${plural(entry.seen, 'rencontre')} · ${escapeHtml(positionDescription(entry.note))}</small></div><span class="weak-accuracy">${entry.accuracy} %</span></div>`).join('')}</div><button class="button button-primary" data-action="weak-session">${icon('target')} Cibler mes difficultés</button>` : `<div class="empty-state"><span class="soft-icon">${icon(stats.total ? 'check' : 'progress')}</span><strong>${stats.total ? 'Aucune difficulté récurrente' : 'Pas encore de statistiques'}</strong><p>${stats.total ? 'Continue ainsi. Les notes qui te posent problème apparaîtront ici.' : 'Termine quelques notes pour découvrir tes points forts et tes difficultés.'}</p><button class="button button-secondary" data-action="restart">Commencer</button></div>`}
      </article>
    </div>
    <article class="card mastery-card"><div class="card-heading"><div><h3>Le détail par note</h3><p class="card-subtitle">Ta précision sur chaque note déjà rencontrée</p></div><span class="reference-tag">${mastered.length} ${plural(mastered.length, 'note suivie', 'notes suivies')}</span></div>
      ${mastered.length ? `<div class="mastery-list">${mastered.slice(0, 10).map((entry) => {
        const value = accuracy(entry.correct, entry.seen);
        return `<div class="mastery-row"><strong>${escapeHtml(noteLabel(entry.note))}</strong><div class="mastery-track"><span style="width:${value}%;background:${value >= 80 ? 'var(--success)' : value >= 50 ? 'var(--amber)' : 'var(--danger)'}"></span></div><span>${entry.correct} / ${entry.seen} justes</span><span>${value} %</span></div>`;
      }).join('')}</div>` : `<div class="empty-state"><span class="soft-icon">${icon('note')}</span><strong>Ton détail apparaîtra ici</strong><p>Chaque note rencontrée aura sa propre précision.</p></div>`}
    </article>`;
}

function renderGuideStaff() {
  const notes = getGuideNotes();
  const top = 50;
  const spacing = 18;
  const bottom = top + spacing * 4;
  const left = 48;
  const right = 712;
  const lines = Array.from({ length: 5 }, (_, index) => {
    const y = top + index * spacing;
    return `<line class="staff-line" x1="${left}" y1="${y}" x2="${right}" y2="${y}"/>`;
  }).join('');
  const noteGroups = notes.map((note, index) => {
    const x = 150 + index * 43;
    const y = staffY(absoluteStep(note), top, spacing);
    const selected = selectedGuideNote && noteId(selectedGuideNote) === noteId(note);
    const ledger = ledgerLineSteps(note).map((step) => {
      const ledgerY = staffY(step, top, spacing);
      return `<line class="ledger-line" x1="${x - 15}" y1="${ledgerY}" x2="${x + 15}" y2="${ledgerY}"/>`;
    }).join('');
    return `<g class="guide-note ${selected ? 'selected' : ''}" data-guide-note="${escapeHtml(noteId(note))}" tabindex="0" role="button" aria-label="${escapeHtml(spokenNoteLabel(note))}">
      <title>${escapeHtml(noteLabel(note))}</title>${ledger}<circle class="note-halo" cx="${x}" cy="${y}" r="16"/><ellipse class="note-head" cx="${x}" cy="${y}" rx="10" ry="7" transform="rotate(-18 ${x} ${y})"/>
      ${guideLabels ? `<text class="guide-note-label" x="${x}" y="202">${escapeHtml(noteLabel(note, false))}</text>` : ''}
    </g>`;
  }).join('');
  return `<svg class="guide-svg" viewBox="0 0 760 225" role="group" aria-label="Notes de Mi2 à Do4 sur la clé de Fa">${lines}<line class="staff-barline" x1="${right}" y1="${top}" x2="${right}" y2="${bottom}"/>${renderBassClef(52, top + spacing, spacing)}${noteGroups}</svg>`;
}

function renderReferenceList(notes, type) {
  return notes.map((note, index) => `<button class="reference-item" data-guide-note="${escapeHtml(noteId(note))}"><span class="reference-position">${index + 1}</span><span class="reference-note">${escapeHtml(noteLabel(note))}</span><small>${type === 'line' ? 'Ligne' : 'Espace'} ${index + 1}</small>${icon('volume')}</button>`).join('');
}

function renderGuide() {
  elements.frenchScale.textContent = GAMME_FRANCAISE_LABEL;
  elements.guideLabelsButton.textContent = guideLabels ? 'Masquer les noms' : 'Afficher les noms';
  elements.guideStaff.innerHTML = renderGuideStaff();
  if (selectedGuideNote && isValidNote(selectedGuideNote)) {
    elements.guideDetail.innerHTML = `<div class="guide-detail-content"><span class="guide-detail-icon">${escapeHtml(noteLabel(selectedGuideNote, false))}</span><div class="guide-detail-main"><strong>${escapeHtml(noteLabel(selectedGuideNote))}</strong><p>La note est ${escapeHtml(positionDescription(selectedGuideNote))}.</p></div><div class="guide-detail-actions"><span class="guide-frequency">${frequency(selectedGuideNote).toFixed(1)} Hz</span><button class="button button-secondary" data-action="listen-guide">${icon('volume')} Écouter</button></div></div>`;
  } else {
    elements.guideDetail.innerHTML = `<div class="guide-detail-empty">${icon('bulb')}<span>Sélectionne une note sur la portée ou dans les repères ci-dessous.</span></div>`;
  }
  const reference = getStaffReferenceNotes();
  elements.linesReference.innerHTML = renderReferenceList(reference.lines, 'line');
  elements.spacesReference.innerHTML = renderReferenceList(reference.spaces, 'space');
  const ledgerNotes = [
    { note: makeNote('Mi', 2), label: '1re ligne sous' },
    { note: makeNote('Do', 2), label: '2e ligne sous' },
    { note: makeNote('Do', 4), label: 'Do central' },
    { note: makeNote('Mi', 4), label: '2e ligne dessus' }
  ];
  elements.ledgerReference.innerHTML = ledgerNotes.map(({ note, label }) => `<button class="ledger-chip" data-guide-note="${escapeHtml(noteId(note))}"><strong>${escapeHtml(noteLabel(note))}</strong><small>${label}</small></button>`).join('');
}

function renderAll() {
  updateNavigation();
  renderHeader();
  renderExercise();
  renderProgress();
  renderGuide();
}

function setView(view) {
  if (!VIEW_TITLES[view]) return;
  currentView = view;
  renderAll();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function selectGuideNote(id) {
  const reference = getStaffReferenceNotes();
  const notes = [...getGuideNotes(), ...reference.lines, ...reference.spaces, makeNote('Do', 2), makeNote('Mi', 4)];
  const note = notes.find((candidate) => noteId(candidate) === id);
  if (!note) return;
  selectedGuideNote = { ...note };
  renderGuide();
  void playNote(note);
}

function playTone(value, duration = 0.5, volume = 0.1, delay = 0, type = 'sine') {
  return audioEngine.playTone(value, duration, volume, delay, type);
}

function audioErrorMessage(error) {
  if (error.code === 'NOTE_TOO_LOW') return 'Les fréquences réelles commencent au Mi2. Choisis une note de ce registre ou plus aiguë.';
  if (error.code === 'AUDIO_BLOCKED') {
    return 'Le son est bloqué par le navigateur. Sur iPhone, désactive le mode Silence, augmente le volume, puis réessaie.';
  }
  if (error.code === 'AUDIO_UNAVAILABLE') return 'La lecture audio n’est pas disponible dans ce navigateur.';
  return 'La lecture audio a échoué. Touche à nouveau « Écouter » pour réessayer.';
}

async function unlockAudio(showErrors = false) {
  if (audioUnlocked) return true;
  try {
    await audioEngine.unlock();
    audioUnlocked = true;
    return true;
  } catch (error) {
    if (showErrors) showToast(audioErrorMessage(error));
    return false;
  }
}

function highlightPlayedKey(note) {
  document.querySelectorAll('.piano-key.is-playing').forEach((key) => key.classList.remove('is-playing'));
  const key = document.querySelector(`.piano-key[data-midi="${midiNumber(note)}"]`);
  if (!key) return;
  key.classList.add('is-playing');
  setTimeout(() => key.classList.remove('is-playing'), 1400);
}

async function playNote(note, { automatic = false } = {}) {
  if (!settings.sound) {
    if (!automatic) showToast('Active les sons avec le bouton en haut à droite pour écouter les notes.');
    return;
  }
  try {
    await audioEngine.playNote(frequency(note));
    audioUnlocked = true;
    highlightPlayedKey(note);
    if (!automatic) showToast(`${noteLabel(note)} : lecture piano à la fréquence réelle. Si besoin, désactive le mode Silence et augmente le volume.`);
  } catch (error) {
    if (automatic && !audioUnlocked) {
      if (!audioPromptShown) {
        audioPromptShown = true;
        showToast('Touche « Écouter » pour activer le son. Ensuite, chaque nouvelle note sera lue automatiquement.');
      }
      return;
    }
    showToast(audioErrorMessage(error));
  }
}

function requestAutoPlay() {
  const note = currentNote();
  if (!note || !settings.sound || (!audioUnlocked && audioPromptShown)) return;
  void playNote(note, { automatic: true });
}

function playFeedback(correct) {
  if (!settings.sound) return;
  if (correct) {
    void Promise.all([
      playTone(660, 0.12, 0.045),
      playTone(880, 0.16, 0.04, 0.09)
    ]).catch(() => {});
  } else {
    void playTone(220, 0.2, 0.04).catch(() => {});
  }
}

function openSettings() {
  const form = elements.settingsForm;
  form.elements.profile.value = settings.profile;
  form.elements.level.value = settings.level;
  form.elements.namedItem('length').value = String(settings.length);
  form.elements.dailyGoal.value = String(settings.dailyGoal);
  form.elements.sound.checked = settings.sound;
  elements.settingsDialog.showModal();
}

function closeSettings() {
  elements.settingsDialog.close();
}

function handleAction(action, button) {
  switch (action) {
    case 'answer':
      submitAnswer(button.dataset.note);
      break;
    case 'next':
      nextNote();
      break;
    case 'hint':
      if (session && !session.answered && !session.finished) {
        session.hint = true;
        renderExercise();
      }
      break;
    case 'listen':
      if (currentNote()) void playNote(currentNote());
      break;
    case 'listen-guide':
      if (selectedGuideNote) void playNote(selectedGuideNote);
      break;
    case 'play-key': {
      const midi = Number(button.dataset.midi);
      if (Number.isInteger(midi) && midi >= 0 && midi <= 127) void playNote(noteFromMidi(midi));
      break;
    }
    case 'accidental':
      if (session && !session.answered) {
        session.accidental = Number(button.dataset.value);
        renderExercise();
      }
      break;
    case 'restart':
      startSession();
      break;
    case 'review-mistakes':
      reviewMistakes();
      break;
    case 'weak-session':
      startWeakSession();
      break;
    case 'open-settings':
      openSettings();
      break;
    case 'close-settings':
      closeSettings();
      break;
    case 'toggle-sound':
      settings.sound = !settings.sound;
      saveState();
      renderHeader();
      if (settings.sound) {
        void unlockAudio(true).then((unlocked) => {
          if (unlocked) void playTone(660, 0.15, 0.05).catch(() => {});
        });
      }
      showToast(settings.sound ? 'Sons activés.' : 'Sons coupés.');
      break;
    case 'toggle-guide-labels':
      guideLabels = !guideLabels;
      renderGuide();
      break;
  }
}

document.addEventListener('click', (event) => {
  const viewButton = event.target.closest('[data-view]');
  if (viewButton) {
    event.preventDefault();
    setView(viewButton.dataset.view);
    return;
  }
  const guideButton = event.target.closest('[data-guide-note]');
  if (guideButton) {
    selectGuideNote(guideButton.dataset.guideNote);
    return;
  }
  const actionButton = event.target.closest('[data-action]');
  if (actionButton && !actionButton.disabled) handleAction(actionButton.dataset.action, actionButton);
});

document.addEventListener('keydown', (event) => {
  if (elements.settingsDialog.open || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(event.target.tagName)) return;
  const guideTarget = event.target.closest?.('[data-guide-note]');
  if (guideTarget && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault();
    selectGuideNote(guideTarget.dataset.guideNote);
    return;
  }
  if (currentView !== 'training' || !session) return;
  if (/^[1-7]$/.test(event.key) && !session.answered && !session.finished) {
    event.preventDefault();
    submitAnswer(NOTE_NAMES[Number(event.key) - 1]);
    return;
  }
  if (settings.level === 'advanced' && ['8', '9', '0'].includes(event.key) && !session.answered && !session.finished) {
    event.preventDefault();
    session.accidental = { '8': 0, '9': 1, '0': -1 }[event.key];
    renderExercise();
    return;
  }
  if (event.key.toLowerCase() === 'h' && !session.answered && !session.finished) {
    event.preventDefault();
    session.hint = true;
    renderExercise();
    return;
  }
  if (event.key.toLowerCase() === 'l' && !session.finished) {
    event.preventDefault();
    void playNote(currentNote());
    return;
  }
  if (event.key === 'Enter' && !event.target.closest?.('button')) {
    event.preventDefault();
    if (session.finished) startSession();
    else if (session.answered) nextNote();
  }
});

elements.settingsForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const data = new FormData(elements.settingsForm);
  const nextSettings = normalizeSettings({
    profile: data.get('profile'),
    level: data.get('level'),
    length: Number(data.get('length')),
    dailyGoal: Number(data.get('dailyGoal')),
    sound: data.get('sound') === 'on'
  });
  const shouldRestart = nextSettings.profile !== settings.profile || nextSettings.level !== settings.level || nextSettings.length !== settings.length;
  settings = nextSettings;
  saveState();
  closeSettings();
  if (shouldRestart) startSession();
  else renderAll();
  showToast('Réglages enregistrés.');
});

$('#reset-progress').addEventListener('click', () => {
  if (!window.confirm('Effacer toute ta progression et toutes tes statistiques ?')) return;
  stats = freshStats();
  saveState();
  closeSettings();
  startSession();
  showToast('Ta progression a été réinitialisée.');
});

elements.settingsDialog.addEventListener('click', (event) => {
  if (event.target !== elements.settingsDialog) return;
  const rect = elements.settingsDialog.getBoundingClientRect();
  const inside = event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
  if (!inside) closeSettings();
});

startSession();
