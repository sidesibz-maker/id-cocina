// I+D · La Escuela: el temario (7 niveles, 6 módulos cada uno), sus clases y sus preguntas. Todo se calcula una vez en
// memoria al cargar; nada pesado al pintar. El contenido está en temario.json y n1.json … n7.json (se va ampliando).
import TEMARIO from './temario.json';
import N1 from './n1.json';
import N2 from './n2.json';
import N3 from './n3.json';
import N4 from './n4.json';
import N5 from './n5.json';
import N6 from './n6.json';
import N7 from './n7.json';
import {pick} from '../i18n.js';

const CONTENT = new Map();
for (const list of [N1, N2, N3, N4, N5, N6, N7]) for (const m of Array.isArray(list) ? list : []) if (m && m.mod) CONTENT.set(m.mod, m);

// Los módulos en fila, del nivel 1 al 7, cada uno con su nivel y su contenido.
export const LEVELS = [];
export const MODULES = [];
const BY_MOD = new Map(), BY_Q = new Map();
for (const lv of Array.isArray(TEMARIO) ? TEMARIO : []) {
 const level = {n: lv.nivel, rango: lv.rango, lema: lv.lema, mods: []};
 (lv.modulos || []).forEach((m, i) => {
  const c = CONTENT.get(m.id) || {}, preguntas = Array.isArray(c.preguntas) ? c.preguntas : [], clases = Array.isArray(c.clases) ? c.clases : [];
  const mod = {id: m.id, t: m.t, temas: m.temas || '', fichas: Array.isArray(c.fichas) ? c.fichas : [], preguntas, clases, level, n: lv.nivel, idx: i, pos: MODULES.length, ready: [1, 2, 3].every(l => preguntas.some(q => Number(q.l) === l))};
  level.mods.push(mod); MODULES.push(mod); BY_MOD.set(mod.id, mod);
  for (const q of preguntas) if (q && q.id) BY_Q.set(q.id, q);
 });
 LEVELS.push(level);
}
export const modById = id => BY_MOD.get(id) || null;
export const questionById = id => BY_Q.get(id) || null;
export const questionsOf = mod => modById(typeof mod === 'string' ? mod : mod?.id)?.preguntas || [];
export const levelOf = mod => modById(typeof mod === 'string' ? mod : mod?.id)?.level || null;
export const levelByN = n => LEVELS.find(l => l.n === Number(n)) || null;
export const lessonQuestions = (mod, l) => questionsOf(mod).filter(q => Number(q.l) === Number(l));
export const levelQuestions = n => (levelByN(n)?.mods || []).flatMap(m => m.preguntas);
export const classOf = (mod, l) => modById(typeof mod === 'string' ? mod : mod?.id)?.clases.find(c => Number(c.l) === Number(l)) || null;
export const hasClasses = mod => (modById(typeof mod === 'string' ? mod : mod?.id)?.clases.length || 0) > 0;
export const modName = mod => pick(modById(typeof mod === 'string' ? mod : mod?.id)?.t);
export const rangoName = n => pick(levelByN(n)?.rango);
export const totalModules = () => MODULES.length;
