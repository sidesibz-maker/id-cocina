// I+D · Buscador general: Ctrl+K (o «/») desde cualquier pantalla. Busca a la vez en platos, subrecetas, la Biblioteca,
// el diario, productos del catálogo de sabores, herramientas y secciones. Flechas para moverse, Intro para abrir.
import {t, en} from './i18n.js';
import {esc, icon, $, $$, sheet} from './ui.js';
import {state, liveDishes, liveSubs, liveDocs} from './store.js';
import {search as saberSearch} from './saber/index.js';
import {toolList} from './views/tools.js';
import {GLOSSARY} from './saber/glosario.js';

const norm = v => String(v || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
const SECTIONS = () => [
 ['#/hoy', 'flame', t('Hoy', 'Today')], ['#/radar', 'radar', t('Radar', 'Radar')], ['#/crear', 'plus', t('Crear un plato', 'Create a dish')], ['#/crear/ideas', 'spark', t('Dame ideas', 'Give me ideas')],
 ['#/crear/importar', 'down', t('Importar receta', 'Import recipe')], ['#/libreta', 'book', t('Platos', 'Dishes')], ['#/catalogo', 'book', t('Catálogo general', 'General catalogue')], ['#/menus', 'book', t('Cartas y menús', 'Menus')], ['#/biblioteca', 'library', t('Biblioteca', 'Library')],
 ['#/laboratorio', 'spark', t('Laboratorio creativo', 'Creative lab')], ['#/diario', 'edit', t('Diario de cocina', 'Kitchen journal')], ['#/diario/nuevo', 'edit', t('Escribir el diario de hoy', 'Write today\'s journal')], ['#/trayectoria', 'star', t('Mi trayectoria', 'My career')], ['#/estilo', 'wheel', t('Tu estilo: lo que repites y lo que nunca has tocado', 'Your style: what you repeat and never touched')], ['#/hoy', 'flame', t('Reto de la semana', 'Challenge of the week')], ['#/entrenar', 'brain', t('La escuela: una clase al día y exámenes sorpresa', 'The school: one class a day and surprise exams')],
 ['#/herramientas', 'bolt', t('Herramientas', 'Tools')], ['#/sabores', 'wheel', t('Sabores', 'Flavours')], ['#/temporada', 'leaf', t('Temporada', 'Season')], ['#/preguntar', 'chat', t('Preguntar', 'Ask')], ['#/cocina', 'pan', t('Mi cocina', 'My kitchen')]
];
// Puntuación sencilla: todas las palabras tienen que estar; vale más si están en el nombre y al principio.
// Palabras de relleno que no buscan nada («mis platos con pulpo» busca «pulpo»).
const FILL = new Set(['mis', 'mi', 'platos', 'plato', 'con', 'de', 'del', 'la', 'el', 'los', 'las', 'un', 'una', 'y', 'en', 'para', 'que', 'receta', 'recetas', 'buscar', 'busca', 'algo', 'my', 'dishes', 'dish', 'with', 'the', 'a', 'of', 'and']);
const meaning = q => { const w = norm(q).split(' ').filter(Boolean), keep = w.filter(x => !FILL.has(x)); return (keep.length ? keep : w).join(' '); };
function score(q, name, extra = '') {
 const words = meaning(q).split(' ').filter(Boolean), n = norm(name), x = norm(extra);
 if (!words.length) return 0;
 let s = 0;
 for (const w of words) { if (n.startsWith(w)) s += 30; else if ((' ' + n).includes(' ' + w)) s += 20; else if (n.includes(w)) s += 10; else if (x.includes(w)) s += 3; else return 0; }
 return s - n.length / 100;
}
export function find(q) {
 const groups = [];
 const add = (label, rows) => { const r = rows.filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 6); if (r.length) groups.push({label, rows: r}); };
 add(t('Platos', 'Dishes'), liveDishes().map(d => ({href: '#/plato/' + d.id, ic: 'book', title: d.name, sub: d.concept || (d.tags || []).map(x => '#' + x).join(' '), s: score(q, d.name, [d.concept, d.notes, (d.tags || []).join(' '), d.components.flatMap(c => c.items.map(i => i.n)).join(' ')].join(' '))})));
 add(t('Subrecetas', 'Sub-recipes'), liveSubs().map(x => ({href: '#/subreceta/' + x.id, ic: 'pan', title: x.name, sub: x.yield ? t('Rinde ', 'Yields ') + x.yield : '', s: score(q, x.name, x.items.map(i => i.n).join(' ') + ' ' + x.method)})));
 const lib = meaning(q).length >= 2 ? saberSearch(meaning(q), 6) : [];
 if (lib.length) groups.push({label: t('Biblioteca', 'Library'), rows: lib.map((e, k) => ({href: '#/biblioteca/' + e.id, ic: 'library', title: e.name, sub: e.summary || '', s: 100 - k}))});
 if (q.trim().length >= 3) groups.push({label: t('Biblioteca infinita', 'Endless library'), rows: [{href: '#/biblioteca/buscar/' + encodeURIComponent(q.trim()), ic: 'spark', title: t('Buscar o escribir «', 'Find or write “') + q.trim() + t('» en la Biblioteca', '” in the library'), sub: t('Si no está, ChatGPT escribe su ficha completa', 'If it is not there, ChatGPT writes its full entry'), s: 1}]});
 add(t('Diccionario', 'Dictionary'), GLOSSARY.map(([w, d]) => ({href: '#/biblioteca/diccionario/' + encodeURIComponent(w), ic: 'library', title: w, sub: d, s: score(q, w)})));
 add(t('Diario', 'Journal'), liveDocs('diario').map(e => ({href: '#/diario/' + encodeURIComponent(e.id), ic: 'edit', title: new Date(e.day + 'T12:00:00').toLocaleDateString(en() ? 'en-GB' : 'es-ES', {weekday: 'long', day: 'numeric', month: 'long'}), sub: [e.learned, e.good, e.bad].filter(Boolean)[0] || '', s: score(q, '', [e.good, e.bad, e.learned, e.ideas, (e.dishNames || []).join(' ')].join(' '))})));
 if (state.kb) add(t('Productos', 'Products'), state.kb.list.map(i => ({href: '#/sabores/' + i.id, ic: 'wheel', title: en() ? i.en : i.es, sub: t('Con qué combina', 'What it pairs with'), s: score(q, en() ? i.en : i.es, (i.aka || []).join(' '))})));
 add(t('Chispas', 'Sparks'), liveDocs('chispa').map(s => ({href: '#/laboratorio', ic: 'spark', title: s.text.slice(0, 70), sub: '', s: score(q, s.text)})));
 add(t('Herramientas', 'Tools'), toolList().map(x => ({href: '#/herramientas/' + x.id, ic: x.ic, title: x.name, sub: x.sub, s: score(q, x.name, x.sub)})));
 add(t('Ir a', 'Go to'), SECTIONS().map(([href, ic, title]) => ({href, ic, title, sub: '', s: score(q, title)})));
 return groups;
}

const Rec = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
let open = null;
export function openFinder(initial = '') {
 if (open) { $('#finderQ', open.el)?.focus(); return; }
 const s = sheet({title: t('Buscar en todo', 'Search everything'), wide: true, onClose: () => { open = null; }, body:
  '<div class="searchbox searchbox-big"><label class="sr" for="finderQ">' + esc(t('Buscar', 'Search')) + '</label>' + icon('search') + '<input id="finderQ" type="search" autocomplete="off" enterkeyhint="go" placeholder="' + esc(t('Platos, subrecetas, bechamel, diario, herramientas…', 'Dishes, sub-recipes, béchamel, journal, tools…')) + '" value="' + esc(initial) + '" role="combobox" aria-expanded="true" aria-controls="finderRes" aria-autocomplete="list"></div>' +
  (Rec ? '<button type="button" class="btn ghost finder-mic" data-finder-mic>' + icon('mic') + '<span>' + esc(t('Dictar', 'Dictate')) + '</span></button>' : '') +
  '<div id="finderRes" class="finder" role="listbox" aria-label="' + esc(t('Resultados', 'Results')) + '"></div><p class="fine finder-keys">' + esc(t('Flechas para moverte, Intro para abrir, Esc para cerrar. Ctrl+K desde cualquier sitio.', 'Arrows to move, Enter to open, Esc to close. Ctrl+K from anywhere.')) + ' <button type="button" class="linkbtn" data-act="keys">' + esc(t('Todos los atajos', 'All shortcuts')) + '</button></p>'});
 open = s;
 const input = $('#finderQ', s.el), res = $('#finderRes', s.el);
 let at = 0;
 const mark = () => { const items = $$('.finder-row', res); items.forEach((el, k) => { const on = k === at; el.classList.toggle('is-on', on); el.setAttribute('aria-selected', on); if (on) { input.setAttribute('aria-activedescendant', el.id); el.scrollIntoView({block: 'nearest'}); } }); };
 // Dictar la búsqueda: con las manos ocupadas, se dice «bechamel» o «mis platos con pulpo».
 s.el.addEventListener('click', e => {
  const m = e.target.closest('[data-finder-mic]'); if (!m || !Rec) return;
  try { const r = new Rec(); r.lang = en() ? 'en-GB' : 'es-ES'; r.interimResults = false; r.maxAlternatives = 1;
   m.classList.add('is-on'); m.lastChild.textContent = t('Escuchando…', 'Listening…');
   r.onresult = ev => { input.value = ev.results[0][0].transcript; input.dispatchEvent(new Event('input', {bubbles: true})); input.focus(); };
   r.onend = () => { m.classList.remove('is-on'); m.lastChild.textContent = t('Dictar', 'Dictate'); };
   r.start(); } catch {}
 });
 const paint = () => {
  const q = input.value.trim();
  if (!q) { res.innerHTML = '<p class="hint">' + esc(t('Escribe lo que buscas.', 'Type what you are looking for.')) + '</p>'; return; }
  const groups = find(q);
  let k = 0;
  res.innerHTML = groups.length ? groups.map(g => '<div class="finder-group"><p class="finder-label">' + esc(g.label) + '</p>' + g.rows.map(r => '<a class="finder-row" role="option" id="fr' + (k++) + '" href="' + esc(r.href) + '">' + icon(r.ic) + '<span><strong>' + esc(r.title) + '</strong>' + (r.sub ? '<small>' + esc(r.sub.slice(0, 110)) + '</small>' : '') + '</span></a>').join('') + '</div>').join('')
   : '<p class="hint">' + esc(t('No encuentro nada con eso. Prueba con otra palabra o pregunta en «Preguntar».', 'Nothing found. Try another word or use “Ask”.')) + '</p>';
  at = 0; mark();
 };
 input.addEventListener('input', paint);
 input.addEventListener('keydown', e => {
  const n = $$('.finder-row', res).length;
  if (e.key === 'ArrowDown' && n) { e.preventDefault(); at = (at + 1) % n; mark(); }
  if (e.key === 'ArrowUp' && n) { e.preventDefault(); at = (at - 1 + n) % n; mark(); }
  if (e.key === 'Enter') { e.preventDefault(); const el = $$('.finder-row', res)[at]; if (el) { s.close({restoreFocus: false}); location.hash = el.getAttribute('href'); } }
 });
 res.addEventListener('click', e => { if (e.target.closest('.finder-row')) s.close({restoreFocus: false}); });
 paint();
 setTimeout(() => { input.focus(); input.select(); }, 30);
}
export function startFinder() {
 document.addEventListener('keydown', e => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openFinder(); }
  else if (e.key === '/' && !typing && !document.documentElement.classList.contains('has-sheet')) { e.preventDefault(); openFinder(); }
  else if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey && !document.documentElement.classList.contains('has-sheet')) shortcut(e);
 });
 document.addEventListener('click', e => { if (e.target.closest('[data-act=finder]')) { e.preventDefault(); openFinder(); } else if (e.target.closest('[data-act=keys]')) { e.preventDefault(); keysHelp(); } });
}

// Atajos de teclado para el PC: «?» enseña la ayuda; «g» y una letra lleva a una sección (como en el correo).
export const GO_KEYS = [['h', 'hoy', 'Hoy', 'Today'], ['b', 'biblioteca', 'Biblioteca', 'Library'], ['l', 'libreta', 'Libreta', 'Notebook'], ['c', 'crear', 'Crear un plato', 'Create a dish'], ['x', 'laboratorio', 'Laboratorio', 'Lab'], ['e', 'entrenar', 'Entrenar', 'Train'], ['d', 'diario', 'Diario', 'Journal'], ['t', 'trayectoria', 'Trayectoria', 'Career'], ['s', 'sabores', 'Sabores', 'Flavours'], ['m', 'menus', 'Menús', 'Menus'], ['r', 'radar', 'Radar', 'Radar'], ['k', 'herramientas', 'Herramientas', 'Tools']];
let gAt = 0;
function shortcut(e) {
 if (e.key === '?') { e.preventDefault(); keysHelp(); return; }
 if (e.key === 'g') { gAt = Date.now(); return; }
 if (gAt && Date.now() - gAt < 1200) {
  gAt = 0;
  const k = GO_KEYS.find(x => x[0] === e.key.toLowerCase());
  if (k) { e.preventDefault(); location.hash = '#/' + k[1]; }
 }
}
export function keysHelp() {
 const row = (keys, what) => '<tr><th scope="row">' + keys.map(k => '<kbd>' + esc(k) + '</kbd>').join(' ') + '</th><td>' + esc(what) + '</td></tr>';
 sheet({title: t('Atajos de teclado', 'Keyboard shortcuts'), body: '<p class="lead">' + esc(t('Para ir más rápido en el PC. No funcionan mientras escribes en un campo.', 'To move faster on the PC. They do not work while you are typing in a field.')) + '</p>' +
  '<table class="ktable keys-table"><tbody>' + row(['Ctrl', 'K'], t('Buscar en toda la app', 'Search the whole app')) + row(['/'], t('Buscar en toda la app', 'Search the whole app')) + row(['?'], t('Esta ayuda', 'This help')) + row(['Esc'], t('Cerrar una ventana', 'Close a window')) + '</tbody></table>' +
  '<h3 class="kh3">' + esc(t('Ir a una sección: g y una letra', 'Go to a section: g then a letter')) + '</h3><table class="ktable keys-table"><tbody>' + GO_KEYS.map(k => row(['g', k[0]], en() ? k[3] : k[2])).join('') + '</tbody></table>' +
  '<h3 class="kh3">' + esc(t('En Entrenar', 'In Train')) + '</h3><table class="ktable keys-table"><tbody>' + row([t('Espacio', 'Space')], t('Dar la vuelta a la tarjeta', 'Turn the card over')) + row(['1', '2', '3'], t('No, más o menos, sí lo sabía', 'No, roughly, yes I knew it')) + row(['1', '–', '4'], t('Elegir respuesta en la práctica', 'Pick an answer in the practice')) + row(['V', 'F'], t('Verdadero o falso en la práctica', 'True or false in the practice')) + '</tbody></table>'});
}
