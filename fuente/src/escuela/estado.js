// I+D · La Escuela: el estado del cocinero (documento «escuela:estado», va en la copia y en la sincronización) y las
// reglas: qué está abierto, cuál es el siguiente paso, la racha, el repaso espaciado y los exámenes sorpresa.
// No toca nunca «repaso:estado», «tarjeta:…» ni «examen:…», que son datos del dueño.
import {t, dayKey, pick} from '../i18n.js';
import {docById, saveDoc, persist} from '../store.js';
import {LEVELS, MODULES, modById, questionById, levelByN, lessonQuestions, levelQuestions, classOf} from './index.js';

export const ID = 'escuela:estado';
export const GAP = [0, 1, 3, 7, 16, 35, 80]; // días hasta volver a ver una pregunta, según su caja (como en train.js)
export const GOALS = [10, 20, 30];
export const PASS = {prueba: [10, 12], nivel: [16, 20]};

export const addDays = (key, n) => { const d = new Date(key + 'T12:00:00'); d.setDate(d.getDate() + n); return dayKey(d); };
export const today = () => dayKey();
export const E = () => docById(ID) || {};
export const shuffle = list => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

// ---------- Contador y racha ----------
export const goalOf = e => (GOALS.includes(Number(e.goal)) ? Number(e.goal) : 10);
export const todayCount = e => Number((e.days || {})[today()]) || 0;
// Si el último día cumplido es anterior a ayer, la racha se ha perdido.
export const shownStreak = e => (e.last && e.last >= addDays(today(), -1) ? Number(e.streak) || 0 : 0);
export const doneToday = e => e.last === today();
export function lastDays(e, n = 7) {
 const out = [], goal = goalOf(e);
 for (let i = n - 1; i >= 0; i--) { const key = addDays(today(), -i), d = new Date(key + 'T12:00:00'); out.push({key, wd: d.getDay(), n: Number((e.days || {})[key]) || 0, ok: (Number((e.days || {})[key]) || 0) >= goal || !!(e.met || {})[key] || e.last === key}); }
 return out;
}
export const setGoal = goal => saveDoc('escuela', ID, {goal: GOALS.includes(Number(goal)) ? Number(goal) : 10});

// ---------- Cada respuesta: caja y fecha de repaso, preguntas del día y racha ----------
export async function recordAnswer(qid, ok) {
 const e = E(), td = today(), q = {...(e.q || {})}, cur = q[qid] || {box: 0, n: 0, bad: 0};
 const box = ok ? Math.min(GAP.length - 1, (Number(cur.box) || 0) + 1) : 0;
 q[qid] = {...cur, box, due: addDays(td, ok ? GAP[box] : 1), n: (Number(cur.n) || 0) + 1, bad: (Number(cur.bad) || 0) + (ok ? 0 : 1)};
 const cut = addDays(td, -59), days = {}, met = {};
 for (const k of Object.keys(e.met || {})) if (k >= cut) met[k] = e.met[k]; // días en que se cumplió el objetivo de entonces
 for (const [k, v] of Object.entries(e.days || {})) if (k >= cut) days[k] = v;
 days[td] = (Number(days[td]) || 0) + 1;
 let streak = Number(e.streak) || 0, best = Number(e.best) || 0, last = e.last || '';
 if (days[td] >= goalOf(e) && last !== td) { streak = last === addDays(td, -1) ? streak + 1 : 1; last = td; best = Math.max(best, streak); }
 if (days[td] >= goalOf(e)) met[td] = goalOf(e);
 await saveDoc('escuela', ID, {q, days, met, streak, best, last});
}

// ---------- Qué está abierto ----------
export const lessonRec = (e, mod, l) => (e.les || {})[mod + ':' + l] || null;
export const lessonDone = (e, mod, l) => { const r = lessonRec(e, mod, l); return !!r && r.best !== undefined && r.best !== null; };
export const lessonRead = (e, mod, l) => !!lessonRec(e, mod, l)?.read;
export const modPassed = (e, mod) => !!(e.mods || {})[mod];
export const levelPassed = (e, n) => !!(e.lvls || {})[n];
export const sorpresaPending = e => e.sorpresa?.pending || null;
// Con un examen sorpresa de ayer o antes sin hacer, no se empieza nada nuevo.
export const sorpresaBlocked = e => { const p = sorpresaPending(e); return !!p && p < today(); };
export function modOpen(e, m) {
 if (!m.ready) return false;
 if (m.pos === 0) return true;
 if (m.idx === 0) return levelPassed(e, MODULES[m.pos - 1].n);
 return modPassed(e, MODULES[m.pos - 1].id);
}
// Estado de una lección: {open, why, done, read, rec}. why: 'prep' | 'order' | 'sorpresa'.
export function lessonState(e, m, l) {
 const done = lessonDone(e, m.id, l), read = lessonRead(e, m.id, l), rec = lessonRec(e, m.id, l);
 if (!m.ready) return {open: false, why: 'prep', done, read, rec};
 if (!modOpen(e, m) || (l > 1 && !lessonDone(e, m.id, l - 1))) return {open: false, why: 'order', done, read, rec};
 if (!done && sorpresaBlocked(e)) return {open: false, why: 'sorpresa', done, read, rec};
 return {open: true, why: null, done, read, rec};
}
export const lessonsDone = (e, m) => [1, 2, 3].filter(l => lessonDone(e, m.id, l)).length;
export const pruebaOpen = (e, m) => modOpen(e, m) && lessonsDone(e, m) === 3;
export const levelExamOpen = (e, lv) => lv.mods.length > 0 && lv.mods.every(m => m.ready && modPassed(e, m.id));
export const passedCount = e => MODULES.filter(m => modPassed(e, m.id)).length;
export const rankN = e => LEVELS.reduce((r, lv) => (levelPassed(e, lv.n) ? Math.max(r, lv.n) : r), 0);
export const rankName = e => { const n = rankN(e); return n ? pick(levelByN(n).rango) : ''; };

// ---------- El siguiente paso ----------
export function nextStep(e, ignoreSorpresa = false) {
 if (!ignoreSorpresa && sorpresaPending(e)) return {kind: 'sorpresa', href: '#/entrenar/sorpresa'};
 for (const lv of LEVELS) {
  for (const m of lv.mods) {
   if (modPassed(e, m.id)) continue;
   if (!m.ready) return {kind: 'prep', mod: m, level: lv};
   for (let l = 1; l <= 3; l++) {
    if (lessonDone(e, m.id, l)) continue;
    const cl = classOf(m.id, l);
    if (cl && !lessonRead(e, m.id, l)) return {kind: 'clase', mod: m, l, cl, level: lv, href: '#/entrenar/clase/' + m.id + '/' + l};
    return {kind: 'practica', mod: m, l, cl, level: lv, href: '#/entrenar/leccion/' + m.id + '/' + l};
   }
   return {kind: 'prueba', mod: m, level: lv, href: '#/entrenar/prueba/' + m.id};
  }
  if (!levelPassed(e, lv.n)) return {kind: 'nivel', level: lv, href: '#/entrenar/nivel/' + lv.n};
 }
 return {kind: 'fin'};
}
export function stepText(s) {
 if (s.kind === 'sorpresa') return t('Examen sorpresa: 10 preguntas', 'Surprise exam: 10 questions');
 if (s.kind === 'clase') return t('Clase: ', 'Class: ') + pick(s.mod.t) + ', ' + s.l + t(' de 3', ' of 3') + (s.cl?.minutos ? t(' (', ' (') + s.cl.minutos + t(' min)', ' min)') : '');
 if (s.kind === 'practica') return t('Práctica: ', 'Practice: ') + pick(s.mod.t) + ', ' + s.l + t(' de 3', ' of 3');
 if (s.kind === 'prueba') return t('Prueba del módulo: ', 'Module test: ') + pick(s.mod.t);
 if (s.kind === 'nivel') return t('Examen del nivel ', 'Level exam ') + s.level.n;
 if (s.kind === 'prep') return t('Sigue el temario: «', 'Next in the syllabus: “') + pick(s.mod.t) + t('» está en preparación', '” is being prepared');
 return t('Has recorrido toda la escuela', 'You have gone through the whole school');
}

// ---------- Repaso y exámenes sorpresa ----------
export const answeredIds = e => Object.keys(e.q || {}).filter(id => questionById(id));
export const dueIds = e => { const td = today(); return answeredIds(e).filter(id => (e.q[id].due || '') <= td); };
export function repasoSet(e) {
 const q = e.q || {}, byBox = {};
 for (const id of dueIds(e)) (byBox[Number(q[id].box) || 0] ||= []).push(id);
 return Object.keys(byBox).sort((a, b) => a - b).flatMap(b => shuffle(byBox[b])).slice(0, 10).map(questionById);
}
export function sorpresaSet(e) {
 const q = e.q || {}, td = today(), all = answeredIds(e);
 const first = all.filter(id => (q[id].due || '') <= td || (Number(q[id].box) || 0) === 0).sort((a, b) => (Number(q[a].box) || 0) - (Number(q[b].box) || 0));
 const rest = shuffle(all.filter(id => !first.includes(id)));
 return [...shuffle(first.slice(0, 10)), ...rest].slice(0, 10).map(questionById);
}
export function lessonSet(mod, l) { return shuffle(lessonQuestions(mod, l)).slice(0, 10); }
export function pruebaSet(mod) {
 const pick4 = l => shuffle(lessonQuestions(mod, l)).slice(0, 4), list = [1, 2, 3].flatMap(pick4);
 if (list.length < 12) { const have = new Set(list.map(x => x.id)); list.push(...shuffle(modById(mod).preguntas.filter(x => !have.has(x.id))).slice(0, 12 - list.length)); }
 return shuffle(list);
}
// Examen de nivel: 20 preguntas de todo el nivel, con prioridad a lo que más se falla.
export function nivelSet(e, n) {
 const q = e.q || {}, score = x => { const r = q[x.id]; return (r ? (Number(r.bad) || 0) * 3 + (Number(r.box) <= 1 ? 2 : 0) : 1) + Math.random() * 3; };
 return levelQuestions(n).map(x => [score(x), x]).sort((a, b) => b[0] - a[0]).slice(0, 20).map(x => x[1]);
}
// Con 10 o más preguntas respondidas se fija la próxima sorpresa (2 a 4 días); al llegar el día, queda pendiente.
export function tickSorpresa() {
 const e = E(), td = today(), s = e.sorpresa || {};
 if (Object.keys(e.q || {}).length < 10) return;
 let next = s.next || null, pending = s.pending || null;
 if (!next) next = addDays(td, rand(2, 4));
 else if (!pending && td >= next) pending = td;
 // Se llama al pintar: se escribe en el documento y en el disco sin avisar a las pantallas (avisar las repintaría a mitad de pintar).
 if (next !== (s.next || null) || pending !== (s.pending || null)) { const d = docById(ID); if (d) { d.sorpresa = {next, pending}; d.version = (Number(d.version) || 0) + 1; d.updated_at = new Date().toISOString(); persist(); } }
}

// ---------- Al terminar una sesión ----------
export async function finishSession(s) {
 const e = E(), td = today(), at = new Date().toISOString(), patch = {};
 const exams = [...(e.exams || [])], note = {de: s.de, nota: s.ok, at};
 if (s.kind === 'leccion') {
  const les = {...(e.les || {})}, key = s.mod + ':' + s.l, cur = les[key] || {};
  les[key] = {...cur, read: cur.read || td, best: Math.max(Number(cur.best) || 0, s.ok), at: td};
  patch.les = les;
 } else if (s.kind === 'prueba') {
  exams.push({kind: 'modulo', ref: s.mod, ...note});
  if (s.pass) { const mods = {...(e.mods || {})}, cur = mods[s.mod]; mods[s.mod] = {nota: Math.max(Number(cur?.nota) || 0, s.ok), at: td}; patch.mods = mods; }
 } else if (s.kind === 'nivel') {
  exams.push({kind: 'nivel', ref: String(s.n), ...note});
  if (s.pass) { const lvls = {...(e.lvls || {})}, cur = lvls[s.n]; lvls[s.n] = {nota: Math.max(Number(cur?.nota) || 0, s.ok), at: td}; patch.lvls = lvls; }
 } else if (s.kind === 'sorpresa') {
  exams.push({kind: 'sorpresa', ref: '', ...note});
  patch.sorpresa = {next: addDays(td, rand(2, 4)), pending: null};
 }
 if (exams.length !== (e.exams || []).length) patch.exams = exams.slice(-50);
 if (Object.keys(patch).length) await saveDoc('escuela', ID, patch);
}

// ---------- Para la portada ----------
export function homeCard() {
 const e = E(), step = nextStep(e), streak = shownStreak(e), goal = goalOf(e), n = todayCount(e);
 if (sorpresaPending(e)) return {href: '#/entrenar', title: t('Examen sorpresa pendiente', 'Surprise exam waiting'), sub: t('10 preguntas de lo que ya has pasado', '10 questions on what you have already covered'), n: ''};
 const title = streak ? (streak === 1 ? t('Racha de 1 día', '1-day streak') : t('Racha de ', 'Streak of ') + streak + t(' días', ' days')) : t('La escuela: empieza hoy tu racha', 'The school: start your streak today');
 const sub = t('Hoy ', 'Today ') + n + t(' de ', ' of ') + goal + (step.kind === 'fin' || step.kind === 'prep' ? '' : t('. Siguiente: ', '. Next: ') + stepText(step));
 return {href: '#/entrenar', title, sub, n: n + '/' + goal};
}
