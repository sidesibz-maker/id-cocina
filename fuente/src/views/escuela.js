// I+D · La Escuela (dentro de Entrenar, #/entrenar): una clase para leer, después su práctica de 10 preguntas, pruebas de
// módulo, exámenes de nivel que suben de rango y exámenes sorpresa para repasar lo ya visto. Primero se enseña y luego se
// examina. Rutas: «» (el mapa), clase/<mod>/<l>, leccion/<mod>/<l>, prueba/<mod>, nivel/<n>, sorpresa y repaso.
// El estado vive en el documento «escuela:estado» (ver escuela/estado.js).
import {t, en, pick, relDay} from '../i18n.js';
import {esc, icon, $, ask} from '../ui.js';
import {entries} from '../saber/index.js';
import {LEVELS, modById, levelByN, classOf, hasClasses, totalModules} from '../escuela/index.js';
import * as S from '../escuela/estado.js';
import {saveDoc} from '../store.js';

export const SCHOOL_ROUTES = ['clase', 'leccion', 'prueba', 'nivel', 'sorpresa', 'repaso'];
export const isSchool = params => !params[0] || SCHOOL_ROUTES.includes(params[0]);
const LOCK = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="5" y="11" width="14" height="9"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
let sess = null; // la sesión en curso: si vuelves con el botón atrás, retomas donde estabas

const nm = m => pick(m.t);
const wdLetters = () => (en() ? ['S', 'M', 'T', 'W', 'T', 'F', 'S'] : ['D', 'L', 'M', 'X', 'J', 'V', 'S']);
const wdNames = () => (en() ? ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] : ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']);
const days = n => (n === 1 ? t('1 día', '1 day') : n + t(' días', ' days'));

// Texto con enlaces a la Biblioteca: [[id]] o [[id|texto]]; lo que no existe se queda como texto.
function linkedWith(text, byId) {
 const source = String(text || '');
 let html = '', end = 0;
 for (const match of source.matchAll(/\[\[([^\]|]+?)(?:\|([^\]]+))?\]\]/g)) {
  const [syntax, id, label] = match, entry = byId.get(id.trim());
  const labelHtml = esc(label || entry?.name || id);
  html += esc(source.slice(end, match.index)) + (entry ? '<a class="kref" href="#/biblioteca/' + esc(entry.id) + '">' + labelHtml + '</a>' : labelHtml);
  end = match.index + syntax.length;
 }
 return html + esc(source.slice(end));
}
const entryMap = () => new Map(entries().map(e => [e.id, e]));
const paras = (text, byId) => String(text || '').split(/\n{2,}/).filter(Boolean).map(p => '<p>' + linkedWith(p, byId).replace(/\n/g, '<br>') + '</p>').join('');
const notice = (title, text, backHref = '#/entrenar', back = t('Volver a la escuela', 'Back to the school')) => '<div class="esc-wrap"><div class="empty">' + icon('brain') + '<h1>' + esc(title) + '</h1><p>' + esc(text) + '</p><a class="btn ghost" href="' + backHref + '">' + esc(back) + '</a></div></div>';
const lockedMsg = why => why === 'sorpresa' ? notice(t('Primero, el examen sorpresa', 'First, the surprise exam'), t('Hasta que lo hagas, las lecciones nuevas están cerradas. El repaso sigue abierto.', 'Until you do it, new lessons stay closed. Review stays open.'), '#/entrenar/sorpresa', t('Empezar el examen sorpresa', 'Start the surprise exam')) : why === 'prep' ? notice(t('En preparación', 'Being prepared'), t('Este módulo aún no tiene contenido.', 'This module has no content yet.')) : notice(t('Todavía no', 'Not yet'), t('Se abre al terminar lo anterior: la práctica de la lección previa o la prueba del módulo anterior.', 'It opens when you finish the previous step: the previous lesson practice or the previous module test.'));

// ---------- El mapa ----------
function counterHtml(e) {
 const goal = S.goalOf(e), n = S.todayCount(e), streak = S.shownStreak(e), ok = n >= goal, week = S.lastDays(e, 7), L = wdLetters(), N = wdNames();
 return '<section class="esc-counter" id="escCounter" aria-labelledby="escCt"><h2 id="escCt" class="sr">' + esc(t('Tu racha', 'Your streak')) + '</h2>' +
  '<div class="esc-streak"><span class="esc-flame">' + icon('flame') + '</span><strong class="esc-big">' + streak + '</strong><span class="esc-streak-t">' + esc(streak ? (streak === 1 ? t('día seguido', 'day in a row') : t('días seguidos', 'days in a row')) : t('Empieza hoy tu racha', 'Start your streak today')) + '</span></div>' +
  '<div class="esc-today"><p class="esc-today-t"><strong>' + esc(t('Hoy: ', 'Today: ') + n + t(' de ', ' of ') + goal + t(' preguntas', ' questions')) + '</strong>' + (ok ? '<span class="esc-ok">' + icon('check') + esc(t('Objetivo de hoy cumplido', 'Today\'s goal reached')) + '</span>' : '') + '</p>' +
  '<div class="cook-bar esc-bar" aria-hidden="true"><i style="width:' + Math.min(100, n / goal * 100).toFixed(0) + '%"></i></div></div>' +
  '<ol class="esc-week" aria-label="' + esc(t('Los 7 últimos días', 'The last 7 days')) + '">' + week.map(d => '<li class="' + (d.ok ? 'is-ok' : '') + '"><span aria-hidden="true">' + L[d.wd] + '</span><i aria-hidden="true">' + (d.ok ? '✓' : '') + '</i><span class="sr">' + esc(N[d.wd] + (d.ok ? t(': objetivo cumplido', ': goal reached') : t(': sin cumplir', ': not reached'))) + '</span></li>').join('') + '</ol>' +
  '<div class="esc-goalrow"><p class="esc-best">' + esc(t('Mejor racha: ', 'Best streak: ') + days(Number(e.best) || 0)) + '</p><div class="esc-goal"><span id="escGoalL">' + esc(t('Objetivo diario', 'Daily goal')) + '</span><div class="seg" role="group" aria-labelledby="escGoalL">' + S.GOALS.map(g => '<button type="button" class="seg-btn' + (g === goal ? ' active' : '') + '" data-es="goal" data-g="' + g + '" aria-pressed="' + (g === goal) + '">' + g + '</button>').join('') + '</div></div></div></section>';
}
function modStatus(e, m, byL) {
 if (!m.ready) return {k: 'prep', text: t('En preparación', 'Being prepared')};
 if (S.modPassed(e, m.id)) return {k: 'ok', text: t('Aprobado: ', 'Passed: ') + e.mods[m.id].nota + '/12'};
 if (!S.modOpen(e, m)) return {k: 'lock', text: t('Bloqueado', 'Locked')};
 const done = S.lessonsDone(e, m);
 if (done === 3) return {k: 'now', text: t('Prueba del módulo', 'Module test')};
 const l = done + 1, read = S.lessonRead(e, m.id, l), cl = classOf(m.id, l);
 return {k: 'now', text: cl ? (read ? t('Práctica ', 'Practice ') : t('Clase ', 'Class ')) + l + t(' de 3', ' of 3') : t('Lección ', 'Lesson ') + l + t(' de 3', ' of 3')};
}
function moduleHtml(e, m, byId, current) {
 const st = modStatus(e, m), label = '<span class="esc-mod-t">' + esc(nm(m)) + '</span><span class="esc-mod-s esc-s-' + st.k + '">' + (st.k === 'lock' ? LOCK : st.k === 'ok' ? icon('check') : '') + esc(st.text) + '</span>';
 if (st.k === 'lock' || st.k === 'prep') return '<li class="esc-mod is-' + st.k + '"><div class="esc-mod-row">' + label + '</div></li>';
 const lessons = [1, 2, 3].map(l => {
  const ls = S.lessonState(e, m, l), cl = classOf(m.id, l), best = ls.rec?.best;
  const title = cl ? cl.titulo : t('Lección ', 'Lesson ') + l;
  const acts = ls.open ? (cl ? '<a class="linkbtn" href="#/entrenar/clase/' + m.id + '/' + l + '">' + esc(t('Clase', 'Class')) + '</a>' : '') + '<a class="linkbtn" href="#/entrenar/leccion/' + m.id + '/' + l + '">' + esc(ls.done ? t('Repetir la práctica', 'Repeat practice') : t('Práctica', 'Practice')) + '</a>' : '<span class="esc-l-lock">' + LOCK + esc(ls.why === 'sorpresa' ? t('Primero, el examen sorpresa', 'First, the surprise exam') : t('Bloqueada', 'Locked')) + '</span>';
  return '<li class="esc-lesson"><div class="esc-l-t"><strong>' + esc(t('Lección ', 'Lesson ') + l) + '</strong> <span>' + esc(title) + '</span>' + (cl?.minutos ? ' <span class="num esc-min">' + cl.minutos + ' min</span>' : '') + (!cl ? ' <span class="esc-min">' + esc(t('Clase en preparación', 'Class being prepared')) + '</span>' : '') + '</div><div class="esc-l-a">' + acts + '</div>' + (best !== undefined && best !== null ? '<p class="esc-l-best num">' + esc(t('Mejor: ', 'Best: ') + best + t(' de 10', ' of 10')) + '</p>' : '') + '</li>';
 }).join('');
 const pOpen = S.pruebaOpen(e, m), passed = S.modPassed(e, m.id);
 const prueba = '<div class="esc-prueba"><p><strong>' + esc(t('Prueba del módulo', 'Module test')) + '</strong> <span class="esc-min">' + esc(t('12 preguntas, se aprueba con 10', '12 questions, pass with 10')) + '</span></p>' + (pOpen ? '<a class="btn ' + (passed ? 'ghost' : 'primary') + '" href="#/entrenar/prueba/' + m.id + '">' + esc(passed ? t('Repetir la prueba', 'Repeat the test') : t('Hacer la prueba', 'Take the test')) + '</a>' : '<p class="esc-l-lock">' + LOCK + esc(t('Se abre tras las 3 lecciones', 'Opens after the 3 lessons')) + '</p>') + '</div>';
 const study = m.fichas.map(id => byId.get(id)).filter(Boolean);
 return '<li class="esc-mod is-' + st.k + '"><details' + (current ? ' open' : '') + '><summary class="esc-mod-row">' + label + '</summary><div class="esc-mod-body"><ol class="esc-lessons">' + lessons + '</ol>' + prueba +
  (study.length ? '<h3 class="esc-h3">' + esc(t('Para estudiar', 'To study')) + '</h3><ul class="esc-study">' + study.map(x => '<li><a class="kref" href="#/biblioteca/' + esc(x.id) + '">' + esc(x.name) + '</a></li>').join('') + '</ul>' : '') +
  (m.temas ? '<p class="esc-temas">' + esc(m.temas) + '</p>' : '') + '</div></details></li>';
}
function levelHtml(e, lv, byId, step) {
 const done = lv.mods.filter(m => S.modPassed(e, m.id)).length, passed = S.levelPassed(e, lv.n), isNow = step.level?.n === lv.n || (step.kind === 'fin' && lv.n === 7);
 const exOpen = S.levelExamOpen(e, lv);
 const exam = '<div class="esc-lexam"><p><strong>' + esc(t('Examen del nivel ', 'Level exam ') + lv.n) + '</strong> <span class="esc-min">' + esc(passed ? t('Aprobado: ', 'Passed: ') + e.lvls[lv.n].nota + '/20' : t('20 preguntas, se aprueba con 16', '20 questions, pass with 16')) + '</span></p>' + (exOpen ? '<a class="btn ' + (passed ? 'ghost' : 'primary') + '" href="#/entrenar/nivel/' + lv.n + '">' + esc(passed ? t('Repetir el examen', 'Repeat the exam') : t('Hacer el examen', 'Take the exam')) + '</a>' : '<p class="esc-l-lock">' + LOCK + esc(t('Se abre al aprobar los módulos del nivel', 'Opens when you pass the level\'s modules')) + '</p>') + '</div>';
 return '<section class="sec esc-level"><details' + (isNow ? ' open' : '') + '><summary><h2>' + esc(t('Nivel ', 'Level ') + lv.n + ': ' + pick(lv.rango)) + '</h2><span class="esc-lvl-n num">' + done + t(' de ', ' of ') + lv.mods.length + t(' módulos', ' modules') + '</span></summary><p class="esc-lema">' + esc(pick(lv.lema)) + '</p><ul class="esc-mods">' +
  lv.mods.map(m => moduleHtml(e, m, byId, isNow && step.mod?.id === m.id)).join('') + '</ul>' + exam + '</details></section>';
}
function examsHtml(e) {
 const list = [...(e.exams || [])].slice(-8).reverse();
 if (!list.length) return '';
 const label = x => x.kind === 'sorpresa' ? t('Examen sorpresa', 'Surprise exam') : x.kind === 'nivel' ? t('Examen del nivel ', 'Level exam ') + x.ref : t('Prueba: ', 'Test: ') + (modById(x.ref) ? nm(modById(x.ref)) : x.ref);
 return '<section class="sec"><header class="sec-head"><div><h2>' + esc(t('Tus últimos exámenes', 'Your latest exams')) + '</h2></div></header><ul class="esc-exams">' + list.map(x => '<li><span>' + esc(label(x)) + '</span><span class="num">' + esc(x.nota + t(' de ', ' of ') + x.de) + '</span><span class="esc-min">' + esc(relDay(x.at)) + '</span></li>').join('') + '</ul></section>';
}
function mapHtml(more) {
 S.tickSorpresa();
 const e = S.E(), step = S.nextStep(e), place = S.nextStep(e, true), byId = entryMap(), due = S.dueIds(e).length, rank = S.rankName(e), nDone = S.passedCount(e), total = totalModules();
 const pending = S.sorpresaPending(e), blocked = S.sorpresaBlocked(e);
 const go = step.href ? '<a class="btn primary" href="' + step.href + '" data-es="go">' + esc(t('Continuar', 'Continue')) + icon('right') + '</a>' : '';
 return '<header class="page-head"><h1>' + esc(t('La escuela', 'The school')) + '</h1><p>' + esc(t('Una clase al día, de lo básico a chef: lees la clase, haces la práctica y, de vez en cuando, te salta un examen sorpresa.', 'One class a day, from the basics to chef: you read the class, do the practice and, now and then, a surprise exam shows up.')) + '</p></header>' +
  counterHtml(e) +
  (pending ? '<section class="esc-sorpresa" aria-labelledby="escSp"><h2 id="escSp"><strong>' + esc(t('Examen sorpresa:', 'Surprise exam:')) + '</strong> ' + esc(t('10 preguntas de lo que ya has pasado', '10 questions on what you have already covered')) + '</h2>' + (blocked ? '<p>' + esc(t('Primero, el examen sorpresa: hasta que lo hagas, las lecciones nuevas están cerradas.', 'First, the surprise exam: until you do it, new lessons stay closed.')) + '</p>' : '') + '<a class="btn primary" href="#/entrenar/sorpresa">' + esc(t('Empezar', 'Start')) + '</a></section>' : '') +
  '<section class="esc-next" aria-label="' + esc(t('Siguiente paso', 'Next step')) + '"><p class="esc-next-t">' + esc(S.stepText(step)) + '</p><div class="esc-next-a">' + go + (due ? '<a class="btn ghost" href="#/entrenar/repaso">' + esc(t('Repasar (', 'Review (') + due + ')') + '</a>' : '') + '</div></section>' +
  '<section class="esc-rank"><p class="esc-rank-t"><strong>' + esc(rank ? t('Rango: ', 'Rank: ') + rank : t('Aún sin rango', 'No rank yet')) + '</strong><span class="num">' + esc(nDone + t(' de ', ' of ') + total + t(' módulos', ' modules')) + '</span></p><div class="cook-bar esc-bar" aria-hidden="true"><i style="width:' + (nDone / Math.max(1, total) * 100).toFixed(0) + '%"></i></div></section>' +
  LEVELS.map(lv => levelHtml(e, lv, byId, place)).join('') + examsHtml(e) + more();
}

// ---------- La clase ----------
function tableHtml(cifras) { return '<table class="esc-tabla"><tbody>' + cifras.map(r => '<tr><th scope="row">' + esc(r[0]) + '</th><td class="num">' + esc(r[1]) + '</td></tr>').join('') + '</tbody></table>'; }
function classScreen(modId, l) {
 const m = modById(modId), cl = m && classOf(modId, l);
 if (!m || !(l >= 1 && l <= 3)) return notice(t('No encuentro esa clase', 'Class not found'), t('Vuelve a la escuela y elige otra.', 'Go back to the school and pick another.'));
 const st = S.lessonState(S.E(), m, l);
 if (!st.open) return lockedMsg(st.why);
 if (!cl) return practiceScreen('leccion', modId, l);
 const byId = entryMap();
 return '<article class="esc-wrap esc-clase"><a class="esc-back linkbtn" href="#/entrenar">' + icon('left') + esc(t('Volver a la escuela', 'Back to the school')) + '</a>' +
  '<header class="esc-clase-head"><h1>' + esc(cl.titulo) + '</h1><p class="esc-meta num">' + esc(t('Nivel ', 'Level ') + m.n + ', ' + nm(m) + '. ' + t('Clase ', 'Class ') + l + t(' de 3', ' of 3') + (cl.minutos ? ', ' + cl.minutos + t(' min de lectura', ' min read') : '')) + '</p>' + (cl.objetivo ? '<p class="esc-objetivo">' + esc(cl.objetivo) + '</p>' : '') + '</header>' +
  (cl.partes || []).map(p => '<section class="esc-parte"><h2>' + esc(p.t) + '</h2>' + paras(p.texto, byId) + '</section>').join('') +
  (cl.cifras?.length ? '<section class="esc-parte"><h2>' + esc(t('Los números', 'The numbers')) + '</h2>' + tableHtml(cl.cifras) + '</section>' : '') +
  (cl.errores?.length ? '<section class="esc-parte"><h2>' + esc(t('Errores típicos', 'Typical mistakes')) + '</h2><ul class="esc-errs">' + cl.errores.map(x => '<li><p><strong>' + esc(x.p) + '</strong></p><p>' + linkedWith(x.fix, byId) + '</p></li>').join('') + '</ul></section>' : '') +
  (cl.cocina ? '<section class="esc-parte esc-cocina"><h2>' + esc(t('En tu cocina', 'In your kitchen')) + '</h2>' + paras(cl.cocina, byId) + '</section>' : '') +
  (cl.resumen?.length ? '<section class="esc-parte"><h2>' + esc(t('Lo que te llevas', 'What you take away')) + '</h2><ul class="esc-resumen">' + cl.resumen.map(x => '<li>' + linkedWith(x, byId) + '</li>').join('') + '</ul></section>' : '') +
  '<div class="esc-cta"><button type="button" class="btn primary" data-es="practice" data-mod="' + m.id + '" data-l="' + l + '">' + esc(st.done ? t('Repetir la práctica (10 preguntas)', 'Repeat the practice (10 questions)') : t('Hacer la práctica (10 preguntas)', 'Do the practice (10 questions)')) + icon('right') + '</button><a class="btn ghost" href="#/entrenar">' + esc(t('Volver a la escuela', 'Back to the school')) + '</a></div></article>';
}

// ---------- Los ejercicios ----------
const fresh = () => ({chosen: [], picked: null, ok: null});
function mk(q, again = false) {
 let order = null;
 if (q.tipo === 'elige' || q.tipo === 'ordena') { order = S.shuffle(q.opts.map((_, i) => i)); if (q.tipo === 'ordena' && order.length > 1 && order.every((v, i) => v === i)) order.reverse(); }
 return {q, again, order};
}
const TITLES = {
 leccion: s => nm(modById(s.mod)) + t(', lección ', ', lesson ') + s.l,
 prueba: s => t('Prueba del módulo: ', 'Module test: ') + nm(modById(s.mod)),
 nivel: s => t('Examen del nivel ', 'Level exam ') + s.n + ': ' + pick(levelByN(s.n).rango),
 sorpresa: () => t('Examen sorpresa', 'Surprise exam'),
 repaso: () => t('Repaso', 'Review')
};
function build(kind, extra, qs, key) {
 const s = {key, kind, ...extra, day: S.today(), list: qs.map(q => mk(q)), at: 0, phase: 'q', first: {}, fails: [], cur: fresh(), de: qs.length, ok: 0, pass: null, saved: false};
 s.title = TITLES[kind](s);
 if ((kind === 'prueba' && hasClasses(s.mod)) || (kind === 'nivel' && levelByN(s.n).mods.some(m => m.clases.length))) s.phase = 'pre';
 return s;
}
function ensure(key, kind, extra, make) {
 if (sess && sess.key === key && sess.phase !== 'done' && sess.day === S.today()) return sess;
 const qs = make();
 sess = qs && qs.length ? build(kind, extra, qs, key) : null;
 return sess;
}
function practiceScreen(kind, a, b) {
 const e = S.E();
 let key, extra = {}, make;
 if (kind === 'leccion') {
  const m = modById(a), l = Number(b);
  if (!m || !(l >= 1 && l <= 3)) return notice(t('No encuentro esa lección', 'Lesson not found'), t('Vuelve a la escuela y elige otra.', 'Go back to the school and pick another.'));
  const st = S.lessonState(e, m, l);
  if (!st.open) return lockedMsg(st.why);
  if (classOf(m.id, l) && !st.read) return classScreen(a, l);
  key = 'leccion:' + a + ':' + l; extra = {mod: a, l}; make = () => S.lessonSet(a, l);
 } else if (kind === 'prueba') {
  const m = modById(a);
  if (!m) return notice(t('No encuentro ese módulo', 'Module not found'), t('Vuelve a la escuela y elige otro.', 'Go back to the school and pick another.'));
  if (!S.pruebaOpen(e, m)) return lockedMsg(m.ready ? 'order' : 'prep');
  key = 'prueba:' + a; extra = {mod: a}; make = () => S.pruebaSet(a);
 } else if (kind === 'nivel') {
  const lv = levelByN(a);
  if (!lv) return notice(t('No encuentro ese nivel', 'Level not found'), t('Vuelve a la escuela y elige otro.', 'Go back to the school and pick another.'));
  if (!S.levelExamOpen(e, lv)) return lockedMsg('order');
  key = 'nivel:' + lv.n; extra = {n: lv.n}; make = () => S.nivelSet(e, lv.n);
 } else if (kind === 'sorpresa') {
  if (!S.sorpresaPending(e)) return notice(t('No tienes examen sorpresa', 'No surprise exam waiting'), t('Cuando toque, te avisará aquí y en la portada.', 'When it is time, you will see it here and on the home page.'));
  key = 'sorpresa'; make = () => S.sorpresaSet(e);
 } else { key = 'repaso'; make = () => S.repasoSet(e); }
 const s = ensure(key, kind, extra, make);
 if (!s) return notice(kind === 'repaso' ? t('Nada que repasar hoy', 'Nothing to review today') : t('Aún no hay preguntas', 'No questions yet'), kind === 'repaso' ? t('Lo que falles o te toque volver a ver aparecerá aquí.', 'What you miss or are due to see again will appear here.') : t('Esta parte del temario está en preparación.', 'This part of the syllabus is being prepared.'));
 return '<div class="esc-wrap"><div id="escLive" class="sr" role="status" aria-live="polite" aria-atomic="true"></div><section class="esc-ex" id="escEx">' + exInner(s) + '</section></div>';
}
function headHtml(s) {
 const show = s.phase === 'q' || s.phase === 'fb', n = s.list.length;
 return '<header class="esc-ex-head"><h1 class="esc-ex-what">' + esc(s.title) + '</h1><a class="esc-exit linkbtn" href="#/entrenar" data-es="exit">' + esc(t('Salir', 'Exit')) + '</a></header>' +
  (show ? '<div class="cook-bar esc-bar" aria-hidden="true"><i style="width:' + ((s.at + (s.phase === 'fb' ? 1 : 0)) / n * 100).toFixed(0) + '%"></i></div><p class="esc-count num">' + esc(t('Pregunta ', 'Question ') + (s.at + 1) + t(' de ', ' of ') + n) + (s.list[s.at].again ? esc(t(' (otra vez)', ' (again)')) : '') + '</p>' : '');
}
const answerText = q => q.tipo === 'vf' ? (q.ok ? t('Verdadero', 'True') : t('Falso', 'False')) : q.tipo === 'ordena' ? q.opts.map((o, i) => (i + 1) + '. ' + o).join(' ') : q.opts[q.ok];
function optHtml(cls, i, key, text, mark, pressed, fb) {
 return '<button type="button" class="esc-opt' + cls + '" data-es="pick" data-i="' + i + '" aria-pressed="' + pressed + '"' + (fb ? ' aria-disabled="true"' : '') + '><span class="esc-key num" aria-hidden="true">' + key + '</span><span class="esc-opt-t">' + esc(text) + '</span>' + (mark ? '<span class="esc-mark" aria-hidden="true">' + mark + '</span><span class="sr">' + esc(mark === '✓' ? t('Correcta', 'Correct') : t('Tu respuesta, incorrecta', 'Your answer, wrong')) + '</span>' : '') + '</button>';
}
function questionBody(s) {
 const it = s.list[s.at], q = it.q, fb = s.phase === 'fb', c = s.cur;
 if (q.tipo === 'vf') {
  return '<div class="esc-opts esc-vf" role="group" aria-labelledby="escQ">' + [[true, 'V', t('Verdadero', 'True')], [false, 'F', t('Falso', 'False')]].map(([v, k, label], i) => {
   const right = q.ok === v, picked = c.picked === v;
   return optHtml(fb ? (right ? ' is-right' : picked ? ' is-wrong' : '') : '', String(v), k, label, fb ? (right ? '✓' : picked ? '✗' : '') : '', fb ? picked : false, fb);
  }).join('') + '</div>';
 }
 if (q.tipo === 'ordena') {
  const chosen = c.chosen, left = it.order.filter(i => !chosen.includes(i));
  const list = '<ol class="esc-chosen" aria-label="' + esc(t('Tu orden', 'Your order')) + '">' + (chosen.length ? chosen.map((i, pos) => '<li class="' + (fb ? (i === pos ? 'is-right' : 'is-wrong') : '') + '">' + (fb ? '<span aria-hidden="true">' + (i === pos ? '✓' : '✗') + '</span> ' : '') + esc(q.opts[i]) + '</li>').join('') : '<li class="esc-empty">' + esc(t('Toca los pasos en orden', 'Tap the steps in order')) + '</li>') + '</ol>';
  if (fb) return list;
  return list + '<div class="esc-opts" role="group" aria-label="' + esc(t('Pasos por colocar', 'Steps to place')) + '">' + left.map(i => '<button type="button" class="esc-opt" data-es="oadd" data-i="' + i + '"><span class="esc-opt-t">' + esc(q.opts[i]) + '</span></button>').join('') + '</div>' +
   '<div class="esc-ordacts"><button type="button" class="btn ghost" data-es="oundo"' + (chosen.length ? '' : ' disabled') + '>' + icon('undo') + esc(t('Deshacer', 'Undo')) + '</button><button type="button" class="btn primary" data-es="ocheck"' + (chosen.length === q.opts.length ? '' : ' disabled') + '>' + esc(t('Comprobar', 'Check')) + '</button></div>';
 }
 return '<div class="esc-opts" role="group" aria-labelledby="escQ">' + it.order.map((real, i) => {
  const right = q.ok === real, picked = c.picked === i;
  return optHtml(fb ? (right ? ' is-right' : picked ? ' is-wrong' : '') : '', i, i + 1, q.opts[real], fb ? (right ? '✓' : picked ? '✗' : '') : '', fb ? picked : false, fb);
 }).join('') + '</div>';
}
function feedbackHtml(s) {
 const it = s.list[s.at], q = it.q, ok = s.cur.ok, byId = q.ficha ? entryMap() : null, ficha = q.ficha && byId.get(q.ficha);
 return '<div class="esc-fb ' + (ok ? 'is-ok' : 'is-no') + '" id="escFb"><p class="esc-verdict"><span aria-hidden="true">' + (ok ? '✓' : '✗') + '</span> ' + esc(ok ? t('Correcto', 'Correct') : t('No', 'No')) + '</p>' +
  (ok ? '' : '<p class="esc-right">' + esc(t('La respuesta correcta: ', 'The right answer: ')) + '<strong>' + esc(answerText(q)) + '</strong></p>') +
  (q.why ? '<p class="esc-why">' + esc(q.why) + '</p>' : '') +
  '<p class="esc-links">' + (!ok && q.l && classOf(q.mod, q.l) ? '<a class="linkbtn" href="#/entrenar/clase/' + esc(q.mod) + '/' + q.l + '">' + esc(t('Repasarlo en la clase', 'Review it in the class')) + '</a>' : '') + (ficha ? '<a class="linkbtn" href="#/biblioteca/' + esc(ficha.id) + '">' + esc(t('Leer la ficha', 'Read the entry')) + '</a>' : '') + '</p>' +
  '<button type="button" class="btn primary" id="escNext" data-es="next">' + esc(t('Continuar', 'Continue')) + icon('right') + '</button></div>';
}
function preHtml(s) {
 const byId = entryMap();
 const classBlock = (m, cl) => '<div class="esc-pre-c"><h3 class="esc-h3">' + esc(t('Clase ', 'Class ') + cl.l + ': ' + cl.titulo) + '</h3>' + (cl.cifras?.length ? tableHtml(cl.cifras) : '') + (cl.resumen?.length ? '<ul class="esc-resumen">' + cl.resumen.map(x => '<li>' + linkedWith(x, byId) + '</li>').join('') + '</ul>' : '') + '</div>';
 const mods = s.kind === 'prueba' ? [modById(s.mod)] : levelByN(s.n).mods;
 const blocks = s.kind === 'prueba' ? modById(s.mod).clases.map(cl => '<details class="esc-pre-d"><summary>' + esc(t('Clase ', 'Class ') + cl.l + ': ' + cl.titulo) + '</summary>' + (cl.cifras?.length ? tableHtml(cl.cifras) : '') + (cl.resumen?.length ? '<ul class="esc-resumen">' + cl.resumen.map(x => '<li>' + linkedWith(x, byId) + '</li>').join('') + '</ul>' : '') + '</details>').join('')
  : mods.filter(m => m.clases.length).map(m => '<details class="esc-pre-d"><summary>' + esc(nm(m)) + '</summary>' + m.clases.map(cl => classBlock(m, cl)).join('') + '</details>').join('');
 const [need, de] = s.kind === 'prueba' ? S.PASS.prueba : S.PASS.nivel;
 return '<section class="esc-pre"><h2 id="escQ" tabindex="-1">' + esc(t('Antes del examen', 'Before the exam')) + '</h2><p class="esc-lead">' + esc(t('Repasa lo esencial de las clases. Después, ' + de + ' preguntas: con ' + need + ' aciertos apruebas.', 'Go over the essentials of the classes. Then ' + de + ' questions: ' + need + ' right answers to pass.')) + '</p>' + blocks +
  '<div class="esc-cta"><button type="button" class="btn primary" data-es="begin">' + esc(s.kind === 'prueba' ? t('Empezar la prueba', 'Start the test') : t('Empezar el examen', 'Start the exam')) + icon('right') + '</button><a class="btn ghost" href="#/entrenar">' + esc(t('Volver a la escuela', 'Back to the school')) + '</a></div></section>';
}
function resultHtml(s) {
 const e = S.E(), streak = S.shownStreak(e), exam = s.kind === 'prueba' || s.kind === 'nivel', [need, de] = s.kind === 'prueba' ? S.PASS.prueba : S.PASS.nivel;
 const byId = entryMap();
 const fails = s.fails.map(q => '<li><p class="esc-f-q">' + esc(q.q) + '</p><p>' + esc(t('Respuesta: ', 'Answer: ')) + '<strong>' + esc(answerText(q)) + '</strong></p>' + (q.why ? '<p class="esc-why">' + esc(q.why) + '</p>' : '') + (q.l && classOf(q.mod, q.l) ? '<a class="linkbtn" href="#/entrenar/clase/' + esc(q.mod) + '/' + q.l + '">' + esc(t('Repasarlo en la clase', 'Review it in the class')) + '</a>' : '') + (q.ficha && byId.get(q.ficha) ? '<a class="linkbtn" href="#/biblioteca/' + esc(q.ficha) + '">' + esc(t('Leer la ficha', 'Read the entry')) + '</a>' : '') + '</li>').join('');
 const step = S.nextStep(e);
 let next = '';
 if (exam && !s.pass) next = '<button type="button" class="btn primary" data-es="again">' + esc(s.kind === 'prueba' ? t('Repetir la prueba', 'Repeat the test') : t('Repetir el examen', 'Repeat the exam')) + '</button>';
 else if (s.kind === 'sorpresa' || s.kind === 'repaso' || !step.href) next = '';
 else { const label = step.kind === 'clase' || step.kind === 'practica' ? (step.mod.id === s.mod ? t('Siguiente lección', 'Next lesson') : t('Siguiente módulo', 'Next module')) : step.kind === 'prueba' ? t('Prueba del módulo', 'Module test') : step.kind === 'nivel' ? t('Examen del nivel', 'Level exam') : t('Continuar', 'Continue'); next = '<a class="btn primary" href="' + step.href + '">' + esc(label) + icon('right') + '</a>'; }
 return '<section class="esc-res" aria-labelledby="escQ"><h2 id="escQ" tabindex="-1" class="esc-res-big num">' + esc(s.ok + t(' de ', ' of ') + s.de) + '</h2>' +
  (exam ? '<p class="esc-res-v ' + (s.pass ? 'is-ok' : 'is-no') + '"><strong>' + esc(s.pass ? (s.kind === 'prueba' ? t('Prueba aprobada', 'Test passed') : t('Examen aprobado', 'Exam passed')) : (s.kind === 'prueba' ? t('Prueba no aprobada', 'Test not passed') : t('Examen no aprobado', 'Exam not passed'))) + '</strong> ' + esc(s.pass ? t('Hacían falta ' + need + ' de ' + de + '.', 'You needed ' + need + ' of ' + de + '.') : t('Te han faltado ' + (need - s.ok) + (need - s.ok === 1 ? ' acierto' : ' aciertos') + ' para aprobar (' + need + ' de ' + de + ').', 'You were ' + (need - s.ok) + ' short of passing (' + need + ' of ' + de + ').')) + '</p>' : '') +
  (s.kind === 'nivel' && s.pass ? '<p class="esc-rankup"><strong>' + esc(t('Ya eres ', 'You are now ') + pick(levelByN(s.n).rango) + '.') + '</strong> ' + esc(s.n < 7 ? t('Se abre el nivel ' + (s.n + 1) + ': ' + pick(levelByN(s.n + 1).rango) + '.', 'Level ' + (s.n + 1) + ' opens: ' + pick(levelByN(s.n + 1).rango) + '.') : t('Has recorrido toda la escuela.', 'You have gone through the whole school.')) + '</p>' : '') +
  (s.kind === 'prueba' && s.pass && modById(s.mod) ? '<p class="esc-rankup"><strong>' + esc(t('Módulo aprobado: ', 'Module passed: ') + nm(modById(s.mod))) + '</strong></p>' : '') +
  (s.kind === 'leccion' ? '<p class="esc-lead">' + esc(t('Son los aciertos a la primera.', 'Those are the first-try answers.')) + '</p>' : '') +
  '<p class="esc-streak-r">' + esc(streak ? t('Racha: ', 'Streak: ') + days(streak) : t('Hoy: ', 'Today: ') + S.todayCount(e) + t(' de ', ' of ') + S.goalOf(e) + t(' preguntas', ' questions')) + '</p>' +
  (fails ? '<h3 class="esc-h3">' + esc(t('Lo que has fallado', 'What you missed')) + '</h3><ul class="esc-fails">' + fails + '</ul>' : '<p class="esc-lead">' + esc(t('Sin fallos.', 'No mistakes.')) + '</p>') +
  '<div class="esc-cta">' + next + '<a class="btn ghost" href="#/entrenar">' + esc(t('Volver a la escuela', 'Back to the school')) + '</a></div></section>';
}
function exInner(s) {
 if (s.phase === 'pre') return headHtml(s) + preHtml(s);
 if (s.phase === 'done') return headHtml(s) + resultHtml(s);
 const q = s.list[s.at].q;
 return headHtml(s) + '<div class="esc-q"><h2 id="escQ" tabindex="-1" class="esc-qt">' + esc(q.q) + '</h2>' + (q.tipo === 'ordena' ? '<p class="esc-hint">' + esc(t('Pon los pasos en su orden.', 'Put the steps in order.')) + '</p>' : '') + questionBody(s) + (s.phase === 'fb' ? feedbackHtml(s) : '') + '</div>';
}

// ---------- Pantalla ----------
export function render(params = [], more = () => '') {
 const [a, b, c] = params;
 if (a === 'clase') return classScreen(b, Number(c));
 if (a === 'leccion' || a === 'prueba' || a === 'nivel' || a === 'sorpresa' || a === 'repaso') return practiceScreen(a, b, c);
 return mapHtml(more);
}
export const title = params => (params?.[0] === 'clase' ? t('Clase', 'Class') : t('La escuela', 'The school'));

export function mount(root, params = [], more = () => '') {
 const live = text => { const el = $('#escLive', root); if (el) el.textContent = text; };
 const paintEx = focus => {
  const box = $('#escEx', root); if (!box) return;
  box.innerHTML = exInner(sess);
  if (focus === 'next') $('#escNext', root)?.focus({preventScroll: true}); else if (focus === 'q') ($('#escQ', root))?.focus({preventScroll: true});
  box.scrollIntoView?.({block: 'nearest'});
 };
 const repaint = () => { root.innerHTML = render(params, more); settle(); };
 const settle = () => setTimeout(() => { if ($('#escEx', root)) $('#escQ', root)?.focus({preventScroll: true}); }, 30);
 settle();
 const answerQ = async ok => {
  const s = sess, it = s.list[s.at], q = it.q;
  if (s.phase !== 'q') return;
  s.cur.ok = ok; s.phase = 'fb';
  if (s.first[q.id] === undefined) { s.first[q.id] = ok; if (!ok) s.fails.push(q); }
  if (!ok && !it.again && (s.kind === 'leccion' || s.kind === 'repaso')) s.list.push(mk(q, true));
  paintEx('next');
  live((ok ? t('Correcto. ', 'Correct. ') : t('No. La respuesta correcta: ', 'No. The right answer: ') + answerText(q) + '. ') + (q.why || ''));
  await S.recordAnswer(q.id, ok);
 };
 const advance = async () => {
  const s = sess;
  if (s.phase !== 'fb') return;
  s.at++; s.cur = fresh();
  if (s.at < s.list.length) { s.phase = 'q'; paintEx('q'); return; }
  s.phase = 'done'; s.ok = Object.values(s.first).filter(Boolean).length;
  if (s.kind === 'prueba' || s.kind === 'nivel') s.pass = s.ok >= S.PASS[s.kind][0];
  if (!s.saved) { s.saved = true; await S.finishSession(s); }
  paintEx('q');
 };
 const pickOpt = i => { const s = sess, it = s.list[s.at], q = it.q; if (s.phase !== 'q') return; if (q.tipo === 'vf') { s.cur.picked = i === 'true'; answerQ(q.ok === s.cur.picked); } else if (q.tipo === 'elige') { s.cur.picked = Number(i); answerQ(it.order[Number(i)] === q.ok); } };
 const restart = () => {
  const s = sess, key = s.key; sess = null; const html = practiceScreen(s.kind, s.kind === 'leccion' || s.kind === 'prueba' ? s.mod : s.n, s.l);
  void key; root.innerHTML = html; if (sess && sess.phase === 'pre') sess.phase = 'q'; if (sess) paintEx('q'); else settle();
 };
 const onClick = async e => {
  const b = e.target.closest('[data-es]');
  if (!b) return;
  const act = b.dataset.es;
  if (act === 'goal') { await S.setGoal(b.dataset.g); const c = $('#escCounter', root); if (c) { c.outerHTML = counterHtml(S.E()); $('#escCounter [data-g="' + b.dataset.g + '"]', root)?.focus({preventScroll: true}); } return; }
  if (act === 'practice') {
   const cur = S.E(), key = b.dataset.mod + ':' + b.dataset.l, rec = (cur.les || {})[key] || {};
   if (!rec.read) await saveDoc('escuela', S.ID, {les: {...(cur.les || {}), [key]: {...rec, read: S.today()}}});
   const target = '#/entrenar/leccion/' + b.dataset.mod + '/' + b.dataset.l;
   if (location.hash === target) repaint(); else location.hash = target;
   return;
  }
  if (!sess) return;
  if (act === 'exit') {
   e.preventDefault();
   const s = sess, going = s.phase !== 'done' && (s.at > 0 || s.phase === 'fb');
   if (going && !(await ask({title: t('¿Salir del ejercicio?', 'Leave the exercise?'), text: t('Perderás lo que llevas de esta práctica.', 'You will lose what you have done so far.'), yes: t('Salir', 'Leave'), no: t('Seguir', 'Stay')}))) return;
   sess = null; location.hash = '#/entrenar'; return;
  }
  if (act === 'begin') { sess.phase = 'q'; paintEx('q'); return; }
  if (act === 'pick') { pickOpt(b.dataset.i); return; }
  if (act === 'oadd') { if (sess.phase === 'q') { sess.cur.chosen.push(Number(b.dataset.i)); paintEx(); $('#escEx [data-es=oadd]', root)?.focus({preventScroll: true}); if (!$('#escEx [data-es=oadd]', root)) $('#escEx [data-es=ocheck]', root)?.focus({preventScroll: true}); } return; }
  if (act === 'oundo') { if (sess.phase === 'q') { sess.cur.chosen.pop(); paintEx(); $('#escEx [data-es=oadd]', root)?.focus({preventScroll: true}); } return; }
  if (act === 'ocheck') { const q = sess.list[sess.at].q; if (sess.phase === 'q' && sess.cur.chosen.length === q.opts.length) answerQ(sess.cur.chosen.every((v, i) => v === i)); return; }
  if (act === 'next') { await advance(); return; }
  if (act === 'again') { restart(); return; }
 };
 const onKey = e => {
  if (!sess || !$('#escEx', root) || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.documentElement.classList.contains('has-sheet')) return;
  const s = sess;
  if (s.phase !== 'q') return;
  const q = s.list[s.at]?.q; if (!q) return;
  const k = e.key.toLowerCase();
  if (q.tipo === 'vf') { if (k === 'v' || k === '1') { e.preventDefault(); pickOpt('true'); } else if (k === 'f' || k === '2') { e.preventDefault(); pickOpt('false'); } }
  else if (q.tipo === 'elige' && /^[1-4]$/.test(k) && Number(k) <= q.opts.length) { e.preventDefault(); pickOpt(String(Number(k) - 1)); }
 };
 root.addEventListener('click', onClick);
 document.addEventListener('keydown', onKey);
 return () => { root.removeEventListener('click', onClick); document.removeEventListener('keydown', onKey); };
}
