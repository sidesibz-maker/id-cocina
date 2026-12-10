// I+D · Radar: los avisos de tendencia, con sus fuentes. Llegan de dos sitios: del archivo radar.js que hay junto a la app
// (lo puede poner al día Claude cada mañana) y de «Buscar tendencias de hoy», que prepara la búsqueda para Claude o ChatGPT
// con internet y guarda lo que contesten. Aquí se leen, se guardan o se descartan, y cada idea se puede llevar a la libreta.
import {role, technique, norm} from '../flavor-core.js';
import {t, en, longDate, relDay, dayKey, shortDate} from '../i18n.js';
import {esc, icon, $, toast, friendly, metaRow, short} from '../ui.js';
import {state, liveTrends, markTrend, markRadarSeen, addTrends} from '../store.js';
import {radarPrompt, trendsFromReply, copy} from '../ai.js';
import {sheet} from '../ui.js';
import {trendCard, KINDS, kindLabel, heatMark, trText, trIdeas, trSources, trPlaces, emptyState, skeleton, adoptIdea, hostOf} from './shared.js';
import {go} from '../nav.js';
import {iaOn, askIa, iaMessage} from '../ia.js';
import {cleanProfile} from '../ai-core.js';
import {saveSettings, saveDoc} from '../store.js';
import {INTERESTS} from './kitchen-view.js';

// El radar es un diario por días: lo más nuevo arriba, con un resumen del día (si lo hay), cada noticia con su enlace y un buscador.
// «filter» es '' (todo), un tipo de aviso, 'guardados' o 'descartados'.
let filter = '', query = '', seenAtOpen = null, daysShown = 14;
const DAYS_STEP = 14;
export const title = params => (params[0] ? t('Aviso', 'Alert') : t('Radar', 'Radar'));

export const GROUPS = () => [
 ['producto', t('Producto y temporada', 'Produce and season'), ['producto'], 'leaf'],
 ['tecnica', t('Técnicas', 'Techniques'), ['tecnica'], 'flame'],
 ['plato', t('Platos y cartas', 'Dishes and menus'), ['plato'], 'book'],
 ['dulce', t('Dulces y bebidas', 'Sweets and drinks'), ['dulce', 'bebida'], 'drop'],
 ['escena', t('Restaurantes y premios', 'Restaurants and awards'), ['escena'], 'star'],
 ['idea', t('Ideas del día', 'Ideas of the day'), ['idea'], 'spark']
];
const groupOf = tr => GROUPS().find(g => g[2].includes(tr.kind)) || GROUPS()[2];
const isNew = tr => seenAtOpen !== null && String(tr.day) > seenAtOpen;
// Lo que te interesa (de Mi cocina): un aviso encaja si su texto lleva todas las palabras de alguno de tus temas.
const interests = () => cleanProfile(state.settings).interests;
const trWords = tr => norm([trText(tr, 'title'), trText(tr, 'summary'), trText(tr, 'adapt'), (tr.tags || []).join(' '), trIdeas(tr).map(i => i.name).join(' ')].join(' '));
const followed = tr => { const text = trWords(tr); return interests().find(x => norm(x).split(' ').filter(w => w.length > 2).every(w => text.includes(w))) || null; };
const matches = (tr, q) => !q || norm([trText(tr, 'title'), trText(tr, 'summary'), trText(tr, 'why'), trText(tr, 'adapt'), (tr.tags || []).join(' '), trPlaces(tr).join(' '), trIdeas(tr).map(i => i.name).join(' '), trSources(tr).map(s => s.name).join(' ')].join(' ')).includes(q);
// El resumen del día lo escribe la tarea diaria en window.ID_RADAR_DIAS {'AAAA-MM-DD': 'texto'}; si falta, el día sale sin resumen.
const daySummary = day => { const all = typeof window !== 'undefined' ? window.ID_RADAR_DIAS : null, v = all && typeof all === 'object' ? all[day] : ''; return typeof v === 'string' ? v.trim() : ''; };
const dayTitle = day => {
 const d = new Date(day + 'T12:00:00'), yest = dayKey(new Date(Date.now() - 86400000));
 const long = longDate(day) + (d.getFullYear() !== new Date().getFullYear() ? t(' de ', ' ') + d.getFullYear() : '');
 return day === dayKey() || day === yest ? relDay(day) + ', ' + (long.charAt(0).toLowerCase() + long.slice(1)).replace(', ', ' ') : long;
};

function interestsSheet(done) {
 let chosen = interests().slice();
 const all = () => [...new Set([...INTERESTS(), ...chosen])];
 const draw = () => all().map(x => '<button type="button" class="pill' + (chosen.includes(x) ? ' active' : '') + '" data-i="' + esc(x) + '" aria-pressed="' + chosen.includes(x) + '">' + esc(x) + '</button>').join('');
 const s = sheet({title: t('Lo que te interesa', 'What you follow'), wide: true, body: '<p class="lead">' + esc(t('Lo que elijas sale primero en el radar, con su marca, y la búsqueda de cada día le da prioridad.', 'What you choose comes first on the radar, marked, and the daily search gives it priority.')) + '</p><div class="chips" id="iList">' + draw() + '</div>' +
  '<div class="row-actions row-left"><label class="sr" for="iNew">' + esc(t('Otro tema', 'Another topic')) + '</label><input id="iNew" maxlength="60" placeholder="' + esc(t('Otro: alcachofa, cocina nikkei, Etxebarri…', 'Another: artichoke, nikkei, Etxebarri…')) + '" autocomplete="off" style="max-width:320px"><button type="button" class="btn ghost" data-act="i-add">' + icon('plus') + esc(t('Añadir', 'Add')) + '</button></div>' +
  '<div class="row-actions"><button type="button" class="btn primary" data-act="i-save">' + icon('check') + esc(t('Guardar', 'Save')) + '</button></div>'});
 const add = () => { const v = $('#iNew', s.el).value.trim().slice(0, 60); if (v && !chosen.includes(v)) chosen = [...chosen, v].slice(0, 16); $('#iNew', s.el).value = ''; $('#iList', s.el).innerHTML = draw(); };
 s.el.addEventListener('keydown', e => { if (e.target.id === 'iNew' && e.key === 'Enter') { e.preventDefault(); add(); } });
 s.el.addEventListener('click', async e => {
  const p = e.target.closest('[data-i]');
  if (p) { const v = p.dataset.i; chosen = chosen.includes(v) ? chosen.filter(x => x !== v) : [...chosen, v].slice(0, 16); p.classList.toggle('active', chosen.includes(v)); p.setAttribute('aria-pressed', chosen.includes(v)); return; }
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'i-add') add();
  if (act === 'i-save') { await saveSettings({...cleanProfile(state.settings), interests: chosen}); s.close(); toast(t('Guardado. El radar te lo pondrá primero.', 'Saved. The radar will put it first.')); done(); }
 });
}
// Una noticia: tipo y nivel, título, fuente y fecha, resumen, el enlace para leerla y, plegado, por qué te importa.
function newsCard(tr) {
 const kind = tr.kind in KINDS ? tr.kind : 'plato', sources = trSources(tr), main = sources[0], ideas = trIdeas(tr), why = trText(tr, 'why'), adapt = trText(tr, 'adapt'), mine = followed(tr);
 const hasDate = main && /^\d{4}-\d{2}-\d{2}$/.test(main.date);
 const head = metaRow([esc(kindLabel(kind)), kind === 'idea' ? '' : heatMark(tr.heat), mine ? '<span class="follow">' + icon('check') + esc(mine) + '</span>' : '', isNew(tr) ? '<span class="new">' + esc(t('Nuevo', 'New')) + '</span>' : '', tr.saved_at ? '<span class="saved-mark">' + icon('star') + esc(t('Guardado', 'Saved')) + '</span>' : ''], 'rd-kicker');
 const from = main ? metaRow([esc(main.name), hasDate ? esc(shortDate(main.date)) : ''], 'rd-from') : (kind === 'idea' ? '<span class="rd-from">' + esc(t('Idea propia para tu cocina', 'An idea for your kitchen')) + '</span>' : '');
 const more = sources.slice(1);
 const fold = why || adapt || ideas.length;
 return '<article class="rd-card" data-tid="' + esc(tr.id) + '" data-kind="' + esc(kind) + '">' + head +
  '<h3 class="rd-title">' + esc(trText(tr, 'title')) + '</h3>' + from +
  '<p class="rd-text">' + esc(trText(tr, 'summary')) + '</p>' +
  '<div class="rd-acts">' + (main ? '<a class="btn ghost rd-read" href="' + esc(main.url) + '" target="_blank" rel="noopener noreferrer">' + esc(t('Leer la noticia', 'Read the story')) + icon('out') + '</a>' : '') +
  (state.canEdit ? '<button type="button" class="btn ghost" data-act="save" aria-pressed="' + !!tr.saved_at + '">' + icon('star') + esc(tr.saved_at ? t('Guardado', 'Saved') : t('Guardar', 'Save')) + '</button><button type="button" class="btn ghost" data-act="dismiss">' + icon(tr.dismissed_at ? 'undo' : 'x') + esc(tr.dismissed_at ? t('Recuperar', 'Restore') : t('Descartar', 'Dismiss')) + '</button>' : '') + '</div>' +
  (more.length ? '<p class="fine rd-others">' + esc(t('Otras fuentes: ', 'Other sources: ')) + more.map(s => '<a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.name) + '</a>').join(', ') + '</p>' : '') +
  (fold ? '<details class="rd-why"><summary>' + esc(t('Por qué te importa', 'Why it matters to you')) + '</summary><div class="rd-why-body">' + (why ? '<p>' + esc(why) + '</p>' : '') + (adapt ? '<p>' + esc(adapt) + '</p>' : '') +
   ideas.map((idea, k) => '<div class="rd-idea"><strong>' + esc(idea.name) + '</strong>' + (idea.line ? '<p>' + esc(idea.line) + '</p>' : '') + (state.canEdit ? '<button type="button" class="btn ghost" data-adopt="' + k + '">' + icon('book') + esc(t('Llevar a la libreta', 'Add to notebook')) + '</button>' : '') + '</div>').join('') +
   '<a class="linkbtn" href="#/radar/' + esc(tr.id) + '">' + esc(t('Abrir el aviso entero', 'Open the full alert')) + '</a></div></details>' : '') + '</article>';
}
// Lo que se enseña ahora: según la vista (todo, tipo, guardados, descartados) y la búsqueda.
function pool() {
 const q = norm(query.trim());
 const base = filter === 'descartados' ? state.trends.filter(x => x.dismissed_at) : filter === 'guardados' ? liveTrends().filter(x => x.saved_at) : liveTrends().filter(x => !filter || x.kind === filter);
 return base.filter(x => matches(x, q)).slice().sort((a, b) => (String(a.day) < String(b.day) ? 1 : String(a.day) > String(b.day) ? -1 : 0));
}
const countText = list => (query.trim() ? (list.length === 1 ? t('1 noticia coincide', '1 story matches') : list.length + t(' noticias coinciden', ' stories match')) : '');
function body() {
 const found = pool(), q = query.trim(), days = [];
 for (const x of found) { const last = days[days.length - 1]; if (last && last[0] === x.day) last[1].push(x); else days.push([x.day, [x]]); }
 if (!days.length) return q ? emptyState('search', t('Nada con «', 'Nothing for “') + q + t('»', '”'), t('Prueba con otra palabra: un producto, una técnica o un restaurante.', 'Try another word: a product, a technique or a restaurant.')) :
  filter === 'guardados' ? emptyState('star', t('Aún no has guardado nada', 'Nothing saved yet'), t('Pulsa «Guardar» en una noticia y la tendrás aquí a mano.', 'Press “Save” on a story and you will have it here.')) :
  emptyState('radar', t('Nada en este tipo todavía', 'Nothing of this kind yet'), t('Prueba con «Todo» para ver todos los días.', 'Try “All” to see every day.'));
 const shown = q ? days : days.slice(0, daysShown);
 return shown.map(([day, items]) => { const sum = daySummary(day); return '<section class="rd-day" data-day="' + esc(day) + '" aria-labelledby="rd-' + esc(day) + '"><h2 class="rd-date" id="rd-' + esc(day) + '">' + esc(dayTitle(day)) + '</h2>' + (sum ? '<p class="rd-sum">' + esc(sum) + '</p>' : '') + '<div class="rd-list">' + items.map(newsCard).join('') + '</div></section>'; }).join('') +
  (days.length > shown.length ? '<p class="center"><button type="button" class="btn ghost rd-moredays" data-act="more-days">' + esc(t('Ver días anteriores', 'See earlier days')) + '</button></p>' : '');
}
function controls(live) {
 const kinds = Object.keys(KINDS).filter(k => live.some(x => x.kind === k) || filter === k), saved = live.filter(x => x.saved_at).length;
 const tabs = [['', t('Todo', 'All')], ...kinds.map(k => [k, kindLabel(k)]), ['guardados', t('Guardados', 'Saved') + (saved ? ' (' + saved + ')' : '')]];
 return '<div class="rd-bar"><label class="sr" for="radarQ">' + esc(t('Buscar en el radar', 'Search the radar')) + '</label><div class="searchbox radar-q">' + icon('search') + '<input id="radarQ" type="search" value="' + esc(query) + '" placeholder="' + esc(t('Buscar: alcachofa, brasa, Etxebarri…', 'Search: artichoke, charcoal, Etxebarri…')) + '" autocomplete="off" enterkeyhint="search"></div>' +
  '<p class="fine rd-count" id="radarCount" role="status" aria-live="polite">' + esc(countText(pool())) + '</p>' +
  '<div class="seg rd-filters" role="group" aria-label="' + esc(t('Filtrar por tipo', 'Filter by kind')) + '">' + tabs.map(([id, label]) => '<button type="button" class="seg-btn' + (filter === id ? ' active' : '') + '" data-filter="' + esc(id) + '" aria-pressed="' + (filter === id) + '">' + (id === 'guardados' ? icon('star') : '') + esc(label) + '</button>').join('') + '</div>' +
  '<button type="button" class="btn ghost radar-follow" data-act="interests">' + icon('star') + esc(interests().length ? t('Te interesa: ', 'You follow: ') + interests().slice(0, 3).join(', ') + (interests().length > 3 ? '…' : '') : t('Elegir lo que te interesa', 'Choose what you follow')) + '</button></div>';
}
function list() {
 const all = state.trends, hidden = all.filter(x => x.dismissed_at).length, live = liveTrends();
 if (seenAtOpen === null) seenAtOpen = state.seen || '';
 const newest = all.reduce((m, x) => (String(x.day) > m ? String(x.day) : m), '');
 let html = '<header class="page-head"><h1>' + esc(t('Radar', 'Radar')) + '</h1><p>' + esc(t('Lo que pasa en el mundo de la cocina, día a día: un resumen y el enlace para leer cada noticia.', 'What is happening in the kitchen world, day by day: a summary and the link to read each story.')) + '</p>' +
  (newest ? '<p class="fine rd-updated">' + esc(t('Última actualización: ', 'Last updated: ') + longDate(newest)) + '</p>' : '') +
  '<div class="row-actions row-left"><button type="button" class="btn primary" data-act="search">' + icon('search') + esc(t('Buscar tendencias de hoy', 'Find today\'s trends')) + '</button>' + (iaOn() ? '<button type="button" class="btn ghost" data-act="search-manual">' + esc(t('Hacerlo copiando y pegando', 'Do it by copy and paste')) + '</button>' : '') + '</div></header>';
 if (filter === 'descartados') {
  const gone = all.filter(x => x.dismissed_at);
  return html + '<button type="button" class="back linkback" data-filter="">' + icon('left') + esc(t('Volver al radar', 'Back to the radar')) + '</button><h2 class="group-title">' + esc(t('Descartados', 'Dismissed')) + '<small>' + gone.length + '</small></h2><div id="radarBody">' + body() + '</div>';
 }
 if (!live.length) {
  return html + (!state.loaded && !state.loadError ? skeleton(3) : emptyState('radar', t('Aún no hay avisos', 'No alerts yet'), iaOn() ? t('Pulsa «Buscar tendencias de hoy» y ChatGPT buscará en internet lo que se mueve.', 'Press “Find today\'s trends” and ChatGPT will search the internet.') : t('Pulsa «Buscar tendencias de hoy»: la app prepara la búsqueda, tú la pegas en Claude o en ChatGPT y traes aquí lo que encuentren.', 'Press “Find today\'s trends”: the app prepares the search, you paste it into Claude or ChatGPT and bring back what they find.'))) +
   (hidden ? '<p class="fine center"><button type="button" class="linkbtn" data-filter="descartados">' + esc(t('Ver descartados', 'See dismissed')) + ' (' + hidden + ')</button></p>' : '');
 }
 html += controls(live) + '<div id="radarBody">' + body() + '</div>';
 if (hidden) html += '<p class="fine center"><button type="button" class="linkbtn" data-filter="descartados">' + esc(t('Ver descartados', 'See dismissed')) + ' (' + hidden + ')</button></p>';
 return html;
}

function ideaCard(idea, k) {
 const comps = (Array.isArray(idea.components) ? idea.components : []).slice(0, 7).map(c => {
  const items = (Array.isArray(c?.items) ? c.items : []).map(x => (typeof x === 'string' ? x : x?.name || x?.n)).filter(Boolean);
  const techs = (Array.isArray(c?.techniques) ? c.techniques : []).map(technique).filter(Boolean).map(x => (en() ? x.en : x.es));
  const r = role(c?.role);
  return '<li><span class="comp-role">' + esc(en() ? r.en : r.es) + '</span><span><strong>' + esc(c?.name || items[0] || '') + '</strong>' + (techs.length ? ', ' + esc(techs.join(', ')) : '') + (items.length ? '<br><small>' + esc(items.join(', ')) + '</small>' : '') + '</span></li>';
 }).join('');
 return '<article class="idea-card"><h3>' + esc(idea.name) + '</h3>' + (idea.line ? '<p>' + esc(idea.line) + '</p>' : '') + (comps ? '<ul class="comp-list">' + comps + '</ul>' : '') +
  (state.canEdit ? '<button type="button" class="btn primary" data-adopt="' + k + '">' + icon('book') + esc(t('Llevar a la libreta', 'Add to notebook')) + '</button>' : '') + '</article>';
}

function detail(id) {
 const tr = state.trends.find(x => x.id === id);
 if (!tr) return '<a class="back" href="#/radar">' + icon('left') + esc(t('Radar', 'Radar')) + '</a>' + (state.loaded || state.loadError ? emptyState('radar', t('Este aviso ya no está', 'This alert is no longer here'), t('Puede que sea de hace tiempo. Mira el radar de hoy.', 'It may be an old one. Have a look at today\'s radar.'), '<a class="btn primary" href="#/radar">' + esc(t('Ir al radar', 'Go to the radar')) + '</a>') : skeleton(3));
 const ideas = trIdeas(tr), sources = trSources(tr), places = trPlaces(tr), why = trText(tr, 'why'), adapt = trText(tr, 'adapt');
 let html = '<a class="back" href="#/radar">' + icon('left') + esc(t('Radar', 'Radar')) + '</a><article class="story">';
 html += '<h1>' + esc(trText(tr, 'title')) + '</h1>' + metaRow([esc(kindLabel(tr.kind)), tr.kind === 'idea' ? '' : heatMark(tr.heat), esc(relDay(tr.day))], 'kicker story-meta') + '<p class="story-lead">' + esc(trText(tr, 'summary')) + '</p>';
 if (why) html += '<section class="story-sec"><h2>' + esc(t('Por qué ahora', 'Why now')) + '</h2><p>' + esc(why) + '</p></section>';
 if (places.length) html += '<section class="story-sec"><h2>' + esc(t('Dónde se ve', 'Where it shows up')) + '</h2><div class="chips">' + places.map(p => '<span class="chip chip-static">' + esc(p) + '</span>').join('') + '</div></section>';
 if (adapt) html += '<section class="story-sec adapt"><h2>' + icon('pan') + esc(t('En tu cocina', 'In your kitchen')) + '</h2><p>' + esc(adapt) + '</p></section>';
 if (ideas.length) html += '<section class="story-sec"><h2>' + esc(ideas.length === 1 ? t('Una idea de plato', 'A dish idea') : t('Ideas de plato', 'Dish ideas')) + '</h2><div class="idea-list">' + ideas.map(ideaCard).join('') + '</div></section>';
 if (sources.length) html += '<section class="story-sec"><h2>' + esc(t('Fuentes', 'Sources')) + '</h2><ul class="sources">' + sources.map(s => '<li><a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.name) + icon('out') + '</a><small>' + esc(hostOf(s.url)) + (/^\d{4}-\d{2}-\d{2}$/.test(s.date) ? ', ' + esc(shortDate(s.date)) : '') + '</small></li>').join('') + '</ul></section>';
 if (state.canEdit) {
  html += '<div class="story-actions"><button type="button" class="btn ' + (tr.saved_at ? 'primary' : 'ghost') + '" data-act="save" aria-pressed="' + !!tr.saved_at + '">' + icon('star') + esc(tr.saved_at ? t('Guardado', 'Saved') : t('Guardar', 'Save')) + '</button><button type="button" class="btn ghost" data-act="spark">' + icon('spark') + esc(t('A mi cuaderno de chispas', 'To my spark notebook')) + '</button>' +
   '<a class="btn ghost" href="#/crear/ideas/' + esc(tr.id) + '">' + icon('spark') + esc(t('Más ideas con esto', 'More ideas from this')) + '</a>' +
   '<button type="button" class="btn ghost" data-act="dismiss">' + icon(tr.dismissed_at ? 'undo' : 'x') + esc(tr.dismissed_at ? t('Recuperar', 'Restore') : t('No me interesa', 'Not for me')) + '</button></div>';
 }
 // El siguiente aviso del mismo tema, para leer seguido.
 const g = groupOf(tr), same = liveTrends().filter(x => g[2].includes(x.kind)), at = same.findIndex(x => x.id === tr.id), next = same.length > 1 ? same[(at + 1) % same.length] : null;
 if (next) html += '<a class="story-next" href="#/radar/' + esc(next.id) + '"><small>' + esc(t('Siguiente en ', 'Next in ') + g[1]) + '</small><strong>' + esc(trText(next, 'title')) + '</strong></a>';
 return html + '</article>';
}

// Buscar tendencias: la app prepara la búsqueda (con tu cocina y lo que ya ha salido) y guarda lo que encuentren.
function searchSheet(root) {
 const s = sheet({title: t('Buscar tendencias de hoy', 'Find today\'s trends'), wide: true, body:
  '<p class="lead">' + esc(t('La búsqueda la hace Claude o ChatGPT con internet: copia la petición, pégala allí y pega aquí lo que conteste.', 'Claude or ChatGPT do the search on the internet: copy the request, paste it there and paste the answer here.')) + '</p>' +
  '<div class="row-actions row-left"><button type="button" class="btn primary" data-act="copy">' + icon('copy') + esc(t('1. Copiar la búsqueda', '1. Copy the search')) + '</button><a class="btn ghost" href="https://claude.ai/new" data-chat target="_blank" rel="noopener noreferrer">' + esc(t('Preguntar a Claude', 'Ask Claude')) + icon('out') + '</a><a class="btn ghost" href="https://chatgpt.com/" data-chat target="_blank" rel="noopener noreferrer">' + esc(t('Preguntar a ChatGPT', 'Ask ChatGPT')) + icon('out') + '</a></div>' +
  '<label class="mini" for="radarReply">' + esc(t('2. Pega aquí la respuesta', '2. Paste the answer here')) + '</label><textarea id="radarReply" rows="6" placeholder="' + esc(t('Pega la respuesta entera, tal cual', 'Paste the whole answer as it is')) + '"></textarea>' +
  '<div class="row-actions"><button type="button" class="btn ghost" data-paste="radarReply" data-then="[data-act=add]">' + icon('copy') + esc(t('Pegar y leer', 'Paste and read')) + '</button><button type="button" class="btn primary" data-act="add">' + icon('plus') + esc(t('3. Añadir al radar', '3. Add to the radar')) + '</button></div>'});
 s.el.addEventListener('click', async e => {
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'copy') { const done = await copy(radarPrompt()); toast(done ? t('Búsqueda copiada. Pégala en Claude o en ChatGPT.', 'Search copied. Paste it into Claude or ChatGPT.') : t('No se pudo copiar. Prueba otra vez.', 'It could not be copied. Please try again.'), done ? 'info' : 'error'); }
  if (act === 'add') {
   const found = trendsFromReply($('#radarReply', s.el).value);
   if (!found.length) { toast(t('No encuentro avisos en ese texto. Pega la respuesta entera.', 'I cannot find alerts in that text. Paste the whole answer.'), 'error'); return; }
   try { const n = addTrends(found); s.close(); filter = ''; toast(n ? t('Radar al día: ' + n + ' avisos nuevos.', 'Radar updated: ' + n + ' new alerts.') : t('Esos avisos ya estaban en el radar.', 'Those alerts were already on the radar.')); if (root.isConnected) root.innerHTML = list(); }
   catch (err) { toast(friendly(err), 'error'); }
  }
 });
}
export const render = params => (params[0] ? detail(params[0]) : list());

export function mount(root, params) {
 const id = params[0], tr = id && state.trends.find(x => x.id === id);
 if (!id) setTimeout(() => { if (root.isConnected && root.classList.contains('view-radar')) markRadarSeen(); }, 1200);
 root.addEventListener('input', e => { if (e.target.id !== 'radarQ') return; query = e.target.value; const b = $('#radarBody', root), c = $('#radarCount', root); if (b) b.innerHTML = body(); if (c) c.textContent = countText(pool()); });
 root.addEventListener('click', async e => {
  if (e.target.closest('[data-act=interests]')) { interestsSheet(() => { if (root.isConnected) root.innerHTML = list(); }); return; }
  const f = e.target.closest('[data-filter]');
  if (f) { filter = f.dataset.filter; daysShown = DAYS_STEP; root.innerHTML = list(); return; }
  if (e.target.closest('[data-act=more-days]')) { daysShown += DAYS_STEP; const b = $('#radarBody', root); if (b) b.innerHTML = body(); return; }
  if (e.target.closest('[data-act=search-manual]')) { searchSheet(root); return; }
  const sb = e.target.closest('[data-act=search]');
  if (sb && !iaOn()) { searchSheet(root); return; }
  if (sb) {
   // Con ChatGPT conectado busca él solo en internet; tarda un poco porque lee varias fuentes.
   sb.disabled = true; sb.classList.add('is-busy'); sb.lastChild.textContent = t('Buscando en internet… (puede tardar un minuto)', 'Searching the internet… (may take a minute)');
   try {
    const found = trendsFromReply(await askIa({text: radarPrompt(), web: true}));
    if (!found.length) throw Object.assign(Error('empty'), {kind: 'empty'});
    const n = addTrends(found); filter = '';
    toast(n ? t('Radar al día: ' + n + ' avisos nuevos.', 'Radar updated: ' + n + ' new alerts.') : t('No hay avisos nuevos desde la última búsqueda.', 'No new alerts since the last search.'));
    if (root.isConnected) root.innerHTML = list();
   } catch (err) { toast(iaMessage(err), 'error', 7000); if (sb.isConnected) { sb.disabled = false; sb.classList.remove('is-busy'); sb.lastChild.textContent = t('Buscar tendencias de hoy', 'Find today\'s trends'); } }
   return;
  }
  const card = e.target.closest('[data-tid]'), item = card ? state.trends.find(x => x.id === card.dataset.tid) : tr;
  if (!item) return;
  const adopt = e.target.closest('[data-adopt]');
  if (adopt) { const idea = trIdeas(item)[Number(adopt.dataset.adopt)]; if (!idea) return; adopt.disabled = true; await adoptIdea(idea, {kind: 'radar', trend_id: item.id, title: item.title}); if (adopt.isConnected) adopt.disabled = false; return; }
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (!act) return;
  try {
   if (act === 'spark') { await saveDoc('chispa', null, {text: trText(item, 'title') + '. ' + (trText(item, 'adapt') || trText(item, 'summary')), from: {kind: 'radar', id: item.id}}); toast(t('Guardada en tu cuaderno de chispas (Laboratorio).', 'Saved to your spark notebook (Lab).')); return; }
   if (act === 'save') { const was = !!item.saved_at; await markTrend(item.id, {saved_at: was ? null : new Date().toISOString()}); toast(was ? t('Quitado de guardados.', 'Removed from saved.') : t('Guardado en tu radar.', 'Saved to your radar.')); }
   if (act === 'dismiss') {
    const undo = !!item.dismissed_at;
    await markTrend(item.id, {dismissed_at: undo ? null : new Date().toISOString()});
    toast(undo ? t('Recuperado.', 'Restored.') : t('Descartado: el radar lo tendrá en cuenta.', 'Dismissed: the radar will take note.'));
    if (!undo && tr) go('radar');
   }
  } catch (err) {
   toast(friendly(err), 'error');
  }
 });
 // Lo «nuevo» se marca hasta salir del radar (ir a un aviso y volver no lo borra).
 return () => { if (!/^#\/?radar/.test(location.hash)) seenAtOpen = null; };
}
