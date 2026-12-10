// Prueba de Entrenar = La escuela: el contador, el mapa, la clase para leer, la práctica, la prueba del módulo y el examen
// sorpresa; y, en «Más práctica», lo de siempre: tarjetas sacadas de la Biblioteca, dar la vuelta, responder, que lo
// fallado vuelva mañana y lo sabido más tarde, temas, racha y el reto de la semana en la portada.
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
const require = createRequire(import.meta.url);
const {chromium} = require('playwright');
const url = new URL('./salida/ID Cocina/ID Cocina.html', import.meta.url).href;
const fails = [], ok = (c, m) => { if (!c) fails.push(m); }, wait = ms => new Promise(r => setTimeout(r, ms));
const browser = await chromium.launch();
const page = await (await browser.newContext({viewport: {width: 1280, height: 900}})).newPage(), errors = [];
page.on('pageerror', e => errors.push(String(e)));
const go = async h => { await page.evaluate(x => { location.hash = x; }, h); await wait(350); };
const more = async pg => { await pg.waitForSelector('.esc-more'); if (!(await pg.locator('#escMore[open]').count())) await pg.click('#escMore > summary'); await pg.waitForSelector('#escMoreBody > *'); };
const day = (n = 0) => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
await page.goto(url); await page.waitForSelector('.hello h1');
ok((await page.textContent('.rail')).includes('Entrenar'), 'el menú no tiene Entrenar');
await page.click('.rail a[href="#/entrenar"]'); await page.waitForSelector('.esc-counter'); await more(page); await page.waitForSelector('.trcard');
ok(await page.locator('[data-mode=examen].active').count() === 1 && await page.locator('.trexam').count() === 1, 'Entrenar no empieza en modo examen');
await page.click('[data-mode=rapido]'); await page.waitForSelector('[data-tr=flip]');
ok(Number((await page.textContent('.stats .stat:nth-child(2) strong')).split('/')[1]) > 300, 'hay pocas tarjetas');
ok(!(await page.isVisible('.tra')), 'la respuesta sale antes de darle la vuelta');
await page.click('[data-tr=flip]'); ok(await page.isVisible('.tra'), 'no da la vuelta a la tarjeta');
const q1 = await page.textContent('.trq');
await page.click('[data-tr="2"]'); await wait(250);
ok((await page.textContent('.trq')) !== q1, 'no pasa a la siguiente tarjeta');
await page.keyboard.press(' '); await wait(100); ok(await page.isVisible('.tra'), 'el espacio no da la vuelta');
await page.keyboard.press('1'); await wait(250);
const st = await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('id-cocina-v1')).docs).find(d => d.id === 'repaso:estado'));
const vals = Object.values(st.cards);
ok(vals.length === 2, 'no guarda las respuestas: ' + vals.length);
ok(vals.some(v => v.box === 1 && v.due === day(1)) && vals.some(v => v.box === 0 && v.due === day(1)), 'las fechas de repaso no son las esperadas: ' + JSON.stringify(vals));
ok(st.streak === 1 && st.last === day(), 'no lleva la racha');
// Temas
await page.click('[data-cat=temperaturas]'); await wait(200);
ok((await page.textContent('.trmeta')).includes('Temperaturas'), 'el tema no filtra las tarjetas');
// Lo que toca hoy sale en la portada
await page.evaluate(d => { const v = JSON.parse(localStorage.getItem('id-cocina-v1')); const s = v.docs['repaso:estado']; for (const k of Object.keys(s.cards)) s.cards[k].due = d; localStorage.setItem('id-cocina-v1', JSON.stringify(v)); }, day());
await page.reload(); await wait(500); await go('#/hoy'); await page.waitForSelector('.craft');
ok((await page.textContent('.craft')).includes('La escuela') && (await page.textContent('.craft')).includes('Higiene y seguridad'), 'la portada no habla de la escuela: ' + await page.textContent('.craft'));
// Reto de la semana: sale en la portada y, al cumplirlo, sube el nivel de la técnica
const ch = await page.textContent('.craft-challenge');
ok(ch.includes('Reto de la semana'), 'la portada no propone el reto de la semana');
await page.click('[data-act=challenge-done]'); await wait(600);
const perfil = await page.evaluate(() => JSON.parse(localStorage.getItem('id-cocina-v1')).docs['carrera:perfil']);
ok(perfil && Object.values(perfil.skills || {}).some(v => v === 1) && Object.keys(perfil.challenges || {}).length === 1, 'cumplir el reto no sube el nivel: ' + JSON.stringify(perfil));
ok((await page.textContent('.craft-challenge')).includes('Hecho'), 'el reto no queda como hecho');
// Tus recetas: tarjetas de tus subrecetas y tus platos listos
await page.evaluate(() => { const v = JSON.parse(localStorage.getItem('id-cocina-v1')); v.subs = [{id: 's1', name: 'Romesco', items: [{n: 'Ñora', q: '6'}, {n: 'Almendra', q: '80 g'}], yield: '700 g', method: 'Asar y majar.', version: 1, updated_at: '2026-11-20T10:00:00Z'}]; v.dishes = [{id: 'd9', name: 'Calamar', status: 'carta', course: 'principal', plating: 'Romesco debajo, calamar encima.', components: [{id: 'c', role: 'principal', name: 'Calamar', techniques: [], items: [{n: 'Calamar', q: '150 g'}]}], tests: [], images: [], version: 1, updated_at: '2026-11-20T10:00:00Z'}]; localStorage.setItem('id-cocina-v1', JSON.stringify(v)); });
await page.reload(); await wait(500); await go('#/entrenar'); await more(page); await page.click('[data-mode=rapido]'); await wait(150); await page.click('[data-cat=mias]'); await wait(200);
ok((await page.textContent('.trmeta')).includes('Tus recetas') && (await page.textContent('.trmeta')).includes('de 3'), 'no hay tarjetas de tus recetas: ' + await page.textContent('.trcard'));
// Examen de una ruta
await go('#/entrenar/ruta/salsas'); await page.waitForSelector('.tronly');
ok((await page.textContent('.tronly')).includes('Examen de la ruta'), 'el examen de la ruta no sale');
ok(await page.locator('.trq').count() === 1, 'el examen de la ruta no trae tarjetas');
// Tarjetas propias
await go('#/entrenar'); await more(page); await page.waitForSelector('#trNew');
await page.fill('#trQ', '¿Temperatura del aceite para mi tempura?'); await page.fill('#trA', '175 °C'); await page.click('#trNew button[type=submit]'); await wait(400);
ok((await page.textContent('.trmine')).includes('mi tempura'), 'la tarjeta propia no se guarda');
await page.click('[data-cat=mias]'); await wait(200);
let mine = false; for (let k = 0; k < 20 && !mine; k++) { mine = (await page.textContent('#trCard')).includes('mi tempura'); if (!mine && await page.locator('[data-tr=flip]').count()) { await page.click('[data-tr=flip]'); await page.click('[data-tr="2"]'); await wait(100); } else if (!mine) break; }
ok(mine, 'la tarjeta propia no sale en el repaso');
// Dominio por tema
await go('#/entrenar'); await more(page); ok(await page.locator('.tmastery li').count() >= 4, 'no sale cuánto dominas de cada tema');
// ---------- Examen ----------
const TEMPS = {'Vacuno y cordero, poco hecho': '51 °C', 'Vacuno y cordero, al punto': '55 °C', 'Cerdo jugoso': '63 °C', 'Aves, a corazón': '73 °C', 'Pescado jugoso, nacarado': '48 °C', 'Crema inglesa': '83 °C', 'Fritura': '175 °C', 'Mantener en caliente': '65 °C o más', 'Mantener en frío': '4 °C o menos', 'Abatir': 'de 60 a 10 °C en menos de 2 horas', 'Regenerar, a corazón': '72 °C', 'Agar: cuaja al bajar de': '40 °C y aguanta hasta 80 °C', 'Gelatina: fundir sin hervir, a': '65 °C'};
await page.reload(); await wait(500); await go('#/entrenar'); await more(page); await page.waitForSelector('.trexam');
await page.click('[data-cat=temperaturas]'); await page.waitForSelector('.trexam .trq');
let opened = 0, tested = 0, rightOpen = 0;
for (let k = 0; k < 10; k++) {
 const q = await page.textContent('.trexam .trq');
 if (await page.locator('#exA').count()) {
  const key = Object.keys(TEMPS).find(x => q.startsWith(x));
  await page.fill('#exA', key ? TEMPS[key] : '60 °C'); await page.click('#exForm button[type=submit]'); await page.waitForSelector('.exfb');
  opened++;
  if ((await page.textContent('.exverdict')).includes('Bien')) rightOpen++;
  ok((await page.textContent('.exfb')).includes('La respuesta') && (await page.textContent('.exfb')).includes('Por qué'), 'la corrección no enseña la respuesta y el porqué');
 } else {
  await page.click('button.exopt[data-opt="0"]'); await page.waitForSelector('.exfb');
  tested++;
  ok(await page.locator('.exopt.is-right').count() === 1, 'la pregunta de elegir no marca la correcta');
 }
 await page.click('[data-ex=next]'); await wait(120);
}
ok(opened > 0 && tested >= 0, 'el examen no trae preguntas a desarrollar');
ok(rightOpen === opened, 'una respuesta correcta no sale como «Bien»: ' + rightOpen + ' de ' + opened);
await page.waitForSelector('.exres');
ok(/\d/.test(await page.textContent('.exres .exbig')), 'el examen no da nota final');
const exams = await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('id-cocina-v1')).docs).filter(d => d.type === 'examen'));
ok(exams.length === 1 && exams[0].n === 10, 'el examen no se guarda: ' + JSON.stringify(exams));
await page.click('[data-ex=new]'); await page.waitForSelector('.trexam .trq');
ok((await page.textContent('.exlast')).includes('Tus últimos exámenes'), 'no enseña los últimos exámenes');
// Una respuesta en blanco («No lo sé») se corrige como mal y enseña la respuesta
for (let k = 0; k < 10 && !(await page.locator('#exA').count()); k++) { await page.click('button.exopt[data-opt="0"]'); await page.click('[data-ex=next]'); await wait(80); }
if (await page.locator('#exA').count()) { await page.click('[data-ex=skip]'); await page.waitForSelector('.exfb'); ok((await page.textContent('.exverdict')).includes('Mal'), '«No lo sé» no sale como mal'); }
// Con ChatGPT: corrige el «jefe examinador»
const ctx2 = await browser.newContext({viewport: {width: 390, height: 844}}); const p2 = await ctx2.newPage();
let asked = null;
await ctx2.route('https://api.openai.com/v1/responses', r => (asked = r.request().postDataJSON(), r.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({output: [{type: 'message', content: [{type: 'output_text', text: JSON.stringify({nota: 7, veredicto: 'casi', aciertos: ['La temperatura'], falta: ['El reposo'], explicacion: 'Explicación del jefe examinador.', truco: 'Truco para recordarlo.'})}]}]})})));
await p2.goto(url); await p2.waitForSelector('.hello h1');
await p2.evaluate(() => localStorage.setItem('id-cocina-ia', JSON.stringify({key: 'sk-proj-prueba0123456789abcdefghijklmnop', daily: false})));
await p2.reload(); await p2.waitForSelector('.hello h1'); await p2.evaluate(() => { location.hash = '#/entrenar'; }); await more(p2); await p2.waitForSelector('.trexam');
await p2.click('[data-cat=fallos]'); await p2.waitForSelector('#exA');
await p2.fill('#exA', 'Bajo el fuego y lo dejo reposar.'); await p2.click('#exForm button[type=submit]'); await p2.waitForSelector('.exfb');
const fb = await p2.textContent('.exfb');
ok(fb.includes('Casi') && fb.includes('7') && fb.includes('Explicación del jefe examinador') && fb.includes('Truco para recordarlo') && fb.includes('El reposo'), 'la corrección con ChatGPT no sale: ' + fb.slice(0, 200));
ok(/Respuesta del cocinero: Bajo el fuego/.test(JSON.stringify(asked || {})), 'no manda tu respuesta a ChatGPT');
ok(await p2.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'el examen se sale en el móvil');
await ctx2.close();
// ---------- Examen de una ruta: logro y certificado ----------
const ctx3 = await browser.newContext({viewport: {width: 1280, height: 900}}); const p3 = await ctx3.newPage();
await ctx3.route('https://api.openai.com/v1/responses', r => r.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({output: [{type: 'message', content: [{type: 'output_text', text: JSON.stringify({nota: 10, veredicto: 'bien', aciertos: ['Todo'], falta: [], explicacion: 'Bien.', truco: 'Sigue así.'})}]}]})}));
await p3.goto(url); await p3.waitForSelector('.hello h1');
await p3.evaluate(() => localStorage.setItem('id-cocina-ia', JSON.stringify({key: 'sk-proj-prueba0123456789abcdefghijklmnop', daily: false})));
await p3.reload(); await p3.waitForSelector('.hello h1');
let gotCert = false, sawHint = false;
for (let round = 0; round < 4 && !gotCert; round++) {
 await p3.evaluate(() => { location.hash = '#/hoy'; }); await wait(150); await p3.evaluate(() => { location.hash = '#/entrenar/ruta/salsas'; }); await p3.waitForSelector('.trexam .trq, .exres'); if (await p3.locator('.exres').count()) { await p3.click('[data-ex=new]'); await p3.waitForSelector('.trexam .trq'); }
 for (let k = 0; k < 10; k++) {
  if (await p3.locator('#exA').count()) { await p3.fill('#exA', 'Respuesta completa.'); await p3.click('#exForm button[type=submit]'); }
  else { const n = await p3.locator('button.exopt').count(); await p3.locator('button.exopt').nth(k % Math.max(1, n)).click(); }
  await p3.waitForSelector('.exfb'); await p3.click('[data-ex=next]'); await wait(80);
  if (await p3.locator('.exres').count()) break;
 }
 await p3.waitForSelector('.exres');
 gotCert = await p3.locator('.excert').count() > 0; sawHint = sawHint || (await p3.textContent('.exres')).includes('Con un 7 o más');
}
console.log('examen de ruta: ' + (gotCert ? 'certificado' : 'sin certificado (nota baja)'));
ok(gotCert || sawHint, 'el examen de la ruta no habla del certificado');
if (gotCert) {
 const wins = await p3.evaluate(() => Object.values(JSON.parse(localStorage.getItem('id-cocina-v1')).docs).filter(d => d.type === 'logro'));
 ok(wins.length === 1 && wins[0].route === 'salsas' && wins[0].title.includes('Ruta'), 'la ruta superada no queda en los logros: ' + JSON.stringify(wins));
 await p3.evaluate(() => { window.print = () => { window.__cert = document.getElementById('printFicha').innerText; }; });
 await p3.click('[data-ex=cert]'); await p3.waitForFunction(() => window.__cert);
 ok((await p3.evaluate(() => window.__cert)).includes('Certificado de aprendizaje'), 'el certificado no se imprime');
 await p3.evaluate(() => { location.hash = '#/trayectoria'; }); await p3.waitForSelector('[data-act=dossier]');
 await p3.evaluate(() => { window.print = () => { window.__dossier = document.getElementById('printFicha').innerText; }; });
 await p3.click('[data-act=dossier]'); await p3.waitForFunction(() => window.__dossier, null, {timeout: 8000}).catch(() => {});
 const dos = await p3.evaluate(() => window.__dossier || '');
 ok(dos.includes('Formación continua') && dos.includes('Rutas superadas'), 'el dossier no lleva tu formación en la app: ' + dos.slice(0, 200));
}
await ctx3.close();
// ---------- La escuela ----------
const QS = new Map();
for (const n of [1, 2, 3, 4, 5, 6, 7]) for (const m of JSON.parse(readFileSync(new URL('./src/escuela/n' + n + '.json', import.meta.url), 'utf8'))) for (const q of m.preguntas) QS.set(q.q, q);
const ctx4 = await browser.newContext({viewport: {width: 1280, height: 900}}); const sp = await ctx4.newPage(); sp.on('pageerror', e => errors.push(String(e)));
const clickText = (pg, sel, txt) => pg.evaluate(([s2, x]) => [...document.querySelectorAll(s2)].find(b => (b.querySelector('.esc-opt-t') || b).textContent === x).click(), [sel, txt]);
const stateOf = pg => pg.evaluate(() => JSON.parse(localStorage.getItem('id-cocina-v1')).docs['escuela:estado'] || null);
const patchState = (pg, src) => pg.evaluate(code => { const v = JSON.parse(localStorage.getItem('id-cocina-v1')); const s2 = v.docs['escuela:estado'] || (v.docs['escuela:estado'] = {id: 'escuela:estado', type: 'escuela', version: 1, created_at: new Date().toISOString()}); new Function('s', 'day', code)(s2, (n = 0) => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }); localStorage.setItem('id-cocina-v1', JSON.stringify(v)); }, src);
// Responde una sesión entera: bien (con el solucionario del JSON) o mal a propósito. Devuelve lo visto.
async function runSet(pg, right) {
 const seen = {ordena: 0, fails: 0, repasar: 0};
 for (let k = 0; k < 40; k++) {
  await pg.waitForSelector('.esc-qt, .esc-res');
  if (await pg.locator('.esc-res').count()) break;
  const q = QS.get((await pg.textContent('.esc-qt')).trim());
  if (!q) { fails.push('pregunta desconocida: ' + await pg.textContent('.esc-qt')); break; }
  if (q.tipo === 'ordena') {
   seen.ordena++;
   const order = right ? q.opts : [...q.opts].reverse();
   for (const o of order) await clickText(pg, '[data-es=oadd]', o);
   await pg.click('[data-es=ocheck]');
  } else if (q.tipo === 'vf') await pg.click('.esc-opt >> nth=' + ((q.ok ? 0 : 1) ^ (right ? 0 : 1)));
  else await clickText(pg, '.esc-opt', right ? q.opts[q.ok] : q.opts[(q.ok + 1) % q.opts.length]);
  await pg.waitForSelector('#escFb');
  if (await pg.locator('#escFb.is-no').count()) { seen.fails++; if ((await pg.textContent('#escFb')).includes('Repasarlo en la clase')) seen.repasar++; }
  await pg.click('#escNext');
 }
 return seen;
}
await sp.goto(url); await sp.waitForSelector('.hello h1');
await sp.evaluate(() => { location.hash = '#/entrenar'; }); await sp.waitForSelector('.esc-counter');
ok((await sp.textContent('.esc-big')).trim() === '0' && (await sp.textContent('.esc-counter')).includes('Hoy: 0 de 10') && (await sp.textContent('.esc-counter')).includes('Empieza hoy tu racha'), 'el contador no sale con 0 días y «Hoy: 0 de 10»');
ok(await sp.locator('.esc-level').count() === 7 && (await sp.textContent('.esc-level h2 >> nth=0')).includes('Nivel 1'), 'no salen los 7 niveles');
ok(await sp.locator('.esc-level >> nth=0').evaluate(e => !!e.querySelector('details[open]')) && await sp.locator('.esc-mod >> nth=0').evaluate(e => !e.classList.contains('is-lock')) && await sp.locator('.esc-mod >> nth=1').evaluate(e => e.classList.contains('is-lock')), 'el primer módulo no está abierto o el segundo no está bloqueado');
ok((await sp.textContent('.esc-next')).includes('Clase: Higiene y seguridad, 1 de 3'), 'el siguiente paso no se dice en palabras: ' + await sp.textContent('.esc-next'));
await sp.click('.esc-next .btn.primary'); await sp.waitForSelector('.esc-clase');
ok(await sp.locator('.esc-clase h1').count() === 1 && await sp.locator('.esc-parte h2').count() >= 4 && (await sp.textContent('.esc-clase')).includes('Los números') && (await sp.textContent('.esc-clase')).includes('Errores típicos') && (await sp.textContent('.esc-clase')).includes('En tu cocina') && (await sp.textContent('.esc-clase')).includes('Lo que te llevas'), 'la clase no trae título, partes, números, errores, cocina y resumen');
ok(await sp.locator('.esc-clase a.kref').count() > 0, 'la clase no enlaza con la Biblioteca');
ok((await sp.textContent('[data-es=practice]')).includes('Hacer la práctica (10 preguntas)'), 'falta «Hacer la práctica»');
await sp.click('[data-es=practice]'); await sp.waitForSelector('.esc-qt'); await wait(200);
let st4 = await stateOf(sp);
ok(st4 && st4.les && st4.les['higiene:1']?.read === day(), 'al pulsar «Hacer la práctica» no se guarda read: ' + JSON.stringify(st4?.les));
ok((await sp.textContent('.esc-count')).includes('Pregunta 1 de 10') && await sp.locator('.esc-exit').count() === 1, 'la práctica no enseña «Pregunta 1 de 10» y «Salir»');
// Atrás: se retoma el ejercicio donde estaba
await sp.click('.esc-opt >> nth=0'); await sp.waitForSelector('#escFb'); await wait(100);
ok(await sp.evaluate(() => document.activeElement?.id) === 'escNext', 'tras responder el foco no va a «Continuar»');
ok((await sp.textContent('#escLive')).length > 3, 'el resultado no se anuncia con aria-live');
const seenQ = await sp.textContent('.esc-qt');
await sp.evaluate(() => { location.hash = '#/biblioteca'; }); await wait(300); await sp.goBack(); await wait(500);
ok(await sp.locator('#escFb').count() === 1 && (await sp.textContent('.esc-qt')) === seenQ, 'al volver atrás no se retoma el ejercicio');
await sp.click('#escNext');
const s1 = await runSet(sp, false);
ok(s1.ordena >= 1, 'no ha salido una pregunta de ordenar');
ok(s1.fails >= 3 && s1.repasar === s1.fails || s1.fails + 0 > 0 && s1.repasar > 0, 'al fallar no sale «Repasarlo en la clase»: ' + JSON.stringify(s1));
await sp.waitForSelector('.esc-res');
ok((await sp.textContent('.esc-res')).match(/\d+ de 10/) && (await sp.textContent('.esc-res')).includes('Lo que has fallado') && (await sp.textContent('.esc-res')).includes('Racha: 1 día') && await sp.locator('.esc-res a[href^="#/entrenar/clase/"]').count() > 0, 'el resultado no trae aciertos, racha y fallos con su clase: ' + (await sp.textContent('.esc-res')).slice(0, 200));
await wait(200); st4 = await stateOf(sp);
ok(st4.les['higiene:1'].best >= 0 && st4.les['higiene:1'].best < 10, 'la práctica no guarda best: ' + JSON.stringify(st4.les));
ok(st4.days[day()] >= 10 && st4.streak === 1 && st4.last === day() && Object.keys(st4.q).length === 10, 'respuestas, racha o repaso mal guardados: ' + JSON.stringify({d: st4.days, s: st4.streak, l: st4.last, q: Object.keys(st4.q).length}));
await sp.click('.esc-res .btn.ghost'); await sp.waitForSelector('.esc-counter');
ok((await sp.textContent('.esc-big')).trim() === '1' && (await sp.textContent('.esc-counter')).includes('Objetivo de hoy cumplido'), 'el contador no pasa a 1 día con el objetivo cumplido');
ok(await sp.locator('a[href="#/entrenar/leccion/higiene/2"]').count() === 1 && await sp.locator('a[href="#/entrenar/clase/higiene/1"]').count() === 1, 'la lección 2 no se abre o la clase 1 no se puede releer');
ok(await sp.locator('a[href="#/entrenar/leccion/higiene/3"]').count() === 0, 'la lección 3 está abierta sin hacer la 2');
// Teclas 1 a 4 y V/F en la lección 2 (la clase 2 primero)
await sp.evaluate(() => { location.hash = '#/entrenar/leccion/higiene/2'; }); await sp.waitForSelector('.esc-clase');
ok(await sp.locator('[data-es=practice]').count() === 1, 'la práctica 2 se abre sin pasar por la clase');
await sp.click('[data-es=practice]'); await sp.waitForSelector('.esc-qt');
let keyed = false;
for (let k = 0; k < 9 && !keyed; k++) { // las de ordenar se resuelven con clics (sin acabar la lección) hasta dar con una que se conteste con teclas
 const q = QS.get((await sp.textContent('.esc-qt')).trim());
 if (q.tipo === 'ordena') { for (const o of q.opts) await clickText(sp, '[data-es=oadd]', o); await sp.click('[data-es=ocheck]'); await sp.waitForSelector('#escFb'); await sp.click('#escNext'); await sp.waitForSelector('.esc-qt'); continue; }
 await sp.keyboard.press(q.tipo === 'vf' ? 'v' : '2'); keyed = await sp.locator('#escFb').count() === 1;
}
ok(keyed, 'las teclas no responden');
// Sorpresa que toca hoy: con next de ayer y sin pending, el aviso se ve ya al entrar (sin esperar a la visita siguiente)
await patchState(sp, "s.sorpresa = {next: day(-1), pending: null}; s.q = s.q || {}; for (let i = 0; i < 12; i++) s.q['x' + i] = {box: 0, due: day(5), n: 1, bad: 0};");
await sp.reload(); await sp.waitForSelector('.rail'); await wait(500); await sp.evaluate(() => { location.hash = '#/hoy'; }); await wait(300); await sp.evaluate(() => { location.hash = '#/entrenar'; }); await sp.waitForSelector('.esc-counter');
ok(await sp.locator('.esc-sorpresa').count() === 1, 'el día que salta el sorpresa no se ve el aviso al entrar');
await patchState(sp, "for (const k of Object.keys(s.q)) if (k.startsWith('x')) delete s.q[k];");
// Examen sorpresa: pendiente desde ayer
await patchState(sp, "s.sorpresa = {next: day(-1), pending: day(-1)};");
await sp.reload(); await sp.waitForSelector('.rail'); await wait(500); await sp.evaluate(() => { location.hash = '#/entrenar'; }); await sp.waitForSelector('.esc-counter');
ok((await sp.textContent('.esc-sorpresa')).includes('Examen sorpresa: 10 preguntas de lo que ya has pasado') && (await sp.textContent('.esc-sorpresa')).includes('Primero, el examen sorpresa'), 'no sale el aviso del examen sorpresa bloqueando lo nuevo');
ok(await sp.locator('.esc-next a.btn.primary').getAttribute('href') === '#/entrenar/sorpresa', '«Continuar» no lleva al examen sorpresa');
await sp.evaluate(() => { location.hash = '#/entrenar/leccion/higiene/2'; }); await wait(300);
ok((await sp.textContent('.esc-wrap')).includes('Primero, el examen sorpresa'), 'las lecciones nuevas no quedan bloqueadas');
await sp.evaluate(() => { location.hash = '#/hoy'; }); await sp.waitForSelector('.craft');
ok((await sp.textContent('.craft')).includes('Examen sorpresa pendiente'), 'la portada no avisa del examen sorpresa');
await sp.evaluate(() => { location.hash = '#/entrenar/sorpresa'; }); await sp.waitForSelector('.esc-qt');
ok((await sp.textContent('.esc-count')).includes('de 10'), 'el sorpresa no son 10 preguntas');
await runSet(sp, true); await sp.waitForSelector('.esc-res'); await wait(200);
st4 = await stateOf(sp);
ok(st4.sorpresa.pending === null && st4.sorpresa.next > day() && st4.exams.some(x => x.kind === 'sorpresa'), 'al acabar el sorpresa no queda pending null y next en el futuro: ' + JSON.stringify(st4.sorpresa));
ok(!(await sp.textContent('.esc-res')).includes('Antes del examen'), 'el sorpresa no debería avisar antes');
// Prueba del módulo: tras las 3 lecciones, con «Antes del examen»
await patchState(sp, "s.les = {'higiene:1': {read: day(), best: 9, at: day()}, 'higiene:2': {read: day(), best: 8, at: day()}, 'higiene:3': {read: day(), best: 7, at: day()}};");
await sp.reload(); await sp.waitForSelector('.rail'); await wait(500); await sp.evaluate(() => { location.hash = '#/entrenar/prueba/higiene'; }); await sp.waitForSelector('.esc-pre');
ok((await sp.textContent('.esc-pre')).includes('Antes del examen') && await sp.locator('.esc-pre details').count() === 3 && await sp.locator('.esc-pre table').count() >= 1, 'la prueba no enseña antes «Antes del examen» con cifras y resumen');
await sp.click('[data-es=begin]'); await sp.waitForSelector('.esc-qt');
ok((await sp.textContent('.esc-count')).includes('de 12'), 'la prueba no son 12 preguntas');
await runSet(sp, true); await sp.waitForSelector('.esc-res'); await wait(200);
ok((await sp.textContent('.esc-res')).includes('12 de 12') && (await sp.textContent('.esc-res')).includes('Prueba aprobada'), 'la prueba bien hecha no sale aprobada: ' + (await sp.textContent('.esc-res')).slice(0, 150));
st4 = await stateOf(sp);
ok(st4.mods?.higiene?.nota === 12 && st4.exams.some(x => x.kind === 'modulo'), 'aprobar la prueba no se guarda');
await sp.evaluate(() => { location.hash = '#/entrenar'; }); await sp.waitForSelector('.esc-counter');
ok(await sp.locator('.esc-mod >> nth=1').evaluate(e => !e.classList.contains('is-lock')) && (await sp.textContent('.esc-mod >> nth=0')).includes('Aprobado: 12/12'), 'aprobar la prueba no abre el siguiente módulo');
ok((await sp.textContent('.esc-exams')).includes('Prueba: Higiene y seguridad') && (await sp.textContent('.esc-exams')).includes('Examen sorpresa'), 'no salen los últimos exámenes');
// Rango tras aprobar los niveles 1 a 5 (los casos «sin clases» y «En preparación» ya no existen en los datos finales)
await patchState(sp, "s.mods = {}; for (const m of ['higiene','cuchillo','puesto','sazonar','calor','huevos','fondos','salsas','emulsiones','verduras','granos','fritura','pescado','marisco','carne','aves','brasa','guisos','pan','pasteleria','chocolate','postres','conservar','fermentos','ciencia1','ciencia2','vacio','texturas','aroma','despensa']) s.mods[m] = {nota: 12, at: day()}; s.lvls = {1: {nota: 20, at: day()}, 2: {nota: 20, at: day()}, 3: {nota: 20, at: day()}, 4: {nota: 20, at: day()}, 5: {nota: 20, at: day()}};");
await sp.reload(); await sp.waitForSelector('.rail'); await wait(500);
await sp.evaluate(() => { location.hash = '#/entrenar'; }); await sp.waitForSelector('.esc-counter'); 
ok((await sp.textContent('.esc-rank')).includes('Rango: Segundo de cocina'), 'no sale el rango: ' + await sp.textContent('.esc-rank'));
ok(await sp.locator('.esc-more').count() === 1 && (await sp.textContent('.esc-more > summary')).includes('Más práctica'), 'falta «Más práctica»');
ok(await sp.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'la escuela se sale de la pantalla');
await sp.setViewportSize({width: 375, height: 800}); await sp.evaluate(() => { location.hash = '#/entrenar/clase/higiene/1'; }); await wait(400);
ok(await sp.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'la clase se sale en el móvil');
await ctx4.close();
ok(errors.length === 0, 'errores en la página: ' + errors.join(' | '));
await browser.close();
if (fails.length) { console.error('FALLOS en entrenar:\n - ' + fails.join('\n - ')); process.exit(1); }
console.log('entrenar: todo correcto');
