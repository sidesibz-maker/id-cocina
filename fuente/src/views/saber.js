// I+D · Biblioteca: el cerebro de cocina. Se entra por una pregunta («¿Qué quieres saber?»), se busca o se elige un estante,
// y cada entrada se lee por partes (pestañas), sin soltar toda la información de golpe. Las versiones propias nunca se borran.
import {t, en, relDay, shortDate} from '../i18n.js';
import {esc, icon, $, $$, toast, clip, sheet, shareText, ask} from '../ui.js';
import {docById, saveDoc} from '../store.js';
import {state, saberMine, addSaberVersion, saveSaberEntry, trashSaberEntry, liveSubs, liveDishes, addSaberGuide, hideSaberGuide, uploadImage, imageUrl} from '../store.js';
import {entries, entryById, search, searchInfo, backlinks, CATS, slug, builtIds} from '../saber/index.js';
import {attachSuggest} from './ksuggest.js';
import {iaOn, askIa, iaMessage, makeImage} from '../ia.js';
import {shrinkImage} from '../ai.js';
import {copy, parseReply} from '../ai.js';
import {emptyState, thermScale, tempMarks, seasonStrip, seasonText} from './shared.js';
import {go} from '../nav.js';
import {technique, matchName} from '../flavor-core.js';
import {pathsHtml} from './paths.js';
import {cardsFor} from './train.js';
import {bookSheet, printBook} from './kbook.js';
import {compareSheet} from './kcompare.js';
import {GLOSSARY} from '../saber/glosario.js';
import {IDIOMAS} from '../saber/glosario-idiomas.js';
// «Para ti»: fichas que casan con los intereses de Mi cocina (brasa, marisco, México, fermentos…).
const INTEREST_WORDS = {'brasa': 'brasa', 'verdura a la brasa': 'verduras brasa', 'pescado y marisco': 'pescado marisco', 'postres': 'crema|merengue|helado|flao', 'asia': 'dashi|tempura|miso|ponzu|dumplings|curry|robata', 'mexico': 'chiles|tortillas|maiz', 'méxico': 'chiles|tortillas|maiz', 'casqueria': 'casqueria', 'casquería': 'casqueria', 'encurtidos y fermentos': 'fermentacion|encurtidos', 'sin alcohol': 'maridaje sin alcohol|shrubs|kombucha', 'cocina ibicenca': 'ibicenca|flao|almendra', 'para compartir': 'picada'};
function forYouHtml() {
 const ints = (state.settings?.interests || []).map(x => String(x).toLowerCase());
 if (!ints.length) return '';
 const seen = new Set(), out = [];
 for (const i of ints) for (const e of (INTEREST_WORDS[i] || i).split('|').flatMap(q => search(q, 3))) if (!seen.has(e.id)) { seen.add(e.id); out.push([i, e]); }
 return out.length ? '<section class="sec"><h2 class="day">' + esc(t('Para ti, según tus intereses', 'For you, from your interests')) + '</h2><div class="chips kforyou">' + out.slice(0, 18).map(([, e]) => '<a class="chip" href="' + href(e.id) + '">' + esc(e.name) + '</a>').join('') + '</div><p class="fine">' + esc(t('Cambia tus intereses en Mi cocina.', 'Change your interests in My kitchen.')) + '</p></section>' : '';
}

let query = '', category = '', fixes = false, activeTab = null, tabFor = '', showAll = false;
const MAX_ROWS = 30; // filas que se pintan de entrada; el resto, con un botón
const SEEN = 'id-cocina-biblioteca-vistas';
const FAVORITES = 'id-cocina-biblioteca-favoritas';
export const title = params => (params[0] === 'diccionario' ? t('Diccionario de cocina', 'Kitchen dictionary') : params[0] === 'estante' ? shelfName(params[1]) : params[0] ? entryById(params[0])?.name || t('Biblioteca', 'Library') : t('Biblioteca', 'Library'));
export const presetSaber = q => { query = String(q || ''); category = ''; fixes = false; };
const norm = v => String(v || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const SHELF = {
 salsas: ['drop', t('Madres y derivadas, emulsiones, salsas españolas y del mundo.', 'Mother sauces and derivatives, emulsions, Spanish and world sauces.')],
 tecnicas: ['flame', t('Fuego y brasa, punto de la carne, baja temperatura, confitado, fritura, curado, fermentación, ahumado, espumas, crujientes y técnicas de verdura.', 'Fire and embers, meat doneness, low temperature, confit, frying, curing, fermentation, smoking, foams, crisps and vegetable techniques.')],
 dulce: ['star', t('Cremas, merengues, caramelo, ganache, helados, masas quebradas, pasta fresca, masa madre y dulces de la isla.', 'Creams, meringues, caramel, ganache, ice cream, shortcrust, fresh pasta, sourdough and island sweets.')],
 producto: ['box', t('Arroces, marisco, pescado, cortes de vacuno, maduración, especias, hierbas y aceite de oliva.', 'Rice, shellfish, fish, beef cuts, dry-ageing, spices, herbs and olive oil.')],
 creatividad: ['spark', t('Construir un plato, contraste, acidez, umami, ritmo de un menú, contar un plato, maridaje sin alcohol y cocina ibicenca.', 'Building a dish, contrast, acidity, umami, pacing a menu, describing a dish, non-alcoholic pairing and Ibizan cooking.')],
 fondos: ['pan', t('Fondos claros y oscuros, fumets, jugos, glasas y consomés.', 'Light and dark stocks, fish stocks, jus, glazes and consommés.')],
 bases: ['leaf', t('Sofritos, picadas, aromáticos, salmueras, marinadas y aliños.', 'Sofritos, picadas, aromatics, brines, marinades and dressings.')],
 conceptos: ['spark', t('Roux, ligazones y emulsiones: el porqué de las cosas.', 'Roux, thickeners and emulsions: why things work.')],
 cortes: ['flame', t('Cortes de verdura y despiece de carnes, aves y pescados.', 'Vegetable cuts and butchery of meat, poultry and fish.')],
 mias: ['user', t('Lo que has añadido tú.', 'What you have added.')]
};
const shelfName = id => { const c = CATS.find(x => x[0] === id); return c ? (en() ? c[2] : c[1]) : t('Estante', 'Shelf'); };
const href = (id, tab) => '#/biblioteca/' + esc(id) + (tab ? '/' + tab : '');

// Texto con enlaces: [[id]] o [[id|texto]] a otras entradas; lo que no existe se queda como texto.
function linked(text) {
 const source = String(text || '');
 let html = '', end = 0;
 for (const match of source.matchAll(/\[\[([^\]|]+?)(?:\|([^\]]+))?\]\]/g)) {
  const [syntax, id, label] = match, entry = entryById(id.trim());
  const labelHtml = esc(label || entry?.name || id);
  html += esc(source.slice(end, match.index)) + (entry ? '<a class="kref" href="' + href(entry.id) + '">' + labelHtml + '</a>' : labelHtml);
  end = match.index + syntax.length;
 }
 return html + esc(source.slice(end));
}
const para = text => String(text || '').split(/\n{2,}/).filter(Boolean).map(p => '<p>' + linked(p).replace(/\n/g, '<br>') + '</p>').join('');
const flat = text => linked(text).replace(/<a[^>]*>|<\/a>/g, '');

// Lo último que has abierto (solo en este aparato).
const storedIds = key => { try { const v = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const seen = () => storedIds(SEEN);
// Las favoritas viajan entre el PC y el móvil (documento «favoritas:lista»); las antiguas de este aparato se conservan.
const FAV_DOC = 'favoritas:lista';
const favorites = () => { const d = docById(FAV_DOC); return Array.isArray(d?.ids) ? d.ids : storedIds(FAVORITES); };
// Nuevo en la Biblioteca: fichas que aún no has visto en la lista (por aparato). La primera vez cuentan como nuevas
// las últimas que se han añadido.
const KNOWN = 'id-cocina-biblioteca-conocidas';
const RECENT = ['gnocchi-alla-sorrentina', 'spaghetti-alla-bottarga', 'sarde-in-saor', 'fegato-alla-veneziana', 'baccala-alla-vicentina', 'tortellini-in-brodo', 'trippa-alla-fiorentina', 'bollito-misto', 'pappa-al-pomodoro', 'involtini-di-pesce-spada', 'focaccia-genovesa', 'pasta-alla-genovese', 'gnocchi-alla-romana', 'cotoletta-alla-milanese', 'risotto-alla-milanese', 'penne-all-arrabbiata', 'puttanesca', 'ravioli-de-ricotta', 'cannelloni-de-ricotta-y-espinacas', 'risotto-ai-funghi', 'pures-de-fruta', 'carambola', 'guayaba', 'lichi-y-rambutan', 'pera-conferencia-y-blanquilla', 'pina', 'papaya', 'mango', 'platano-y-banana', 'uva-de-mesa', 'manzana-reineta-y-golden', 'almendruco', 'higo-chumbo', 'arandano-azul', 'frambuesa', 'fresa-y-freson', 'ciruela-y-claudia', 'melocoton-y-paraguayo', 'albaricoque', 'cereza-y-picota', 'pie-de-cabra', 'malva', 'hinojo-marino', 'bledos-y-cenizo', 'borraja-flor-y-violeta', 'capuchina', 'hojas-de-higuera', 'lupulo-y-brotes-de-lupulo', 'brotes-de-pino-y-abeto', 'hinojo-silvestre', 'esparrago-triguero-silvestre', 'ajo-silvestre', 'collejas', 'diente-de-leon', 'ortiga', 'rebozuelo', 'seta-de-cardo', 'seta-de-ostra', 'shiitake', 'champinon-y-portobello', 'merluza-negra', 'pargo-rojo', 'cortes-de-salmon', 'atun-de-almadraba', 'carpa-y-tenca', 'bacalao-por-cortes', 'maruca-fresca-y-salada', 'huevas-de-merluza-y-bacalao', 'bottarga', 'tobiko-y-masago', 'surimi-y-kamaboko', 'unagi', 'tilapia-y-panga', 'barramundi', 'bacalao-negro', 'albacora', 'marlin-y-pez-vela', 'mahi-mahi', 'cortes-de-pescado', 'kokotxas', 'muslos-y-jamoncitos-de-pavo', 'supremas-de-pollo', 'pato-de-barbarie', 'fiambres-de-ave', 'razas-autoctonas-de-gallina', 'faenado-y-reposo-de-la-caza-de-pluma', 'corazones-y-mollejas-de-ave', 'pollo-tomatero', 'jamoncitos-de-pollo-deshuesados', 'piel-de-pollo', 'avestruz', 'paloma-torcaz', 'codorniz-de-granja', 'becada', 'faisan', 'pichon', 'perdiz-roja', 'gallina-para-caldo', 'pollo-de-bresse', 'pularda-y-capon', 'cordon-bleu', 'tournedos-rossini', 'ensalada-lyonesa', 'ensalada-de-queso-de-cabra-templado', 'steak-au-poivre', 'magret-de-pato-a-la-sarten', 'flammekueche', 'gigot-de-siete-horas', 'aligot', 'poulet-basquaise', 'terrina-de-campana', 'rillettes', 'croque-monsieur', 'ternera-marengo', 'navarin-de-cordero', 'sole-meuniere', 'steak-frites', 'ratatouille', 'conejo-a-la-mostaza', 'poule-au-pot', 'granizados-salados', 'tuiles-salados', 'crujientes-de-tapioca', 'films-y-laminas-comestibles', 'caviar-y-fideos-de-agar', 'espumas-calientes', 'aires-con-lecitina', 'pacojet-y-sorbetes-salados', 'pectina-nh-y-gelatinas-termorreversibles', 'isomalt-y-cristales', 'maltodextrina-y-polvos-de-grasa', 'nitrogeno-liquido', 'transglutaminasa', 'ultratex-y-almidones-instantaneos', 'metilcelulosa', 'carragenatos', 'gellan-y-fluid-gels', 'gelatina-de-hojas', 'agar-agar', 'garrofin-y-guar', 'almogrote', 'garbanzas-compuestas', 'carne-de-fiesta', 'queso-asado-con-mojo', 'costillas-con-papas-y-pina', 'patatas-a-la-importancia', 'gachas-manchegas', 'huevos-rotos', 'carcamusas', 'morteruelo-conquense', 'besugo-a-la-donostiarra', 'txangurro-a-la-donostiarra', 'kokotxas-en-salsa-verde', 'pintxo-de-gilda', 'bonito-a-la-brasa-con-pimientos', 'raxo', 'mariscada-gallega', 'carne-o-caldeiro', 'zorza-gallega', 'cocido-gallego', 'boniato-naranja-blanco-y-morado', 'raiz-de-loto', 'taro-y-malanga', 'alcachofa-por-variedades', 'esparrago-blanco-de-navarra', 'maiz-dulce', 'zanahoria-baby-y-de-brasa', 'calabaza-butternut', 'ajo-morado-de-las-pedroneras', 'patata-nueva', 'patata-por-variedades', 'berenjena-blanca-y-listada', 'cebolla-tierna-de-verano', 'cebolla-roja-y-morada', 'chalota', 'pimiento-rojo-morron', 'pimiento-del-piquillo', 'tomate-corazon-de-buey', 'tomate-de-colgar', 'tomate-cherry-y-pera', 'aguja-de-cerdo-iberico', 'bratwurst-y-salchichas-alemanas', 'salami-italiano', 'speck', 'coppa-y-lonza', 'nduja', 'liebre-y-civet', 'gamo-y-muflon', 'ciervo-y-corzo', 'jabali', 'tocino-y-papada', 'mortadela-y-embutidos-cocidos', 'chistorra', 'guanciale-y-pancetta', 'lacon-y-codillo', 'panceta-y-torreznos', 'solomillo-de-cerdo', 'abanico-y-lagarto-iberico', 'bellota-y-clasificacion-iberica', 'lomo-iberico', 'cabrilla-y-serrano', 'boga-y-chucla', 'platija-y-limanda', 'merluza-de-pincho', 'bacalao-fresco', 'anchoa-del-cantabrico', 'ventresca-y-cortes-de-atun', 'calamar', 'sepia-y-choco', 'cabracho', 'pagel-y-breca', 'sargo-y-denton', 'pez-de-san-pedro', 'brotola', 'congrio', 'rape', 'caballa', 'jurel-y-chicharro', 'boqueron', 'sardina', 'carne-y-pasta-de-cangrejo', 'tellinas-y-conchas-finas', 'langosta-roja-y-verde', 'gamba-vannamei-y-tigre', 'coral-de-crustaceos', 'bocinas-y-busanos', 'lapas-y-percebes-de-roca', 'cangrejo-azul-y-de-roca', 'gamba-blanca-de-huelva', 'calamar-gigante-y-cefalopodos-congelados', 'mejillon-de-roca-y-de-batea', 'ostra-plana-y-ostra-belon', 'canailla-y-bigaros', 'cangrejo-de-rio', 'quisquilla-y-camaron', 'carabinero', 'bogavante', 'almeja-fina-y-carneiro', 'chirlas-y-coquinas', 'berberechos', 'cabra-y-chivo', 'carne-de-bufalo', 'cuello-y-pescuezo-de-vacuno', 'manos-de-ternera', 'aguja-de-ternera', 'falda-y-vacio-de-vacuno', 'huesos-y-recortes-de-ternera', 'tendon-de-ternera', 'filetes-y-escalopes-de-ternera', 'tapa-contra-y-babilla', 'costillar-de-cordero', 'cordero-lechal-y-recental', 'morro-y-cabeza-de-ternera', 'rinones', 'carne-de-toro-de-lidia', 'pirenaica-y-terreneras', 'angus-y-hereford', 'retinta-y-berrenda', 'ternera-gallega', 'brisket-y-pecho-de-vacuno', 'cogollos-y-lechuga-romana', 'habas-frescas', 'guisante-lagrima-y-tirabeques', 'jengibre-y-curcuma-fresca', 'canonigos', 'daikon-y-rabano-negro', 'nabo-y-colinabo', 'chirivia', 'apionabo', 'puerro', 'rucula-y-berros', 'escarola-y-frisee', 'endibia-y-achicoria', 'repollo-y-col-de-milan', 'kale-y-col-rizada', 'col-lombarda', 'brocoli-y-romanesco', 'coliflor', 'acelgas', 'espinacas', 'retencion-de-agua-en-carnes', 'alcohol-en-cocina', 'combustion-y-humo', 'difusion-de-sal-y-sabor', 'cuajado-de-la-leche', 'acrilamida-y-tostado', 'coloides-y-suspensiones', 'pigmentos-vegetales', 'por-que-algo-es-crujiente', 'gasificacion-y-co2', 'absorcion-de-aceite-en-fritura', 'retrogradacion-del-almidon', 'emulgentes-y-lecitina', 'azucar-y-humedad-en-masas', 'sabor-y-grasa', 'calor-humedo-y-seco', 'etapas-del-azucar', 'ebullicion-y-presion', 'coccion-por-inercia', 'sazonar-en-cada-etapa', 'katsuobushi-y-pescado-seco', 'sake-y-mirin', 'brotes-y-legumbres-germinadas', 'pasta-de-tomate-y-polvo-de-tomate', 'sal-de-ibiza-y-sales-marinas', 'maiz-pozolero-y-cacahuazintle', 'avena-y-copos', 'lentejas-negras-y-corales', 'kamut-y-trigo-khorasan', 'cebada-y-centeno', 'azuki-y-judias-de-asia', 'altramuces-y-chochos', 'guisantes-secos-y-partidos', 'tomate-de-bote-pelado-y-triturado', 'chufa', 'alubias-por-variedades', 'vinagres-de-arroz-y-de-fruta', 'balsamico-de-modena', 'concentrado-de-tomate', 'aceite-de-oliva-por-variedades', 'morcilla-casera-de-cebolla', 'pate-en-croute', 'magret-curado', 'yemas-curadas', 'lardo-casero', 'atun-en-aceite-casero', 'bottarga-casera', 'anchoas-caseras', 'bacalao-casero-salado', 'mojama-casera', 'camara-de-curado-casera', 'sal-de-curado-y-nitritos', 'cecina-casera', 'bresaola-y-lomo-curado', 'butifarra-casera', 'galantina', 'jamon-cocido-casero', 'bacon-casero', 'sobrasada-casera', 'curado-de-embutidos-secos', 'postres-con-manteca-y-grasas-de-cerdo', 'postres-con-aceitunas', 'postres-con-queso-curado-y-membrillo', 'postres-con-patata-y-boniato', 'postres-con-legumbres', 'postres-con-cereales-y-granos', 'postres-con-sesamo-y-tahini', 'postres-con-aguacate', 'postres-con-chiles', 'postres-con-coco-y-leches-vegetales', 'postres-con-yogur-y-lacteos-acidos', 'postres-con-cerveza-y-sidra', 'postres-con-especias-y-pimienta', 'postres-con-tomate', 'postres-con-vinagre-y-acidos', 'postres-con-vino-y-licor', 'postres-con-te-y-matcha', 'postres-con-miso-y-soja', 'postres-con-queso-de-cabra', 'postres-con-queso-azul', 'leche-cruda-y-pasteurizada', 'queso-cotija-y-quesos-mexicanos', 'quesos-griegos', 'gouda-y-edam', 'queso-batido-y-cottage', 'ricotta-salata', 'paneer', 'quesos-ahumados', 'torta-del-casar', 'mimolette-y-quesos-de-color', 'cuajada-y-mato', 'reblochon-y-quesos-de-leche-tibia', 'halloumi', 'quesos-de-corteza-lavada', 'brie-y-camembert', 'comte-y-quesos-de-montana', 'gruyere-y-emmental', 'cheddar', 'pecorino', 'parmigiano-y-grana', 'pelar-gambas-y-langostinos', 'pelar-tomates-y-pimientos', 'limpiar-hierbas-y-hojas', 'pelar-y-cortar-fruta-exotica', 'tipos-de-cuchillos', 'mandolina-y-rallador', 'trinchar-aves-asadas', 'preparar-cochinillo-para-asar', 'cortar-a-contrafibra', 'tornear-verduras', 'limpiar-alcachofas-y-cardos', 'limpiar-cefalopodos', 'extraer-carne-de-crustaceos', 'sacrificar-crustaceos', 'desangrar-pescado', 'supremas-de-citricos', 'desespinar-pescado', 'laminar-pescado-crudo', 'despiece-de-vacuno', 'despiece-de-cerdo', 'costras-de-hierbas-y-frutos-secos', 'panko-casero', 'migas-crujientes-de-chorizo', 'crumble-de-aceituna', 'tostadas-finas', 'grisines-caseros', 'crujiente-de-bacon', 'frutos-secos-especiados', 'papel-de-fruta-y-verdura', 'waffles-salados', 'laminas-deshidratadas-de-verdura', 'arroz-y-cereales-inflados', 'polvo-de-setas', 'ajo-y-cebolla-frita', 'alcaparras-fritas', 'hierbas-fritas', 'papel-de-arroz-frito', 'chips-de-kale', 'tejas-de-queso', 'piel-de-pescado-crujiente', 'cocina-de-proximidad', 'cocina-africana', 'cocinas-regionales-de-la-india', 'cocinas-regionales-de-china', 'cocina-de-pastores-y-marineros', 'cocina-de-conventos', 'ruta-de-las-especias', 'intercambio-colombino', 'legado-andalusi', 'cocina-italiana-regional', 'cocina-nikkei', 'kaiseki', 'cocina-japonesa-principios', 'cocina-nordica', 'escuela-francesa-clasica', 'nueva-cocina-vasca-y-catalana', 'cocina-espanola-moderna', 'principios-de-la-cocina-mediterranea', 'tradicion-y-modernidad', 'hilo-conductor-de-una-cocina', 'pumpkin-pie', 'red-velvet', 'egg-tarts-chinas', 'bingsu-y-postres-de-hielo-asiaticos', 'kheer', 'gulab-jamun', 'mango-sticky-rice', 'quindim', 'queijadas', 'bolo-rei', 'sachertorte', 'panforte', 'sfogliatelle', 'zeppole', 'cassata', 'galaktoboureko', 'loukoumades', 'umm-ali', 'basbousa', 'kunafa-y-kadayif', 'sandia-y-melon-en-salado', 'zumos-frescos-y-refrescos-de-fruta', 'frutas-verdes-y-acidas', 'yaca-y-fruta-del-pan', 'grosella-y-casis', 'fruta-de-temporada-verano-en-salado', 'ruibarbo', 'kiwano-y-pepino-dulce', 'bergamota-y-cidra', 'limon-de-sorrento-y-limones-de-autor', 'sudachi-y-kabosu', 'cranberry-y-arandano-rojo', 'sauco-flor-y-baya', 'grosella-espinosa-y-uva-crispa', 'morera-y-moras-blancas', 'azufaifas-y-jujubas', 'nashi-y-pera-asiatica', 'mano-de-buda-y-cidras', 'granadilla-y-uchuva', 'tamarillo-y-feijoa', 'gnocchi-de-calabaza', 'espuma-de-patata', 'remolacha-asada-en-sal', 'arroz-frito-de-guarnicion', 'timbal-de-verduras', 'pudin-de-verduras', 'pencas-de-acelga-rebozadas', 'tostones-y-platano-frito', 'tartaletas-saladas', 'mousse-salada-de-verdura', 'royale-y-flanes-salados', 'fideos-fritos', 'masa-de-empanadilla', 'bunuelos-salados', 'tortitas-de-verdura', 'arroz-de-coco', 'tortillas-de-harina', 'ensalada-de-pasta', 'gratinado-de-coliflor', 'espinacas-a-la-crema', 'jollof-rice', 'stroganoff', 'choucroute', 'wiener-schnitzel', 'pastel-de-pastor', 'fish-and-chips', 'pollo-frito-americano', 'jambalaya', 'gumbo', 'ajiaco', 'mofongo', 'humita', 'chiles-en-nogada', 'birria', 'carnitas', 'tamales', 'chilaquiles', 'enchiladas', 'esquites-y-elotes', 'tinga-de-pollo', 'bellota-y-harina-de-bellota', 'semillas-de-girasol-y-calabaza', 'pecana-y-macadamia', 'cacahuete', 'chufa-y-castana-de-agua', 'mantequillas-de-frutos-secos-caseras', 'anacardo', 'nueces-de-california', 'cacahuete-de-valencia', 'cinco-especias-y-mezclas-chinas', 'pinon-mediterraneo-y-chino', 'mezclas-de-especias-para-embutidos', 'pistacho-de-bronte', 'wasabi-y-rabano-japones', 'avellana-de-reus', 'pelar-y-tostar-frutos-secos', 'asafetida', 'regaliz', 'bayas-de-enebro', 'nuez-de-brasil', 'pastel-de-cierva', 'paparajotes', 'alfajores-de-medina', 'truchas-de-batata', 'quesillo-canario', 'bienmesabe-canario', 'frangollo', 'coca-boba', 'bartolillos', 'gachas-dulces', 'borrachuelos', 'arnadi', 'tocinillo-de-cielo', 'coca-de-san-juan', 'pastelitos-de-mazapan', 'tortell', 'tarta-de-queso-de-cabrales', 'carajitos-del-profesor', 'bescuit', 'frixuelos', 'congelacion-de-hierbas-y-pesto', 'hierbas-secas-y-secado-casero', 'zumo-de-tomate-casero', 'membrillo-casero', 'mermelada-de-tomate-y-pimiento', 'manteca-colorada', 'ghee-y-mantequilla-clarificada', 'jalea-de-pimientos', 'sal-de-verduras', 'caldo-en-polvo-casero', 'sofrito-en-conserva', 'frutas-deshidratadas', 'ajo-y-cebolla-deshidratados', 'confit-de-ajo', 'setas-en-aceite', 'esterilizado-en-frasco', 'legumbres-en-conserva-casera', 'alcachofas-en-conserva', 'pimientos-asados-en-conserva', 'tomate-triturado-casero', 'sabor-citrico', 'aromas-de-la-brasa', 'final-de-boca', 'sabor-y-sonido', 'sabor-y-color', 'sabor-verde', 'sabor-madurado', 'sabor-de-frutos-secos-tostados', 'sabor-floral', 'fruta-en-platos-salados', 'sabor-lacteo', 'sabor-marino', 'sabor-terroso', 'sabor-fermentado', 'kokumi', 'sabor-ahumado', 'calidez-de-especias', 'frescor-y-mentol', 'grasa-y-untuosidad', 'dulzor-en-platos-salados', 'butter-chicken', 'massaman', 'larb', 'ochazuke', 'tteokbokki', 'japchae', 'dan-dan', 'congee', 'hot-pot', 'char-siu', 'kung-pao', 'pato-laqueado', 'onigiri', 'tamagoyaki', 'sukiyaki-y-shabu-shabu', 'curry-japones', 'yakisoba', 'chawanmushi', 'nikujaga', 'katsu-sando', 'chocolate-con-sal-y-snacks', 'cacao-en-polvo-natural-y-alcalinizado', 'crujientes-de-chocolate-y-feuilletine', 'fondue-de-chocolate', 'turron-de-chocolate-crujiente', 'figuras-de-chocolate', 'peanut-butter-cups', 'tarta-moka', 'tartaleta-de-chocolate-y-caramelo', 'chocolate-sin-lactosa-y-vegano', 'barritas-y-granola-de-chocolate', 'bombones-de-licor', 'nibs-y-manteca-de-cacao', 'chocolate-con-chile-y-especias', 'chocolate-y-aceite-de-oliva', 'ganache-montada', 'glaseado-de-chocolate-sin-gelatina', 'moldeado-de-bombones', 'chocolate-blanco-y-blondie', 'chocolate-por-origenes', 'tomates-fermentados', 'vino-de-arroz-casero', 'crema-agria-casera', 'chicha-de-jora', 'limonada-fermentada', 'gochujang-casero', 'salsa-de-soja-casera', 'miso-de-garbanzo-casero', 'amazake', 'natto', 'kvass', 'doubanjiang-casero', 'hidromiel', 'kefir-de-leche', 'kefir-de-agua', 'verduras-fermentadas-mixtas', 'ajo-fermentado', 'hot-sauce-fermentada', 'pepinillos-en-salmuera-lactica', 'chucrut-casero', 'semillas-de-lino-y-chia', 'semillas-de-amapola', 'nigella-y-comino-negro', 'fenogreco', 'mastic-y-resina-de-lentisco', 'agua-de-azahar-y-rosa', 'kala-namak-y-sales-especiales', 'alcaravea-y-comino-de-prado', 'ajowan-y-semillas-de-apio', 'mace-y-macis', 'mejorana', 'melisa-y-hierba-luisa', 'hojas-comestibles', 'cubeba-y-pimientas-largas', 'acedera', 'culantro-largo-y-hierbas-tailandesas', 'epazote-y-hierbas-mexicanas', 'shiso-y-hierbas-japonesas', 'hoja-de-lima-kaffir-y-curry', 'hierba-de-limon', 'hierba-de-san-pedro-y-hierbas-aromaticas-raras', 'cebollino', 'apio-hierba-y-perejil-de-tallo', 'salvia', 'perifollo-tuberoso', 'nabiza', 'estragon-y-perifollo', 'menta-y-hierbabuena', 'pebrella', 'huitlacoche', 'huacatay-y-hierbas-andinas', 'maitake', 'seta-de-chopo', 'shimeji-y-enoki', 'pie-azul', 'oronja', 'perrechico', 'macrolepiota', 'senderuela', 'gurumelo', 'soupe-au-pistou', 'daube-provenzal', 'scaloppine-al-limone', 'brandada-de-bacalao', 'moules-marinieres', 'ensalada-nicoise', 'gratin-dauphinois', 'pasta-e-fagioli', 'orecchiette-con-cime-di-rapa', 'espaguetis-con-almejas', 'acqua-pazza', 'fritto-misto', 'pollo-alla-cacciatora', 'caponata', 'polpo-alla-luciana', 'panzanella', 'fiorentina', 'pasta-con-sardinas', 'pasta-alla-norma', 'saltimbocca', 'perlas-de-cebolla-encurtidas', 'achaar', 'piccalilli', 'setas-en-escabeche', 'tomates-cherry-encurtidos', 'remolacha-encurtida', 'lombarda-encurtida', 'ajos-encurtidos', 'limon-en-salazon', 'gari', 'tsukemono', 'giardiniera', 'zanahorias-alinadas', 'pimientos-en-vinagre', 'berenjenas-de-almagro', 'cerezas-en-vinagre', 'curtido-salvadoreno', 'nabo-rosa-encurtido', 'alcaparras-caseras', 'pepinillos-en-vinagre', 'menu-con-chef-invitado', 'menu-de-arroces-y-pastas', 'sopas-de-apertura', 'cocteles-de-cocina', 'menu-de-postres', 'cenas-en-casa', 'menu-para-llevar', 'menu-de-gala', 'menu-de-brunch', 'menu-de-tapas-y-raciones', 'menu-de-setas', 'menu-de-caza', 'menu-de-mar', 'menu-de-brasa', 'menu-de-navidad', 'menu-de-celebracion', 'menu-infantil', 'menu-para-alergias-e-intolerancias', 'menu-vegano-de-autor', 'menu-vegetariano-de-autor', 'helado-de-regaliz', 'copas-de-helado-clasicas', 'nougat-glace', 'helados-veganos', 'helado-de-mantequilla-de-cacahuete', 'helado-de-matcha', 'sorbete-de-pepino-y-hierbas', 'sorbete-de-tomate', 'horchata-de-chufa', 'balance-de-helados', 'helado-de-lavanda', 'baked-alaska', 'helado-de-azafran', 'helado-de-fior-di-latte', 'helado-de-turron', 'helado-de-caramelo-salado', 'helado-de-stracciatella', 'helado-de-aceite-de-oliva', 'granita-siciliana', 'helado-de-jengibre', 'sabich', 'manti', 'kleftiko', 'briam', 'saganaki', 'horiatiki', 'gemista', 'pastitsio', 'koshari', 'ful-medames', 'zaalouk', 'mechoui', 'brik', 'maqluba', 'mujaddara', 'menemen', 'iskender-kebab', 'kisir', 'koftas-y-keftedes', 'fatteh', 'pepino-de-ibiza-y-pepino-amargo', 'tomates-secos', 'lechugas-de-hoja-de-roble-y-lollo', 'cardo-rojo-y-pencas', 'calabaza-de-verano-y-patison', 'pimiento-de-gernika-y-de-padron', 'tomatillo-y-physalis', 'nopal', 'chayote-y-calabazas-tropicales', 'okra', 'col-de-bruselas', 'cebolla-dulce-y-cebolla-de-temporada', 'remolacha-amarilla-y-chioggia', 'patatas-de-colores', 'rabanos-y-rabanitos', 'zanahorias-de-colores', 'calabaza-kabocha', 'tomate-raf-y-tomates-de-variedad', 'tallos-y-pencas-de-verdura', 'hojas-de-raiz-y-tallos-comestibles', 'caldo-de-pollo-con-jengibre', 'fondo-de-conejo', 'caldo-de-gallina', 'caldo-de-pescado-azul', 'caldo-de-puerro-y-apio', 'glasa-de-setas', 'glace-de-marisco', 'glace-de-pescado', 'dashi-de-sardina', 'fondo-para-aspic', 'caldo-de-huesos', 'fondo-de-pichon', 'torigara', 'caldo-de-kimchi', 'caldo-de-chucrut', 'caldo-de-calabaza-asada', 'caldo-de-cebolla-asada', 'jugo-de-pato', 'jugo-de-pollo-asado', 'remouillage', 'higados-de-ave', 'huevos-de-codorniz-y-de-pato', 'pato-de-granja-y-pato-silvestre', 'foie-de-pato-entero', 'ancas-de-rana', 'tordos-y-zorzales', 'alitas-de-pato-y-carcasas', 'gallo-de-corral', 'pollo-de-ciclo-largo', 'oca-y-ganso', 'anade-y-pato-salvaje', 'ganso-de-navidad', 'pato-mulard', 'patas-de-pollo-y-menudillos', 'pavipollo', 'picanton', 'pintada-o-gallina-de-guinea', 'alitas-y-carcasas-de-pollo', 'pechuga-y-contramuslo', 'pollo-de-corral-razas-y-crianza', 'arroz-con-pato', 'migas-de-harina', 'sopa-de-almendras', 'pastel-murciano', 'gofio-y-escaldon', 'potaje-de-berros', 'puchero-canario', 'conejo-en-salmorejo', 'migas-ruleras', 'atun-encebollado', 'alboronia', 'sopa-de-picadillo', 'puchero-andaluz', 'berza-andaluza', 'pote-asturiano', 'angulas-a-la-bilbaina', 'bacalao-club-ranero', 'tagarninas-con-huevo', 'remojon-granadino', 'tortilla-sacromonte', 'tarte-bourdaloue', 'gateau-nantais', 'tarte-au-sucre', 'tarte-aux-noix-du-perigord', 'choux-craquelin', 'croquembouche', 'flan-patissier', 'far-breton', 'crema-chiboust', 'bavarois', 'dacquoise', 'tarte-tropezienne', 'pithiviers', 'galette-des-rois', 'whoopie-pies', 'verrines-y-postres-en-vaso', 'frutas-escarchadas', 'tartaletas-y-barquetas', 'religieuses', 'madeleines-y-financiers', 'salsa-de-ajo-y-limon-a-la-brasa', 'salsa-de-coliflor-y-nuez', 'salsa-de-yogur-y-ajo-ahumado', 'salsa-de-tomate-asado-y-guindilla', 'salsa-de-curry-para-pescado', 'salsa-de-coco-y-lima', 'burro-e-salvia', 'aglio-olio-e-peperoncino', 'salsa-de-gorgonzola', 'pesto-trapanese', 'salsa-pizzaiola', 'salsa-de-apio-y-manzana', 'salsa-de-almendras-y-ajo-tostado', 'salsa-de-pernod-y-hinojo', 'salsa-verde-de-berros', 'salsa-de-remolacha-y-rabano', 'salsa-de-zanahoria-y-jengibre', 'salsa-de-tinta-de-calamar', 'salsa-grenobloise', 'salsa-meuniere', 'lengua-de-cordero-y-cerdo', 'tripas-y-envolturas-para-embutir', 'cabeza-y-morros-de-cerdo', 'sangre-de-cerdo-y-cordero', 'corazon-de-vacuno-y-cordero', 'tuetano-y-huesos', 'sesos-y-criadillas', 'mollejas-de-ternera', 'paleta-de-cordero-deshuesada-y-rellena', 'higado-de-ternera-y-cordero', 'caballo', 'chuletas-de-cabrito', 'menudos-de-cordero', 'cabeza-de-cordero', 'oveja-y-cordero-de-la-isla', 'pajarilla-y-bazo', 'cuello-y-pecho-de-cordero', 'borrego-y-carnero', 'pierna-y-paletilla-de-cordero', 'razas-de-cordero-y-oveja', 'xato', 'pescado-en-cazuela-de-roca', 'titaina', 'paella-valenciana', 'putxero-valenciano', 'mandonguilles-amb-sepia', 'suquet-de-peix', 'bacalao-a-la-llauna', 'borreta', 'botifarra-amb-mongetes', 'cap-i-pota', 'pericana', 'panades-mallorquinas', 'cocarrois', 'calamars-farcits', 'gerret-frit', 'pastis-de-peix', 'pebres-farcits', 'bunyols-de-bacalla', 'bacalao-con-samfaina', 'colaborar-con-cientificos', 'aprender-de-otros-oficios', 'dar-el-salto-a-un-proyecto-propio', 'de-segundo-a-jefe-de-cocina', 'pop-up-y-cenas-puntuales', 'escribir-un-libro-de-cocina', 'marca-personal', 'hablar-en-publico', 'idiomas-para-cocineros', 'formacion-continua', 'congresos-y-ferias', 'estudiar-un-producto-a-fondo', 'biblioteca-personal-de-cocina', 'ergonomia-del-puesto', 'mantener-la-calma-en-el-servicio', 'cuidar-el-cuerpo-en-la-cocina', 'preparar-una-entrevista', 'redactar-el-cv-de-cocinero', 'dar-feedback-a-un-cocinero', 'adaptar-una-receta-ajena', 'salsa-de-piquillo', 'salsa-de-queso-de-cabra-y-miel', 'salsa-de-sobrasada', 'salsa-de-pedro-ximenez', 'vinagreta-de-pimenton', 'alino-agridulce-de-fruta', 'alino-de-aceitunas-y-citricos', 'alino-de-tomate-seco', 'alino-de-granada', 'alino-de-parmesano', 'alino-de-yogur-y-hierbas', 'alino-de-citricos-y-jengibre', 'alino-de-ajo-negro', 'alino-de-miso-y-limon', 'vinagreta-de-miel-y-limon', 'vinagreta-de-jerez-y-chalota', 'vinagreta-de-pimiento-asado', 'vinagreta-de-frutos-secos', 'vinagreta-templada', 'vinagreta-de-mostaza-a-la-antigua', 'roscos-de-vino', 'pastelitos-de-gloria', 'bollos-prenaos', 'croissant-de-almendra', 'soletillas', 'lenguas-de-gato', 'rosquilletas', 'pan-de-muerto', 'conchas-mexicanas', 'tarte-fine-de-hojaldre', 'chaussons-aux-pommes', 'cabello-de-angel', 'croissant-de-pistacho', 'scones', 'muffins', 'bomba-de-crema', 'medialunas', 'danesas', 'pain-aux-raisins-y-caracolas', 'brioche-suisse', 'cerdo-negro-mallorquin', 'rabo-de-cerdo-y-pies', 'jamon-fresco-y-paletilla-de-cerdo', 'cecina-y-tasajo-de-vacuno-curado', 'carrillada-de-cerdo', 'chuletas-y-cinta-de-lomo-de-cerdo', 'costillas-de-cerdo', 'costilla-corta-coreana', 'pastrami-y-corned-beef', 'wagyu-y-vacuno-marmoleado', 'vacuno-por-razas-y-edades', 'tri-tip', 'flat-iron-y-denver', 'carrillera-de-vacuno', 'lengua-de-vacuno', 't-bone-y-porterhouse', 'tira-de-asado-y-costillar-de-vacuno', 'entrecot-y-ojo-de-bife', 'picanha-y-cuadril', 'solomillo-de-vacuno', 'pasta-de-curry-casera', 'salsa-de-ajo-y-chile-de-sichuan', 'salsa-de-pimiento-ahmar', 'yuzu-kosho', 'salsa-de-ciruela-umeboshi', 'salsa-de-tamarindo', 'sweet-chili', 'sriracha-casera', 'salsa-de-sesamo-negro', 'salsas-para-dumplings', 'salsa-karashi-su-miso', 'dengaku-y-misos-glaseados', 'mayonesa-japonesa', 'salsa-agridulce-cantonesa', 'amba', 'matbucha', 'nam-prik', 'hong-you', 'biber-salcasi', 'acuka', 'alcachofas-a-la-montillana', 'gallinejas-y-entresijos', 'olla-podrida', 'zurrukutuna', 'lengua-de-ternera-en-salsa', 'bocadillo-de-calamares', 'lomo-de-orza', 'tortillitas-de-camarones', 'pimientos-del-piquillo-rellenos', 'carrillada-al-vino-tinto', 'bonito-con-tomate', 'rape-en-salsa-de-almendras', 'habas-a-la-catalana', 'manitas-de-cerdo-guisadas', 'pollo-al-ajillo', 'cordero-al-chilindron', 'calamares-a-la-romana', 'solomillo-al-cabrales', 'huevos-al-plato', 'tortilla-de-patatas', 'atun-de-aleta-azul-cortes-de-sushi', 'alosa', 'cabezas-y-colas-de-pescado', 'pintarroja-y-mielga', 'perca-y-lucioperca', 'lobo-de-mar', 'pescado-de-la-isla-por-temporada', 'pescado-ahumado', 'esturion-y-caviar', 'lamprea', 'lecha-y-seriola-joven', 'caballa-fresca-japonesa', 'listado', 'rabil-y-patudo', 'mabre', 'pez-lagarto', 'tordo-de-roca-y-vaca', 'oblada', 'chopa', 'rubio-y-garneo', 'panecillos-de-mesa', 'pan-de-calabaza-y-verdura', 'pan-de-chicharrones', 'pan-de-nueces-y-pasas', 'pan-de-patata', 'pan-de-hamburguesa', 'pan-sin-gluten', 'formado-y-corte-del-pan', 'pao-de-queijo', 'hogaza-gallega', 'pan-de-viena', 'pan-de-maiz', 'pan-integral-y-de-espelta', 'pan-de-semillas', 'fougasse', 'baguette', 'pretzels', 'bagels', 'pan-payes', 'pan-de-centeno', 'caramelizar-carnes-y-asados', 'ahumado-de-agua-y-liquidos', 'bano-maria-y-cocer-al-bano', 'agua-de-mar-en-cocina', 'semifritura-y-fritura-en-sarten', 'crepes-saladas-y-galettes', 'tostar-pan-y-picatostes-en-sarten', 'aceite-de-fritura', 'calibrar-y-gobernar-el-horno', 'horno-con-vapor-y-humedad', 'cocinar-en-su-jugo', 'cocinar-bajo-papel-cartucho', 'mantequilla-clarificada-y-grasas-de-sarten', 'pilaf-y-arroces-sueltos', 'coccion-de-legumbres', 'tostado-de-frutos-secos', 'tostado-de-especias-y-semillas', 'sudado-de-verduras-y-carnes', 'sofreir-ajos-sin-quemar', 'deglasear-y-salsa-de-sarten', 'salsa-de-pina-y-habanero', 'salsa-borracha', 'salsa-ocopa', 'salsa-de-mantequilla-cajun', 'salsa-de-ajo-y-yogur-turca', 'salsa-macha', 'pico-de-gallo', 'salsa-gold-de-mostaza', 'salsa-miel-y-mostaza', 'salsa-carolina', 'salsa-mil-islas', 'salsa-de-queso-cheddar', 'ranch-y-dressings-cremosos', 'salsa-buffalo', 'gravy', 'aji-de-huacatay', 'salsa-cremosa-de-chipotle', 'worcestershire-casera', 'salsa-de-aguacate-y-tomatillo', 'aji-verde-peruano', 'lechas-y-higados-de-pescado', 'huevas-de-pescado-frescas', 'gambon-y-gamba-rosada', 'oreja-de-mar', 'tinta-de-cefalopodos', 'pulpo-comun', 'pota-y-jibia', 'langostino-congelado-y-calibres', 'marisco-congelado-y-precocido', 'ostion-y-ostra-del-pacifico', 'espardenyes-y-holoturias', 'ortiguillas-y-anemonas', 'almeja-japonesa-y-de-cultivo', 'cangrejo-real-y-de-las-nieves', 'navajas-y-muergos', 'gamba-nordica-y-camaron-de-aguas-frias', 'santiaguino-y-cigarra-de-mar', 'bivalvos-depuracion', 'pulpitos-y-pulpo-baby', 'chopitos-y-puntillitas', 'ingrediente-ancla-y-satelites', 'sorpresa-y-expectativa', 'humor-en-cocina', 'trampantojo', 'jugar-con-la-escala', 'tres-escalas-de-un-plato', 'preguntas-que-abren-platos', 'crear-desde-una-fecha', 'crear-desde-una-musica', 'crear-desde-una-imagen', 'crear-desde-un-equipo', 'crear-con-un-solo-utensilio', 'crear-con-limite-de-tiempo', 'mood-board-de-un-plato', 'capas-de-sabor', 'sustituir-un-ingrediente-clave', 'fusion-de-dos-cocinas', 'invertir-un-plato', 'analogia-y-metafora', 'matriz-de-ideas', 'fraisier', 'saint-honore', 'tarta-de-cafe-y-nueces', 'paris-brest', 'trifle', 'pecan-pie', 'apple-pie', 'tarta-de-whisky', 'angel-food-y-chiffon', 'bundt-cake', 'coulant-de-chocolate', 'sticky-toffee-pudding', 'pots-de-creme', 'ile-flottante', 'banoffee', 'banana-bread', 'cookies-de-chocolate', 'tarta-de-la-abuela', 'tarta-de-limon-merengada', 'pastel-de-limon-y-amapola', 'limpiar-y-mantener-la-parrilla', 'brasa-final-tras-baja-temperatura', 'costilla-alta-y-tomahawk', 'salado-previo-a-la-brasa', 'grasa-y-llamaradas', 'maderas-y-serrines-para-ahumar', 'ahumar-en-frio-lacteos-y-grasas', 'pan-y-masas-a-la-brasa', 'huevos-y-queso-a-la-brasa', 'marcas-de-parrilla-y-cuadricula', 'pato-a-la-brasa', 'cordero-y-cabrito-a-la-brasa', 'costillar-y-costillas-a-la-brasa', 'pescado-en-filete-a-la-brasa', 'cefalopodos-a-la-brasa', 'marisco-a-la-brasa', 'cocina-indirecta-y-tapa-cerrada', 'zonas-de-calor-en-la-parrilla', 'carbon-y-lenas-para-cocinar', 'encender-y-gobernar-la-brasa', 'salsa-mousseline', 'salsa-villeroi', 'salsa-chaud-froid', 'salsa-duglere', 'salsa-vin-blanc', 'salsa-financiere', 'salsa-newburg', 'salsa-poulette', 'salsa-albufera', 'salsa-matelote', 'salsa-madeira', 'salsa-bigarade', 'salsa-thermidor', 'salsa-remoulade', 'salsa-nantua-y-cardenal', 'salsa-colbert', 'salsa-aurora', 'salsa-bercy', 'salsa-paloise', 'salsa-chasseur', 'gallineta-nordica', 'lucio', 'abadejo-y-carbonero', 'pez-sable', 'fletan', 'cazon-y-marrajo', 'bacaladilla', 'morralla-y-pescado-de-fritura', 'sama-y-palometa', 'pez-gato-y-siluro', 'tordos-de-mar-y-doncellas', 'escolar-y-pez-mantequilla', 'pescado-congelado-a-bordo', 'pescado-salvaje-y-de-acuicultura', 'senales-de-frescura-del-pescado', 'arenque-y-espadin', 'ikura-y-huevas-de-salmon', 'pez-aguja', 'salpa', 'alacha-y-sardinela', 'salsa-lionesa', 'punto-del-pescado', 'tecnologia-de-barreras', 'pectina-y-textura-vegetal', 'microbios-de-la-fermentacion', 'reactividad-de-recipientes', 'rigor-mortis', 'taramosalata', 'salsa-de-azafran', 'salsas-de-coral-y-erizo', 'salsa-bulhao-pato', 'salsa-raito', 'salsa-meurette', 'ajo-cabanil', 'caldo-de-pulpo-y-cefalopodos', 'caldo-de-bacalao', 'liquidos-de-conserva-como-alino', 'persillade', 'caldo-de-alcachofas', 'aguas-de-coccion-con-almidon', 'dibujar-platos', 'variaciones-sobre-un-tema', 'revisitar-tus-platos', 'crear-desde-un-concepto', 'colaborar-con-otros-creadores', 'despensa-de-la-casa', 'recetas-del-equipo', 'plan-de-aprendizaje', 'tener-un-mentor', 'escribir-tu-idea-de-cocina', 'salsa-de-nadal', 'pastissets', 'postres-de-higo', 'citricos-confitados', 'orangettes-y-fruta-banada', 'florentinas', 'malvaviscos', 'mendiants-y-rochers', 'amaretti-y-almendrados', 'bombones-de-caramelo', 'chocolate-a-la-taza', 'tabletas-de-chocolate', 'babka', 'xuixos', 'bunuelos-de-viento', 'plum-cake-y-cakes-de-fruta', 'postres-de-melon-y-sandia', 'profiteroles', 'postres-de-granada', 'pan-de-leche-japones', 'cogollos-a-la-brasa', 'alcachofas-a-la-brasa', 'puerros-a-la-brasa', 'mazorcas-a-la-brasa', 'coles-a-la-brasa', 'tomates-a-la-brasa', 'esparragos-a-la-brasa', 'cebollas-a-la-brasa', 'brochetas-de-verdura', 'frutas-a-la-brasa-de-guarnicion', 'llampuga', 'peix-sec', 'bacoreta-y-melva', 'mujol-y-lisa', 'niscalos', 'boletus', 'colmenillas', 'trompetas-de-la-muerte', 'laurel-oregano-y-hierbas-secas', 'canela-y-especias-dulces', 'sumac-y-especias-acidas', 'salicornia-y-plantas-de-costa', 'verdolaga-y-hierbas-silvestres', 'tupinambo-y-salsifi', 'frutas-exoticas', 'frutos-silvestres', 'oliaigua', 'llom-amb-col', 'atun-a-la-ibicenca', 'conejo-con-cebolla', 'sepia-con-guisantes', 'arroz-del-senyoret', 'arroz-caldoso-de-bogavante', 'arroz-de-verduras', 'lentejas-estofadas', 'fabes-con-almejas', 'potaje-de-vigilia', 'espetos-de-sardinas', 'chuletillas-al-sarmiento', 'pulpo-a-la-brasa', 'chuleton-a-la-brasa', 'pollo-a-la-brasa-y-al-ast', 'pozole', 'sopa-de-miso', 'spanakopita', 'harira', 'khachapuri', 'pollo-jerk', 'moros-y-cristianos', 'pierogi-y-pelmeni', 'salsa-diabla', 'salsa-poivrade-y-grand-veneur', 'alcalis-y-bicarbonato', 'dureza-del-agua', 'maduracion-de-frutas-y-etileno', 'congelacion-y-cristales-de-hielo', 'color-de-la-carne-y-mioglobina', 'puttanesca-y-arrabbiata', 'piri-piri-y-salsas-de-chile-africanas', 'toum', 'salsa-de-mostaza-y-eneldo', 'mojo-cubano', 'salsa-verde-italiana', 'ezme', 'duxelles', 'farsas-y-muselinas', 'caldo-de-tomate-asado', 'alinos-cremosos-para-ensalada', 'dashi-de-jamon', 'caldo-de-vainas-de-guisante-y-habas', 'cuaderno-de-cocina', 'catas-comparadas', 'trabajar-con-un-productor', 'el-acabado-del-plato', 'disenar-el-bocado', 'recibir-una-critica', 'crear-un-plato-en-una-semana', 'aprender-una-cocina-extranjera', 'investigar-la-historia-de-un-plato', 'jugar-con-la-forma', 'helado-de-vainilla', 'helado-de-chocolate', 'helado-de-yogur', 'sorbetes-de-citricos', 'barquillos-y-obleas', 'nata-montada-y-chantilly', 'tierras-y-polvos-dulces', 'rosquillas-de-san-isidro', 'fartons', 'bunuelos-de-calabaza', 'postres-de-cafe', 'bollos-suizos', 'mantecadas', 'miguelitos', 'stollen', 'flores-cristalizadas', 'cremas-untables-de-frutos-secos', 'selva-negra', 'leche-asada', 'cocadas', 'cremas-de-verdura-calientes', 'salteado-de-primavera', 'verduras-de-verano-a-la-plancha', 'verduras-de-otono-asadas', 'verduras-de-invierno-glaseadas', 'pipirrana', 'ensaladas-de-col', 'ensaladas-de-fruta-saladas', 'hojas-amargas', 'ensalada-campera', 'salmon', 'anguila-y-angula', 'pez-limon-y-seriola', 'presa-secreto-y-pluma', 'entrana-y-cortes-de-fibra-larga', 'cortes-de-guiso-de-vacuno', 'caza-de-pelo', 'quesos-de-vaca-del-norte', 'quesos-de-cabra', 'mostazas', 'fideos-asiaticos', 'sidra-y-cerveza-en-cocina', 'ajos-tiernos-y-cebolletas', 'nispero', 'chirimoya', 'kiwi', 'olla-gitana', 'escudella-i-carn-dolla', 'cocido-maragato', 'cocido-montanes', 'ternasco-y-lechazo-asado', 'empanada-gallega', 'atascaburras', 'sancocho-canario', 'ropa-vieja', 'caldereta-extremena', 'caparrones', 'frito-mallorquin', 'imam-bayildi', 'lahmacun-y-pide', 'shawarma', 'fesenjan', 'moqueca', 'empanadas-criollas', 'rendang', 'nasi-goreng', 'mapo-tofu', 'borscht', 'despiece-de-cordero', 'picar-carne-y-hamburguesas', 'salsa-perigueux', 'salsa-normanda', 'sineresis-y-estabilidad-de-geles', 'espumas-y-burbujas', 'viscosidad-y-punto-de-napado', 'solubilidad-y-extraccion-del-sabor', 'pasteurizacion-y-esterilizacion', 'salsa-cumberland-y-salsas-inglesas', 'hoisin-y-salsas-chinas', 'sambal', 'chutneys-frescos-y-raita', 'pebre-y-aji-colombiano', 'salsa-marinera', 'tkemali-y-adjika', 'caldo-de-moluscos', 'caldo-de-cortezas-de-queso', 'fondo-de-cerdo-y-manitas', 'caldo-de-legumbre-y-aquafaba', 'caldo-de-mazorcas-de-maiz', 'beurre-monte', 'fotografiar-platos', 'escribir-una-receta', 'de-un-vino-a-un-plato', 'texturas-en-el-plato', 'preparar-un-concurso', 'ensenar-una-tecnica', 'cocinar-en-una-demostracion', 'el-servicio-de-pan', 'elegir-la-vajilla', 'cocinar-con-lo-del-mercado', 'tres-leches', 'brigadeiros', 'linzer-y-tartas-de-celosia', 'kaiserschmarrn', 'pao-de-lo', 'castella-y-bizcochos-japoneses', 'maamoul', 'halva', 'caneles', 'charlottes', 'torta-caprese', 'montaje-y-cobertura-de-tartas', 'manga-pastelera-y-escudillado', 'precision-en-pasteleria', 'panes-trenzados', 'rollos-de-canela', 'casadielles', 'pantxineta', 'leche-merengada', 'cocas-dulces-de-fiesta', 'verduras-de-hoja-salteadas', 'berenjenas-fritas-con-miel', 'tomate-alinado', 'polenta-cremosa', 'lombarda-guisada', 'pimientos-fritos-y-padron', 'al-ajillo', 'patatas-revolconas', 'legumbres-salteadas-de-guarnicion', 'picos-y-reganas', 'pez-espada-y-emperador', 'mero-y-cherna', 'corvina', 'necora-y-cangrejos', 'moluscos-de-roca', 'galeras', 'cardo-y-borraja', 'verduras-asiaticas', 'datiles-y-frutas-secas', 'quesos-curados-de-oveja', 'levaduras-y-gasificantes', 'conservas-de-pescado-y-marisco', 'morcilla-y-embutidos-de-sangre', 'chorizo-y-embutidos-curados', 'cecina', 'raor-y-pescados-de-la-isla', 'caldeirada', 'alubias-de-tolosa', 'judiones-de-la-granja', 'cochifrito', 'esgarraet', 'gazpacho-manchego', 'pochas', 'escaldums', 'zarangollo', 'michirones', 'duelos-y-quebrantos', 'flamenquin', 'tom-yum', 'som-tam', 'banh-mi', 'rollitos-de-papel-de-arroz', 'adobo-filipino', 'dolmas', 'kibbeh', 'arroz-persa-tahdig', 'injera-y-wats', 'locro', 'pastel-de-choclo', 'despiece-de-pescados-grandes', 'actividad-de-agua', 'transferencia-de-calor', 'punto-de-fusion-de-las-grasas', 'enzimas-en-cocina', 'amargor-y-astringencia', 'densidad-y-grados-brix', 'picante-y-pungencia', 'nuoc-cham-y-nam-jim', 'ssamjang-y-salsas-coreanas', 'goma-dare-y-salsas-de-sesamo', 'huancaina-y-salsas-de-aji', 'chermoula-y-zhug', 'avgolemono', 'ajada-gallega', 'tare-japonesa', 'fondos-ahumados-y-de-brasa', 'jugo-de-espinas-asadas', 'caldo-claro-chino', 'alinos-japoneses-de-vinagre', 'fondos-a-presion', 'simplificar-un-plato', 'el-aroma-en-el-plato', 'salir-de-un-bloqueo-creativo', 'de-la-prueba-a-la-receta-fija', 'crear-con-cinco-ingredientes', 'rutina-semanal-de-i-d', 'aprender-del-comensal', 'sesiones-de-ideas-en-equipo', 'construir-un-postre', 'la-verdura-como-protagonista', 'polvorones-y-mantecados', 'yemas-y-dulces-de-convento', 'sobaos-y-quesada', 'carquinolis-y-biscotti', 'brazo-de-gitano', 'tarta-opera-y-entremets', 'pastel-de-nata', 'baklava-y-pasteles-de-filo', 'cannoli', 'pestinos-y-dulces-de-sarten', 'kouign-amann', 'robiols-y-crespells', 'galletas-especiadas', 'berlinas-y-donuts', 'castanas-en-dulce', 'cremas-de-mantequilla', 'glaseados-y-glasa-real', 'frutas-flambeadas', 'pan-de-higo-y-dulces-de-fruta-seca', 'alfajores', 'salsas-de-mesa-caseras', 'mantequilla-casera', 'huevos-encurtidos-y-marinados', 'granos-y-fideos-de-verdura', 'alinos-para-ostras-y-crudos-de-mar', 'ensaladilla-rusa', 'chicharrones-y-cortezas', 'salsas-de-rabano-picante', 'pure-de-castanas-salado', 'ensaladas-de-citricos', 'buey-de-mar-y-centollo', 'vieiras-y-zamburinas', 'trucha-y-pescados-de-rio', 'remolacha-y-raices', 'calabacin-y-pepino', 'judia-verde-y-habas', 'pimientas', 'quesos-azules', 'besugo-y-pargo', 'cerdo-de-capa-blanca', 'castana-y-caqui', 'mantecas-y-grasas-animales', 'quesos-frescos-y-de-pasta-hilada', 'yuca-y-tuberculos-tropicales', 'aceites-de-semillas-y-frutos-secos', 'pastas-fermentadas-de-asia', 'papas-arrugadas', 'migas-de-pastor', 'cachopo', 'menestra-de-verduras', 'limpiar-y-abrir-marisco', 'bridar-y-mechar', 'deshuesar-y-enrollar-piezas', 'pulir-y-limpiar-carnes', 'sopa-de-cebolla', 'arancini', 'bulgogi-y-barbacoa-coreana', 'okonomiyaki', 'bacalao-ajoarriero', 'porrusalda', 'patatas-a-la-riojana', 'gazpachuelo', 'trinxat', 'descongelar-y-atemperar', 'cazuelas-de-barro-y-hierro', 'afilar-y-cuidar-cuchillos', 'feijoada', 'bacalhau-a-bras', 'goulash', 'chili-con-carne', 'zarzuela', 'pescado-a-la-espalda', 'fideua-negra-y-arroz-negro', 'salmonete', 'merluza-y-pescadilla', 'lenguado-y-pescados-planos', 'langostino-y-gamba-blanca', 'salpicon-y-cocteles-de-marisco', 'steak-tartar-y-carne-cruda', 'albondigas', 'guisos-de-caza', 'pates-de-higado', 'embutidos-caseros-frescos', 'vacio-equipo-y-seguridad', 'panes-de-alta-hidratacion', 'ensaladas-de-autor', 'pavo', 'jamon-curado', 'coles-y-brasicas', 'manzana-y-pera', 'coca-de-patata', 'tarta-de-naranja-entera', 'helados-de-frutos-secos', 'frutas-maceradas', 'postres-de-algarroba', 'milhojas-y-palmeras', 'caramelos-y-toffees', 'postres-de-miel', 'pincelados-para-brasa', 'panisse-y-polenta-frita', 'pures-ahumados', 'crujientes-de-cereal-y-semillas', 'emulsiones-ahumadas', 'mantequillas-de-algas-miso-y-verdura', 'menu-a-cuatro-manos', 'cocinar-con-un-solo-color', 'contraste-de-temperaturas', 'de-un-viaje-a-un-plato', 'reinterpretar-un-clasico', 'cocinar-para-el-visitante', 'sushi-y-sashimi', 'kimchi', 'biryani', 'dal-y-curries-de-legumbre', 'tandoor-y-asados-especiados', 'causa-y-ajies-peruanos', 'cochinita-pibil', 'tonkatsu-y-karaage', 'arroz-con-costra', 'fideos-a-la-cazuela', 'pisto-y-sanfaina', 'lasana-y-pasta-al-horno', 'pepitoria-y-guisos-de-ave', 'pastela-y-pasteles-de-carne', 'arroz-por-variedades', 'cereales-y-pseudocereales', 'tempeh-y-seitan', 'caracoles', 'lenteja-y-garbanzo-por-variedades', 'chiles-secos-y-frescos', 'churros-y-masas-fritas', 'pastel-vasco-y-tartas-rellenas', 'strudel-y-masas-estiradas', 'mazapanes-y-pastas-de-almendra', 'postres-helados-montados', 'postres-asiaticos', 'polos-y-helados-de-palo', 'sorbetes-de-vino-y-cava', 'mignardises-de-fruta', 'requeson-y-postres-de-queso-fresco', 'untables-de-queso-fresco', 'frutas-encurtidas', 'kimchi-rapido-de-guarnicion', 'cremas-frias-de-verdura', 'pures-de-fruta-salados', 'clorofila-y-colores-naturales', 'guarniciones-de-setas', 'verduras-rellenas', 'panes-rapidos-sin-levadura', 'flao', 'greixonera', 'orelletes-y-bunyols', 'glaseado-de-verduras', 'asado-de-verduras', 'encurtidos-rapidos', 'tempura', 'ponzu-y-salsas-citricas', 'miso-y-koji', 'ceviche-y-crudos', 'pato', 'cordero', 'legumbres', 'salazones-y-huevas', 'pollo-y-aves', 'chocolate-y-templado', 'hojaldre', 'bizcochos', 'quesos-en-cocina', 'citricos', 'tomate', 'gelificantes-y-espesantes', 'esferificacion', 'papillote-y-vapor', 'tarta-de-queso', 'crema-catalana-y-flan', 'mousses-y-cremosos', 'sable-y-galletas', 'brioche', 'masas-laminadas-fermentadas', 'tejas-y-crujientes-dulces', 'frutas-en-almibar', 'fruta-asada', 'coulis-y-geles-de-fruta', 'caldo-de-roca', 'caldo-de-verduras-tostadas', 'fondo-oscuro-de-ave', 'grasas-infusionadas', 'sales-aromaticas', 'tomate-confitado', 'salsa-tahina-limon', 'ensalada-de-hierbas', 'labneh', 'crema-ajo-asado', 'menu-de-temporada', 'producto-de-la-isla', 'catas-y-notas', 'de-la-tecnica-al-plato', 'dorada-y-lubina', 'gallo-y-rodaballo', 'gamba-roja', 'cigala-y-langosta', 'erizo-de-mar', 'cerdo-iberico', 'conejo', 'cabrito', 'ternera-lechal', 'calabaza', 'berenjena', 'pimientos', 'escalfado', 'braseado', 'salteado-y-wok', 'plancha-y-sarten', 'coccion-a-la-sal', 'gratinado', 'clarificacion', 'infusiones', 'caramelizacion-de-verduras', 'coccion-en-hoja-y-ceniza', 'lacado-de-carnes', 'asado-al-horno', 'panna-cotta-y-cuajadas', 'souffle', 'tartas-de-fruta', 'bizcochos-humedos', 'pasta-choux', 'turrones-y-pralines', 'confituras-y-mermeladas', 'helados-sin-maquina', 'pan-y-focaccia', 'coca-y-masas-saladas', 'caldo-de-setas', 'garum-y-salsas-de-pescado', 'jugos-de-verdura', 'vinagres-aromatizados', 'conservas-en-aceite', 'pastas-de-especias', 'pures-de-verdura', 'ensaladas-templadas', 'crujientes-salados', 'emulsiones-de-hierbas', 'pickles-de-servicio', 'maridaje-de-sabores', 'escribir-una-carta', 'cocina-de-aprovechamiento', 'temporada-mes-a-mes', 'del-plato-al-menu', 'documentar-tu-obra', 'fondo-de-cordero', 'fondo-de-caza', 'bisque', 'caldo-corto', 'rubs-y-mezclas-secas', 'sabayones-salados', 'chutneys-y-compotas-saladas', 'cebolla-confitada', 'guarniciones-de-patata', 'crudites-y-cortes', 'untables-de-legumbre', 'lacteos-fermentados', 'marinados-en-seco', 'escabechado', 'vacio-de-verduras-y-frutas', 'reposos-y-regeneracion', 'rebozados-y-empanados', 'prensados-y-terrinas', 'maduracion-de-pescado', 'ahumado-con-hierbas', 'punto-de-las-verduras', 'cortes-de-cuchillo', 'emulsiones-al-momento', 'coccion-en-costra-de-masa', 'curds-y-cremas-de-citricos', 'baba-y-savarin', 'macarons', 'bombones-y-trufas', 'gelatinas-de-fruta', 'menjar-blanc', 'petit-fours', 'postres-de-aceite-y-hierbas', 'crepes-y-gofres', 'atun-rojo-y-bonito', 'pescado-azul', 'bacalao', 'mejillon-y-almeja', 'vaca-vieja-y-buey', 'cochinillo', 'caza-de-pluma', 'huevos', 'patata-y-boniato', 'cebolla-y-ajo', 'esparrago-y-guisante', 'hinojo-y-apio', 'nombrar-un-plato', 'plato-firma', 'cocina-y-paisaje', 'coccion-de-pasta-y-noquis', 'guisos-largos', 'desalado-y-remojo', 'fileteado-de-pescado', 'despiece-de-aves', 'porcionado-y-racionado', 'horno-de-lena', 'hojas-y-brotes', 'frutos-rojos-y-fruta-de-hueso', 'miel-y-azucares', 'vinagres', 'vinos-y-licores', 'leche-nata-y-mantequilla', 'harinas-y-almidones', 'pan-del-dia-y-pan-viejo', 'pasta-seca', 'aceitunas-y-alcaparras', 'frutos-secos', 'algas', 'raya-y-pescados-de-fondo', 'sobrasada-y-embutidos', 'flores-comestibles', 'melon-y-sandia', 'granada-y-membrillo', 'memoria-del-sabor', 'un-solo-producto', 'del-error-al-plato', 'prueba-con-el-equipo', 'inspiracion-fuera-de-la-cocina', 'risotto-y-arroces-cremosos', 'arroz-japones-y-al-vapor', 'tortillas-de-maiz-y-nixtamal', 'tortilla-y-huevos-de-brunch', 'tostadas-y-montaditos', 'kombucha-y-fermentados-de-bebida', 'shrubs-y-cordiales', 'dumplings-y-masas-al-vapor', 'curry-y-guisos-especiados', 'robata-y-parrilla-japonesa', 'uva-y-pasas', 'trufa', 'azafran', 'pimenton-y-noras', 'vainilla-y-cacao', 'cafe-y-te-en-cocina', 'maiz', 'soja-y-derivados', 'sesamo', 'aromaticos-de-asia', 'coco', 'aguacate-y-frutas-tropicales', 'quesos-de-las-islas', 'ostras-y-percebes', 'reaccion-de-maillard', 'caramelizacion-de-azucares', 'gelatinizacion-de-almidones', 'coagulacion-de-proteinas', 'colageno-y-gelatina', 'grasas-punto-de-humo-y-oxidacion', 'sal-y-osmosis', 'ph-y-acidez', 'agua-y-evaporacion', 'oxidacion-y-pardeamiento', 'texturas-y-percepcion', 'temperatura-de-servicio', 'salsas-de-vino', 'salsa-de-pimienta-y-mostaza', 'gribiche-y-ravigote', 'rouille', 'salsa-vierge', 'gazpacho-y-salmorejo', 'all-i-pebre', 'salsa-de-cacahuete-y-satay', 'teriyaki-y-glaseados-de-soja', 'salsa-xo-y-aceites-de-chile', 'mole', 'tarator-y-salsas-de-frutos-secos', 'caldo-de-cocido-y-jamon', 'fondo-de-raices', 'aguas-clarificadas', 'leches-vegetales', 'gelatinas-saladas', 'salsas-de-queso', 'majados-de-temporada', 'verduras-marinadas', 'huevos-de-guarnicion', 'panes-planos', 'tierras-saladas', 'tiramisu-y-mascarpone', 'arroz-con-leche-y-natillas', 'torrijas-y-postres-de-pan', 'crumbles-de-fruta', 'pavlova-y-postres-de-merengue', 'ensaimada', 'tartas-de-frutos-secos', 'postres-de-chocolate', 'postres-con-verdura', 'salsas-dulces', 'postres-sin-gluten-y-lacteos', 'cadena-de-frio', 'gluten-y-reposo-de-masas', 'umami-glutamato-y-sinergia', 'aromas-y-volatiles', 'salsas-agridulces-y-gastriques', 'salsa-de-setas', 'bagna-cauda-y-salsas-de-anchoa', 'salsas-citricas-para-pescado', 'bullit-de-peix', 'sofrit-pages', 'frita-de-pulpo-y-de-porc', 'arroz-de-matanzas', 'borrida-de-ratjada', 'ensalada-payesa', 'cuinat', 'guisat-de-peix', 'marmitako', 'callos', 'cocido', 'fabada-y-potajes', 'croquetas', 'tacos-y-antojitos', 'menu-mediodia-y-noche', 'producto-o-tecnica', 'corregir-un-plato', 'aperitivos-y-snacks', 'final-del-menu', 'cocinar-para-compartir', 'blanqueta', 'estofados-al-vino', 'pot-au-feu', 'bullabesa', 'quiche-y-tartas-saladas', 'cassoulet-y-confit', 'ragu', 'pastas-romanas', 'ossobuco', 'vitello-tonnato', 'minestrone', 'parmigiana', 'pizza', 'tajin', 'cuscus', 'falafel-y-fritos-de-legumbre', 'shakshuka', 'musaka', 'ramen', 'pho', 'pad-thai', 'bibimbap', 'aguachile', 'barbacoa-lenta', 'caldo-de-marisco-expres', 'bases-para-arroces', 'condimentos-secos-de-la-isla', 'kebab-y-pinchos', 'arepas', 'anticuchos', 'tumbet', 'arros-brut', 'sopas-mallorquinas', 'calcots-y-salvitxada', 'mar-i-muntanya', 'canelones-de-asado', 'esqueixada-y-empedrat', 'txipirones-en-su-tinta', 'pescaito-frito', 'rabo-de-toro', 'espinacas-con-garbanzos', 'sopas-de-ajo', 'caldero', 'pulpo-a-feira', 'caldo-gallego', 'lacon-con-grelos', 'postres-clasicos-espanoles', 'clafoutis', 'panettone', 'zabaione', 'helados-de-autor', 'decoraciones-de-azucar-y-chocolate', 'roscon-y-panes-dulces', 'postres-de-fruta-por-temporada', 'galletas-de-aceite', 'tartares-y-carpaccios-vegetales', 'ensaladas-de-legumbre-y-cereal', 'rillettes-y-pates-de-pescado', 'guarniciones-de-arroz-y-cereal', 'cocina-de-verano-e-invierno', 'fuego-como-lenguaje', 'cocinar-con-restricciones', 'estilo-propio', 'aprender-de-un-stage', 'leer-un-libro-de-cocina'];
const known = () => { try { const v = localStorage.getItem(KNOWN); if (v) return new Set(JSON.parse(v)); } catch {} return new Set(entries().map(e => e.id).filter(id => !RECENT.includes(id))); };
const fresh = () => { const k = known(); return entries().filter(e => !e.mine && !k.has(e.id)); };
// Una ficha al azar, mejor una que aún no hayas leído.
function randomEntry() {
 const read = docById('lectura:estado')?.read || {}, all = entries().filter(e => !e.mine), unread = all.filter(e => !read[e.id]);
 const pool = unread.length ? unread : all;
 return pool[Math.floor(Math.random() * pool.length)];
}
const markSeen = id => { try { localStorage.setItem(SEEN, JSON.stringify([id, ...seen().filter(x => x !== id)].slice(0, 8))); } catch {} };

// ---------- Inicio: «¿Qué quieres saber?» ----------
function row(e, tab) {
 return '<li><a class="krow" href="' + href(e.id, tab) + '"><span class="krow-name">' + esc(e.name) + (saberMine(e.id)?.versions?.length ? '<span class="kmine">' + esc(t('tu versión', 'your version')) + '</span>' : '') + '</span><span class="krow-sum">' + flat(clip(e.summary || '', 160)) + '</span></a></li>';
}
const hasSearch = () => !!(query.trim() || category || fixes);
// La Biblioteca no se acaba: lo que no está escrito tal cual, se escribe ahora con el mismo formato que las demás.
const exactEntry = q => { const n = norm(q).replace(/[^a-z0-9ñ ]+/g, ' ').trim(); return entries().find(e => [e.name, ...(e.aka || [])].some(x => norm(x).replace(/[^a-z0-9ñ ]+/g, ' ').trim() === n)) || null; };
function createBlock(q, alone) {
 const title = alone ? t('«', '“') + q + t('» aún no está en tu Biblioteca', '” is not in your library yet') : t('¿Buscas «', 'Looking for “') + q + t('» tal cual?', '” exactly?');
 const sub = iaOn() ? t('ChatGPT escribe ahora su ficha completa, con el mismo formato que las demás: receta base o método, proporciones según el uso, temperaturas, claves, errores, conservación y servicio. Se queda guardada en tu Biblioteca y en el móvil.', 'ChatGPT writes its full entry now, in the same format as the rest. It stays in your library and on your phone.')
  : t('Copia la petición, pégala en ChatGPT y pega aquí su respuesta: la ficha queda guardada en tu Biblioteca. Para hacerlo en un paso, conecta ChatGPT en Ajustes.', 'Copy the request, paste it into ChatGPT and paste its answer here. To do it in one step, connect ChatGPT in Settings.');
 return '<section class="kcreate' + (alone ? ' is-alone' : '') + '" aria-labelledby="kcreateT"><h2 id="kcreateT">' + esc(title) + '</h2><p>' + esc(sub) + '</p>' +
  (iaOn() ? '<div class="row-actions row-left"><button type="button" class="btn primary" data-act="create-ia">' + icon('spark') + '<span>' + esc(t('Escribir la ficha de «', 'Write the entry for “') + q + t('»', '”')) + '</span></button></div><p class="fine" id="kcreateStatus" role="status"></p>'
   : '<div class="row-actions row-left"><button type="button" class="btn primary" data-act="create-copy">' + icon('copy') + esc(t('1. Copiar la petición', '1. Copy the request')) + '</button><a class="btn ghost" href="https://chatgpt.com/" target="_blank" rel="noopener">' + icon('out') + esc(t('2. Abrir ChatGPT', '2. Open ChatGPT')) + '</a></div>' +
     '<label class="mini" for="kReply">' + esc(t('3. Pega aquí la respuesta de ChatGPT', '3. Paste the ChatGPT answer here')) + '</label><textarea id="kReply" rows="5"></textarea><div class="row-actions row-left"><button type="button" class="btn ghost" data-act="create-save">' + icon('check') + esc(t('4. Guardar la ficha', '4. Save the entry')) + '</button></div>') + '</section>';
}
function results() {
 const q = query.trim();
 if (!hasSearch()) return {status: '', html: ''};
 const info = q ? searchInfo(q, Infinity, {category, fixes}) : null;
 const list = q ? info.list :
  entries().filter(e => (!category || e.cat === category) && (!fixes || e.errors?.length)).sort((a, b) => a.name.localeCompare(b.name, 'es'));
 const status = list.length === 1 ? t('1 entrada', '1 entry') : list.length + t(' entradas', ' entries');
 if (list.length) { const total = list.length, shown = showAll ? list : list.slice(0, MAX_ROWS), more = total > shown.length ? '<p class="kmore"><button type="button" class="btn ghost" data-act="more-results">' + esc(t('Ver las ', 'Show the ') + (total - shown.length) + t(' restantes', ' remaining')) + '</button></p>' : '';
  const rows = shown.map(e => row(e, fixes ? 'trucos' : undefined)), offer = q.length >= 3 && !category && !fixes && !info?.guessed && !exactEntry(q) ? createBlock(q, false) : '', cut = Math.min(5, rows.length);
  const dym = info?.guessed ? '<p class="kdym">' + esc(t('No hay nada escrito como «', 'Nothing is written as “') + q + t('». Quizá buscas ', '”. Maybe you mean ')) + '<a href="' + href(list[0].id) + '">' + esc(list[0].name) + '</a>' + esc(list.length > 1 ? t(' o alguna de estas:', ' or one of these:') : '.') + '</p>' : '';
  return {status, html: dym + '<ul class="krows">' + rows.slice(0, cut).join('') + '</ul>' + offer + (rows.length > cut ? '<ul class="krows">' + rows.slice(cut).join('') + '</ul>' : '') + more}; }
 if (category || fixes) return {status: t('No hay coincidencias con estos filtros.', 'No matches with these filters.'), html: ''};
 return {status, html: createBlock(q, true)};
}
const STARTERS = ['bechamel', 'mayonesa', 'fumet', 'holandesa', 'romesco', 'jugo-de-carne'];
const GUIDES = [
 ['Técnicas para verduras', 'Vegetable techniques', t('Dora con dos zonas de calor o usa vapor antes de marcar.', 'Brown in two heat zones or steam before grilling.'), ['verduras-a-la-brasa', 'verduras-al-vapor', 'escaldado-de-verduras'], 'metodo'],
 ['Salsas que se cortan', 'Split sauces', t('Distingue si falló la emulsión en frío o al calentarla.', 'Check whether the emulsion broke cold or over heat.'), ['mayonesa', 'holandesa'], 'trucos'],
 ['Jugos para carnes a la brasa', 'Jus for grilled meats', t('Consulta el fondo de partida y cómo llevarlo a un jugo de servicio.', 'Look up the starting stock and how to turn it into a jus for service.'), ['fondo-oscuro', 'jugo-de-carne'], 'receta'],
 ['Contrastes para la brasa', 'Contrasts for grilled dishes', t('Elige entre una base cremosa, un acabado crujiente y un aliño ácido.', 'Choose a creamy base, a crunchy finish or a sharp dressing.'), ['crema-berenjena-brasa', 'migas-limon', 'vinagreta-piparras'], 'receta'],
 ['Guarniciones listas para el pase', 'Sides ready for service', t('Añade una verdura asada, un puré o una salsa fría a tu plato.', 'Add a roast vegetable, a purée or a chilled sauce to your dish.'), ['patata-chafada-brasa', 'crema-garbanzos-comino', 'pimientos-asados-alinados'], 'receta'],
 ['Salsas para pescado y verdura', 'Sauces for fish and vegetables', t('Elige entre una salsa de frutos secos y una emulsión caliente de mantequilla.', 'Choose between a nut sauce and a warm butter emulsion.'), ['romesco', 'beurre-blanc', 'alino-alcaparras-limon'], 'receta']
];
function homeHtml() {
 const all = entries(), filtering = hasSearch(), result = results();
 const last = seen().map(entryById).filter(Boolean).slice(0, 4), mineList = Object.values(state.saber || {}).filter(x => x?.versions?.length && !x.deleted_at).sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at))).slice(0, 4).map(x => entryById(x.id)).filter(Boolean);
 const saved = favorites().map(entryById).filter(Boolean);
 const trash = Object.values(state.saber || {}).filter(x => x?.custom && x.deleted_at);
 const shelves = CATS.map(([id]) => [id, all.filter(e => (e.cat || 'conceptos') === id).length]).filter(([, n]) => n);
 return '<section class="kwelcome"><h1>' + esc(t('¿Qué quieres saber?', 'What do you want to know?')) + '</h1><p>' + esc(t('Cualquier elaboración, técnica o producto. Si aún no está escrita, se escribe al momento con el mismo formato que las demás.', 'Any preparation, technique or product. If it is not written yet, it gets written right away in the same format.')) + '</p>' +
  '<label class="sr" for="saberQ">' + esc(t('Buscar en la Biblioteca', 'Search the library')) + '</label><div class="searchbox searchbox-big kask">' + icon('search') + '<input id="saberQ" type="search" aria-controls="saberRes" value="' + esc(query) + '" placeholder="' + esc(t('Migas crujientes, grumos…', 'Crunchy crumbs, lumps…')) + '" autocomplete="off" enterkeyhint="search"></div>' +
  '<div class="ksearch-filters"><label for="saberCategory">' + esc(t('Estante', 'Shelf')) + '</label><select id="saberCategory"><option value="">' + esc(t('Todos los estantes', 'All shelves')) + '</option>' + shelves.map(([id]) => '<option value="' + esc(id) + '"' + (category === id ? ' selected' : '') + '>' + esc(shelfName(id)) + '</option>').join('') + '</select><label class="kfix-filter"><input id="saberFixes" type="checkbox"' + (fixes ? ' checked' : '') + '> ' + esc(t('Buscar errores y soluciones', 'Search mistakes and fixes')) + '</label></div>' +
  '<div class="kstart"' + (filtering ? ' hidden' : '') + '><span class="kstart-label">' + esc(t('Para empezar', 'To start')) + '</span>' + STARTERS.map(entryById).filter(Boolean).map(e => '<a class="kchip" href="' + href(e.id) + '">' + esc(e.name) + '</a>').join('') + '<button type="button" class="kchip" data-act="random-entry">' + esc(t('Una ficha al azar', 'A random entry')) + '</button></div></section>' +
  '<p class="fine kresult-status" id="saberStatus" role="status">' + esc(result.status) + '</p><div id="saberRes">' + result.html + '</div>' +
  '<div class="khome"' + (filtering ? ' hidden' : '') + '>' +
  (() => { const nw = fresh(); return nw.length ? '<section class="sec knew"><header class="sec-head"><div><h2>' + esc(t('Nuevo en la Biblioteca', 'New in the library')) + '</h2><p>' + esc(nw.length === 1 ? t('1 ficha que aún no has visto.', '1 entry you have not seen yet.') : nw.length + t(' fichas que aún no has visto.', ' entries you have not seen yet.')) + '</p></div><button type="button" class="linkbtn" data-act="seen-new">' + esc(t('Marcar como vistas', 'Mark as seen')) + '</button></header><div class="chips">' + nw.slice(-24).reverse().map(e => '<a class="chip" href="' + href(e.id) + '">' + esc(e.name) + '</a>').join('') + '</div>' + (nw.length > 24 ? '<p class="fine">' + esc(t('Y ', 'And ') + (nw.length - 24) + t(' más: están en sus estantes y en el buscador.', ' more: they are on their shelves and in search.')) + '</p>' : '') + '</section>' : ''; })() +
  (saved.length ? '<section class="sec"><h2 class="day">' + esc(t('Favoritas', 'Favourites')) + '</h2><ul class="krows">' + saved.map(e => row(e)).join('') + '</ul></section>' : '') +
  forYouHtml() + pathsHtml() +
  '<section class="sec"><h2 class="day">' + esc(t('Consultas de cocina', 'Kitchen reference')) + '</h2><div class="kguides">' + GUIDES.map(([es, english, hint, ids, tab]) => '<section class="kguide"><h3>' + esc(t(es, english)) + '</h3><p>' + esc(hint) + '</p><div class="chips">' + ids.map(entryById).filter(Boolean).map(e => '<a class="chip" href="' + href(e.id, tab) + '">' + esc(e.name) + '</a>').join('') + '</div></section>').join('') + '</div></section>' +
  (last.length ? '<section class="sec"><h2 class="day">' + esc(t('Lo último que has consultado', 'Recently opened')) + '</h2><ul class="krows">' + last.map(e => row(e)).join('') + '</ul></section>' : '') +
  '<section class="sec"><h2 class="day">' + esc(t('Los estantes', 'The shelves')) + '</h2><div class="kshelves">' + shelves.map(([id, n]) => '<a class="kshelf" href="#/biblioteca/estante/' + id + '">' + icon((SHELF[id] || SHELF.conceptos)[0]) + '<strong>' + esc(shelfName(id)) + '</strong><span>' + esc((SHELF[id] || SHELF.conceptos)[1]) + '</span><small>' + esc((n === 1 ? t('1 entrada', '1 entry') : n + t(' entradas', ' entries')) + ((r => r ? t(', ', ', ') + r + t(' leídas', ' read') : '')(all.filter(e => (e.cat || 'conceptos') === id && (docById('lectura:estado')?.read || {})[e.id]).length))) + '</small></a>').join('') + '</div></section>' +
  '<section class="sec kbook-cta"><div><h2 class="day">' + esc(t('Diccionario de cocina', 'Kitchen dictionary')) + '</h2><p>' + esc(GLOSSARY.length + t(' términos del oficio, de abatir a umami.', ' trade terms, from blast-chill to umami.')) + '</p></div><a class="btn ghost" href="#/biblioteca/diccionario">' + icon('library') + esc(t('Abrir el diccionario', 'Open the dictionary')) + '</a></section>' +
  '<section class="sec kbook-cta"><div><h2 class="day">' + esc(t('Tu libro de cocina', 'Your cookbook')) + '</h2><p>' + esc(t('Tus favoritas, tus versiones, una ruta o un estante, en un documento para imprimir o guardar en PDF.', 'Your favourites, your versions, a path or a shelf, in one document to print or save as PDF.')) + '</p></div><button type="button" class="btn ghost" data-act="kbook">' + icon('down') + esc(t('Preparar mi libro', 'Prepare my book')) + '</button></section>' +
  (mineList.length ? '<section class="sec"><h2 class="day">' + esc(t('Con tu versión', 'With your version')) + '</h2><ul class="krows">' + mineList.map(e => row(e)).join('') + '</ul></section>' : '') +
  (trash.length ? '<details class="sec kbin"><summary>' + esc(t('Papelera de la Biblioteca', 'Library bin')) + ' (' + trash.length + ')</summary><ul>' + trash.map(x => '<li><span>' + esc(x.custom.name) + '</span><button type="button" class="btn ghost" data-restore-entry="' + esc(x.id) + '">' + esc(t('Recuperar', 'Restore')) + '</button></li>').join('') + '</ul></details>' : '') +
  '<p class="fine">' + esc(t(all.length + ' entradas, escritas para esta app con palabras propias. Lo que añades tú lleva tu nombre y su historia.', all.length + ' entries, written for this app in its own words. What you add keeps your name and its history.')) + '</p></div>';
}

// ---------- Un estante ----------
function shelfHtml(id) {
 const list = entries().filter(e => (e.cat || 'conceptos') === id), groups = [...new Set(list.map(e => e.group || ''))];
 return '<a class="back" href="#/biblioteca">' + icon('left') + esc(t('Biblioteca', 'Library')) + '</a><header class="page-head"><h1>' + esc(shelfName(id)) + '</h1><p>' + esc((SHELF[id] || SHELF.conceptos)[1]) + '</p></header>' +
  (iaOn() && list.some(e => !liveGuides(e.id).length) ? '<div class="kbatch"><button type="button" class="btn ghost" data-act="guide-batch" data-shelf="' + esc(id) + '">' + icon('image') + '<span>' + esc(t('Crear imágenes guía de este estante (', 'Create guide images for this shelf (') + list.filter(e => !liveGuides(e.id).length).length + t(' sin imagen)', ' without one)')) + '</span></button></div>' : '') +
  (groups.filter(Boolean).length > 1 ? '<nav class="chips kgroup-index" aria-label="' + esc(t('Grupos de este estante', 'Groups in this shelf')) + '">' + groups.map((g, i) => g ? '<button type="button" class="chip" data-kgroup="' + i + '">' + esc(g) + '</button>' : '').join('') + '</nav>' : '') +
  (list.length ? groups.map((g, i) => '<section class="kgroup-sec" id="kgroup-' + i + '" tabindex="-1">' + (g ? '<h2 class="day">' + esc(g) + '<span class="count">' + list.filter(e => (e.group || '') === g).length + '</span></h2>' : '') + '<ul class="krows">' + list.filter(e => (e.group || '') === g).sort((a, b) => a.name.localeCompare(b.name, 'es')).map(e => row(e)).join('') + '</ul></section>').join('') : emptyState('book', t('Este estante está vacío', 'This shelf is empty'), t('Vuelve a la Biblioteca y busca lo que necesites.', 'Go back to the library and search for what you need.')));
}

// ---------- Una entrada, por partes ----------
function inDishes(e) {
 const names = [e.name, ...(e.aka || [])].map(norm);
 const dishes = state.dishes.filter(d => !d.deleted_at && d.components.some(c => c.catalog_id === e.id || c.items.some(i => names.includes(norm(i.n))) || names.includes(norm(c.name))));
 const subs = liveSubs().filter(x => names.some(n => norm(x.name).includes(n)));
 return {dishes, subs};
}
function mineHtml(e) {
 const m = saberMine(e.id), vs = (m?.versions || []).slice().reverse(), last = vs[0];
 const steps = (e.base?.steps || e.method || []).map((step, i) => (i + 1) + '. ' + step).join('\n');
 const start = last ? last.text : (e.base ? (e.base.for ? t('Para ', 'For ') + e.base.for + '\n' : '') + (e.base.items || []).map(x => '- ' + x[0] + ': ' + x[1]).join('\n') + '\n\n' + steps : steps);
 return '<div id="kMine">' +
  (last ? '<div class="kversion"><p class="fine">' + esc(t('Tu última versión, ', 'Your latest version, ') + relDay(last.at).toLowerCase() + (last.by ? t(', de ', ', by ') + last.by : '')) + (last.why ? '. ' + esc(last.why) : '') + '</p><div class="kv-text">' + esc(last.text) + '</div></div>' : '<p class="hint">' + esc(t('Escribe cómo lo haces tú: tus proporciones, tus trucos, para qué platos lo cambias. Cada vez que guardes queda una versión nueva y la anterior se guarda en el historial.', 'Write how you make it: your ratios, your tricks, which dishes you change it for. Each save is a new version and the previous one stays in the history.')) + '</p>') +
  '<label class="mini" for="kText">' + esc(last ? t('Cambiarla', 'Change it') : (e.method?.length ? t('Empieza desde el método base', 'Start from the base method') : t('Empieza desde la receta base', 'Start from the base recipe'))) + '</label><textarea id="kText" rows="8" maxlength="8000" data-voice>' + esc(start) + '</textarea>' +
  '<label class="mini" for="kWhy">' + esc(t('Qué cambias y por qué (opcional)', 'What you change and why (optional)')) + '</label><input id="kWhy" maxlength="300" placeholder="' + esc(t('p. ej. más espesa para las croquetas de jamón', 'e.g. thicker for the ham croquettes')) + '" autocomplete="off">' +
  '<div class="row-actions row-left"><button type="button" class="btn primary" data-act="save-version">' + icon('check') + esc(t('Guardar como versión nueva', 'Save as a new version')) + '</button></div>' +
  (vs.length > 1 ? '<h3 class="kh3">' + esc(t('Cómo ha ido cambiando', 'How it has changed')) + '</h3><ol class="khistory">' + vs.slice(1).map(v => '<li><details><summary><strong>' + esc(shortDate(v.at)) + '</strong>' + (v.why ? ' ' + esc(v.why) : '') + '</summary><div class="kv-text">' + esc(v.text) + '</div></details></li>').join('') + '</ol>' : '') + '</div>';
}
// Solo se multiplican medidas inequívocas. Los rangos, fracciones y «al gusto» quedan como referencia.
const metricAmount = /^(\d+(?:[.,]\d+)?)\s*(kg|g|mg|ml|cl|dl|l)$/i;
function batchFactor(root) {
 const value = $('#kBatch', root)?.value || '1';
 if (value !== 'custom') return Number(value);
 const text = $('#kBatchCustom', root).value.trim();
 const factor = /^(?:[0-9]+(?:[.,][0-9]+)?|[.,][0-9]+)$/.test(text) ? Number(text.replace(',', '.')) : NaN;
 return Number.isFinite(factor) && factor > 0 ? factor : null;
}
function recipeTable(base) {
 const canScale = base.items.some(([, quantity]) => metricAmount.test(quantity));
 return (canScale ? '<div class="kbatch"><label for="kBatch">' + esc(t('Multiplicar la receta base', 'Scale the base recipe')) + '</label><select id="kBatch">' +
  [0.5, 1, 1.5, 2, 3, 4, 5, 10].map(factor => '<option value="' + factor + '"' + (factor === 1 ? ' selected' : '') + '>× ' + factor.toLocaleString(en() ? 'en' : 'es') + '</option>').join('') + '<option value="custom">' + esc(t('Otra cantidad', 'Custom amount')) + '</option></select>' +
  '<div class="kbatch-custom" id="kBatchBox" hidden><label for="kBatchCustom">' + esc(t('Multiplicador', 'Multiplier')) + '</label><input type="text" inputmode="decimal" id="kBatchCustom" maxlength="16" value="1" autocomplete="off" aria-describedby="kBatchError"><span id="kBatchError" class="fine" role="status"></span></div>' +
  '<p class="fine">' + esc(t('Se ajustan los pesos y volúmenes simples. Las demás cantidades, los tiempos y las temperaturas son los de la receta base.', 'Simple weights and volumes are scaled. Other amounts, times and temperatures are from the base recipe.')) + '</p></div>' : '') +
  '<table class="ktable" id="kRecipeIngredients"><caption>' + esc(t('Receta base para ', 'Base recipe for ') + (base.for || '')) + '</caption><tbody>' +
  base.items.map(([ingredient, quantity], i) => '<tr><th scope="row">' + linked(ingredient) + '</th><td class="q" data-quantity="' + esc(quantity || '') + '">' + esc(quantity || '') +
  '</td><td class="kprep-cell" hidden><label class="kprep-check"><input type="checkbox" data-kprep aria-labelledby="kprep-label-' + i + '"><span id="kprep-label-' + i + '">' + esc(t('Listo', 'Ready')) + '<span class="sr"> ' + flat(ingredient) + '</span></span></label></td></tr>').join('') + '</tbody></table><p id="kPrepStatus" class="fine" role="status"></p>';
}
function recipeActions(hasSteps, id = '') {
 return '<div class="krecipe-actions">' + (id ? '<a class="btn primary" href="#/cocinar/biblioteca/' + esc(id) + '">' + esc(t('Cocinar paso a paso', 'Cook step by step')) + '</a>' : '') + '<button type="button" class="btn ghost" data-act="copy-recipe">' + esc(t('Copiar receta', 'Copy recipe')) + '</button>' +
  '<button type="button" class="btn ghost" data-act="cook-mode" aria-pressed="false" aria-controls="kRecipeIngredients' + (hasSteps ? ' kRecipeSteps' : '') + '">' + esc(t('Modo cocina', 'Cooking mode')) + '</button></div>';
}
function recipeSteps(steps) {
 return steps.length ? '<p id="kStepStatus" class="fine" role="status"></p><ol id="kRecipeSteps" class="ksteps">' + steps.map((step, i) =>
   '<li><span class="kstep-text">' + linked(step) + '</span><label class="kstep-check" hidden><input type="checkbox" data-kstep aria-label="' +
    esc(t('Paso ' + (i + 1) + ' completado', 'Step ' + (i + 1) + ' complete')) + '"><span>' + esc(t('Hecho', 'Done')) + '</span></label></li>').join('') + '</ol>' : '';
}
function panels(e) {
 const out = [['que', t('Qué es', 'What it is'), '<h2 class="sr">' + esc(t('Qué es', 'What it is')) + '</h2>' + para(e.what)]];
 if (e.base && (e.base.items || []).length) out.push(['receta', t('Receta', 'Recipe'), '<h2 class="sr">' + esc(t('Receta base', 'Base recipe')) + '</h2>' + recipeActions(e.base.steps?.length, e.id) + recipeTable(e.base) + recipeSteps(e.base.steps || [])]);
 if (e.method?.length) out.push(['metodo', t('Cómo hacerlo', 'Method'), '<h2 class="sr">' + esc(t('Cómo hacerlo', 'Method')) + '</h2><ol class="ksteps">' + e.method.map(step => '<li>' + linked(step) + '</li>').join('') + '</ol>']);
 if ((e.ratios || []).length) out.push(['uso', t('Según el uso', 'By use'), '<h2 class="sr">' + esc(t('Cómo cambia según para qué', 'How it changes by use')) + '</h2>' + thermScale(tempMarks(e, 6), {label: e.name}) + '<table class="ktable kratios"><thead><tr><th>' + esc(t('Para', 'For')) + '</th><th>' + esc(t('Cómo cambia', 'How it changes')) + '</th></tr></thead><tbody>' + e.ratios.map(r => '<tr><td><strong>' + linked(r.use) + '</strong></td><td class="kval">' + linked(String(r.ratio || '').replace(/(\d)\s*-\s*(\d)/g, '$1–$2')) + (r.note ? '<small>' + linked(r.note) + '</small>' : '') + '</td></tr>').join('') + '</tbody></table>']);
 if ((e.variants || []).length) out.push(['variantes', t('Variantes', 'Variants'), '<h2 class="sr">' + esc(t('Variantes y derivadas', 'Variants and derivatives')) + '</h2><ul class="kvariants">' + e.variants.map(v => '<li>' + (v.id && entryById(v.id) ? '<a class="kref" href="' + href(v.id) + '">' + esc(v.name) + '</a>' : '<strong>' + esc(v.name) + '</strong>') + (v.note ? ' ' + linked(v.note) : '') + '</li>').join('') + '</ul>']);
 if ((e.keys || []).length || (e.errors || []).length) out.push(['trucos', t('Trucos y errores', 'Tips and mistakes'), ((e.keys || []).length ? '<h2 class="kh3">' + esc(t('Claves', 'Key points')) + '</h2><ul class="kbullets">' + e.keys.map(x => '<li>' + linked(x) + '</li>').join('') + '</ul>' : '') + ((e.errors || []).length ? '<h2 class="kh3">' + esc(t('Errores y cómo arreglarlos', 'Mistakes and fixes')) + '</h2><dl class="kerrors">' + e.errors.map(x => '<dt>' + linked(x.p) + '</dt><dd>' + linked(x.fix) + '</dd>').join('') + '</dl>' : '')]);
 if (e.history || (e.uses || []).length) out.push(['historia', t('Historia y usos', 'History and uses'), (e.history ? '<h2 class="kh3">' + esc(t('Historia y evolución', 'History and evolution')) + '</h2>' + para(e.history) : '') + ((e.uses || []).length ? '<h2 class="kh3">' + esc(t('Usos', 'Uses')) + '</h2><p>' + e.uses.map(linked).join(', ') + '.</p>' : '')]);
 if (e.keep || e.pro) out.push(['servicio', t('Conservación y servicio', 'Keeping and service'), (e.keep ? '<h2 class="kh3">' + esc(t('Conservación', 'Keeping')) + '</h2>' + para(e.keep) : '') + (e.pro ? '<h2 class="kh3">' + esc(t('En producción y en el pase', 'In production and at the pass')) + '</h2>' + para(e.pro) : '')]);
 const n = saberMine(e.id)?.versions?.length || 0;
 out.push(['tuya', t('Tu versión', 'Your version') + (n ? ' (' + n + ')' : ''), mineHtml(e)]);
 return out;
}
// Imagen guía: una ilustración por ficha, creada con ChatGPT y guardada con la ficha (las anteriores se conservan).
let batch = null;
function guidePrompt(e) {
 const plain = v => String(v || '').replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, (m, x) => entryById(x)?.name || x);
 const items = (e.base?.items || []).slice(0, 8).map(x => plain(x[0])).join(', ');
 const step = (e.method || e.base?.steps || [])[Math.min(1, (e.method || e.base?.steps || []).length - 1)] || '';
 const isTech = !e.base?.items?.length && (e.method || []).length;
 return 'Fotografía realista de cocina profesional para una guía técnica de cocineros: ' + e.name + '. ' + plain(e.summary) + ' ' +
  (isTech ? 'Muestra el momento clave de la técnica: ' + plain(step) + ' ' : 'Muestra la elaboración terminada, bien hecha, en un recipiente de cocina profesional' + (items ? ' (lleva ' + items + ')' : '') + '. ') +
  'Encuadre cenital o a 45 grados, luz natural lateral, fondo de piedra o acero oscuro, textura y punto de cocción muy visibles. Sin texto, sin letras, sin logotipos, sin personas ni caras; como mucho unas manos con guantes si la técnica lo pide.';
}
const liveGuides = id => (saberMine(id)?.guides || []).filter(g => g && g.path && !g.deleted_at);
function guideHtml(e) {
 const list = liveGuides(e.id).slice().reverse().slice(0, 7);
 if (!list.length) return '';
 const cap = g => (g.ai === false ? t('Foto tuya del ', 'Your photo from ') + shortDate(g.at) : t('Ilustración generada con ChatGPT el ', 'Illustration generated with ChatGPT on ') + shortDate(g.at) + t('. No es una foto real: úsala como guía.', '. Not a real photo: use it as a guide.'));
 const fig = (g, big) => '<figure class="kguide-img' + (big ? '' : ' is-thumb') + '"><img data-img="' + esc(g.path) + '" alt="' + esc((g.ai === false ? t('Foto de ', 'Photo of ') : t('Imagen guía de ', 'Guide image of ')) + e.name) + '"><figcaption>' + esc(cap(g)) + ' <button type="button" class="linkbtn" data-act="guide-hide" data-path="' + esc(g.path) + '">' + esc(t('Quitar', 'Remove')) + '</button></figcaption></figure>';
 return fig(list[0], true) + (list.length > 1 ? '<div class="kguide-more">' + list.slice(1).map(g => fig(g, false)).join('') + '</div>' : '');
}
// 7. En las fichas de producto, su temporada (de la tabla de sabores) en una tira de 12 meses.
function productSeason(e) {
 if (e.cat !== 'producto' || !state.kb) return '';
 for (const n of [e.name, ...(e.aka || [])]) {
  for (const part of String(n).split(/\s+y\s+|,\s*/)) {
   const id = matchName(state.kb, part), ing = id && state.kb.byId[id];
   if (ing?.months?.size) return '<div class="kseason"><p class="mini">' + esc(t('Temporada de ', 'Season of ') + (en() ? ing.en : ing.es).toLowerCase() + ': ' + seasonText(ing.months)) + '</p>' + seasonStrip(ing.months) + '</div>';
  }
 }
 return '';
}
function entryHtml(id, tab) {
 const e = entryById(id);
 const back = '<a class="back" href="#/biblioteca">' + icon('left') + esc(hasSearch() ? t('Volver a la búsqueda', 'Back to search') : t('Biblioteca', 'Library')) + '</a>';
 if (!e) return back + emptyState('book', t('Esta entrada no está', 'This entry is not here'), t('Búscala en la Biblioteca.', 'Search for it in the library.'));
 const saved = favorites().includes(id);
 const list = panels(e), on = list.some(p => p[0] === tab) ? tab : list[0][0];
 const {dishes, subs} = inDishes(e), rel = [...new Set([...(e.related || []), ...backlinks(e.id).map(x => x.id)])].map(entryById).filter(x => x && x.id !== e.id);
 return '<div class="kentry-back">' + (hasSearch() ? back : '') + '<a class="back" href="#/biblioteca/estante/' + esc(e.cat || 'conceptos') + '">' + icon('left') + esc(shelfName(e.cat || 'conceptos')) + '</a></div><article class="kentry">' +
  '<header class="page-head"><h1>' + esc(e.name) + '</h1>' + (e.aka?.length ? '<p class="kaka">' + esc(t('También: ', 'Also: ') + e.aka.join(', ')) + '</p>' : '') + '</header>' + (e.summary ? '<div class="kbody"><p class="lead">' + linked(e.summary) + '</p></div>' : '') + productSeason(e) + '<div class="kentry-acts"><button type="button" class="linkbtn" data-act="favorite" aria-pressed="' + saved + '">' + icon('star') + esc(saved ? t('Quitar de favoritas', 'Remove from favourites') : t('Guardar en favoritas', 'Save to favourites')) + '</button>' + (cardsFor(e.id) ? '<a class="linkbtn" href="#/entrenar/ficha/' + esc(e.id) + '">' + icon('brain') + esc(t('Repasar esta ficha', 'Review this entry')) + '</a>' : '') + '<button type="button" class="linkbtn kentry-moreb" data-act="kentry-more" aria-expanded="false">' + icon('more') + '<span>' + esc(t('Más opciones', 'More options')) + '</span></button><span class="kentry-extra">' + (iaOn() ? '<button type="button" class="linkbtn" data-act="guide-img">' + icon('image') + '<span>' + esc(liveGuides(e.id).some(g => g.ai !== false) ? t('Otra imagen guía', 'Another guide image') : t('Crear imagen guía', 'Create guide image')) + '</span></button>' : '') + '<label class="linkbtn" for="kPhoto">' + icon('image') + '<span>' + esc(t('Añadir foto tuya', 'Add your photo')) + '</span></label><input id="kPhoto" class="sr" type="file" accept="image/*">' + '<span class="kentry-tools"><button type="button" class="linkbtn" data-act="share-entry">' + esc(t('Compartir', 'Share')) + '</button><button type="button" class="linkbtn" data-act="compare-entry">' + esc(t('Comparar', 'Compare')) + '</button><button type="button" class="linkbtn" data-act="print-entry">' + icon('down') + esc(t('Imprimir', 'Print')) + '</button>' + '</span></span>' + ((e.base?.items?.length || technique(e.technique)) && state.canEdit && !state.setupPending ? '<button type="button" class="btn primary k-use" data-act="use-recipe">' + icon('plus') + esc(technique(e.technique) ? t('Aplicar técnica a un plato', 'Apply technique to a dish') : t('Usar en un plato', 'Use in a dish')) + '</button>' : '') + '</div>' +
  guideHtml(e) +
  (e.source === 'chatgpt' ? '<p class="fine kgen">' + icon('spark') + esc(t('Ficha escrita con ChatGPT', 'Entry written with ChatGPT') + (e.created_at ? t(' el ', ' on ') + shortDate(e.created_at) : '') + t('. Revísala y, si algo no te cuadra, escribe tu versión.', '. Check it and, if something is off, write your version.')) + '</p>' : '') +
  '<div class="ktabs" role="tablist" aria-label="' + esc(t('Partes de la entrada', 'Parts of the entry')) + '">' + list.map(([pid, label]) => '<button type="button" role="tab" id="kt-' + pid + '" aria-controls="kp-' + pid + '" aria-selected="' + (pid === on) + '" tabindex="' + (pid === on ? 0 : -1) + '" class="ktab' + (pid === on ? ' active' : '') + '" data-ktab="' + pid + '">' + esc(label) + '</button>').join('') + '</div>' +
  list.map(([pid, , body]) => '<section class="kpanel" role="tabpanel" tabindex="0" id="kp-' + pid + '" aria-labelledby="kt-' + pid + '"' + (pid === on ? '' : ' hidden') + '>' + body + '</section>').join('') +
  ((dishes.length || subs.length) ? '<section class="sec ksec-mine"><h2 class="day">' + esc(t('En tu cocina', 'In your kitchen')) + '</h2><div class="chips">' + dishes.map(d => '<a class="chip" href="#/plato/' + esc(d.id) + '">' + esc(d.name) + '<small>' + esc(t('plato', 'dish')) + '</small></a>').join('') + subs.map(x => '<a class="chip" href="#/subreceta/' + esc(x.id) + '">' + esc(x.name) + '<small>' + esc(t('subreceta', 'sub-recipe')) + '</small></a>').join('') + '</div></section>' : '') +
  (rel.length ? '<section class="sec"><h2 class="day">' + esc(t('Para seguir leyendo', 'Keep reading')) + '</h2><div class="chips">' + rel.slice(0, 10).map(x => '<a class="chip" href="' + href(x.id) + '">' + esc(x.name) + '</a>').join('') + '</div></section>' : '') +
  (e.mine ? '<p class="fine center"><button type="button" class="linkbtn" data-act="trash-entry">' + esc(t('Enviar esta entrada a la papelera', 'Move this entry to the bin')) + '</button></p>' : '') + '</article>';
}

// ---------- Diccionario de cocina: términos del oficio, de la A a la Z ----------
// Cada término, también en francés, italiano, inglés y (si lo hay) japonés, con un botón para oírlo pronunciado.
const VOICE = {es: 'es-ES', fr: 'fr-FR', it: 'it-IT', en: 'en-GB', ja: 'ja-JP'}, LANGS = () => [['fr', t('Francés', 'French')], ['it', t('Italiano', 'Italian')], ['en', t('Inglés', 'English')], ['ja', t('Japonés', 'Japanese')]];
const canSay = () => typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined';
const sayBtn = (word, lang, label) => (canSay() && word ? ' <button type="button" class="kdict-say" data-say="' + esc(word) + '" data-lang="' + esc(VOICE[lang] || 'es-ES') + '" aria-label="' + esc(label) + '">' + icon('sound') + '</button>' : '');
function langsHtml(w) {
 const x = IDIOMAS[w]; if (!x) return '';
 const list = LANGS().filter(([k]) => x[k]);
 return list.length ? '<span class="kdict-langs">' + list.map(([k, l]) => '<span><small>' + esc(l) + '</small> ' + esc(x[k]) + sayBtn(x[k], k, t('Escuchar en ', 'Listen in ') + l.toLowerCase() + ': ' + x[k]) + '</span>').join('') + '</span>' : '';
}
function dictHtml(focus) {
 const list = GLOSSARY.slice().sort((a, b) => a[0].localeCompare(b[0], 'es'));
 return '<a class="back" href="#/biblioteca">' + icon('left') + esc(t('Biblioteca', 'Library')) + '</a><header class="page-head"><h1>' + esc(t('Diccionario de cocina', 'Kitchen dictionary')) + '</h1><p>' + esc(t('Las palabras del oficio en una o dos frases. Cuando hay ficha, enlaza para saber más.', 'The words of the trade in a sentence or two. Where there is an entry, it links to learn more.')) + '</p></header>' +
  '<div class="searchbox"><label class="sr" for="dictQ">' + esc(t('Buscar un término', 'Find a term')) + '</label>' + icon('search') + '<input id="dictQ" type="search" autocomplete="off" placeholder="' + esc(t('Napar, desglasar, brunoise…', 'Napar, deglaze, brunoise…')) + '"></div>' +
  '<p class="fine" id="dictStatus" role="status"></p><dl class="kdict">' + list.map(([w, d, id]) => '<div class="kdict-row' + (norm(w) === norm(focus) ? ' is-focus' : '') + '" id="dict-' + esc(slug(w)) + '" data-w="' + esc(norm(w + ' ' + d + ' ' + Object.values(IDIOMAS[w] || {}).join(' '))) + '"><dt>' + esc(w) + sayBtn(w, IDIOMAS[w]?.origen && IDIOMAS[w].origen !== 'es' && norm(IDIOMAS[w][IDIOMAS[w].origen] || '') === norm(w) ? IDIOMAS[w].origen : 'es', t('Escuchar ', 'Listen to ') + w) + '</dt><dd>' + esc(d) + langsHtml(w) + (id && entryById(id) ? ' <a class="kref" href="' + href(id) + '">' + esc(t('Ficha: ', 'Entry: ') + entryById(id).name) + '</a>' : '') + '</dd></div>').join('') + '</dl>';
}
export const render = params => {
 if (params[0] === 'buscar') { presetSaber(params[1] ? decodeURIComponent(params[1]) : ''); params.length = 0; }
 if (params[0] === 'diccionario') return dictHtml(params[1] ? decodeURIComponent(params[1]) : '');
 if (params[0] === 'estante') return shelfHtml(params[1]);
 if (params[0]) { if (tabFor !== params[0]) { tabFor = params[0]; activeTab = null; } return entryHtml(params[0], params[1] || activeTab); }
 return homeHtml();
};

// ---------- Crear una entrada que falta (con ChatGPT) ----------
function createPrompt(topic) {
 const ids = entries().map(e => e.id).join(', ');
 return 'Escribe la ficha de cocina profesional de «' + topic + '» para la Biblioteca de un jefe de cocina de un restaurante mediterráneo de brasa en Ibiza. Español de España, tono de cocinero a cocinero: claro, práctico, sin adornos. Texto ORIGINAL con tus palabras (no copies ni parafrasees libros ni webs). Medidas métricas (g, ml, l, °C, minutos) y proporciones reales de cocina profesional. Escribe siempre las temperaturas como «NN °C» o «NN–NN °C». No inventes historia, nombres ni fechas dudosas: si no es seguro, generaliza. Entre 400 y 700 palabras en total. ' +
  'Si «' + topic + '» es una elaboración con ingredientes, rellena "base" (receta base con cantidades y pasos); si es una técnica o un producto, deja "base" en null y rellena "method" con los pasos. ' +
  'Responde SOLO con un objeto JSON válido con estas claves: {"name": nombre correcto con mayúscula inicial,"aka":[otros nombres con los que se busca],"cat": uno de "salsas"|"fondos"|"bases"|"conceptos"|"tecnicas"|"dulce"|"producto"|"creatividad"|"cortes","group": subgrupo corto,"summary": una frase,"what": 2-4 frases,"base":{"for":"para cuánto","items":[["ingrediente","cantidad"]],"steps":["paso con tiempos y temperaturas"]} o null,"method":["paso"] o [],"ratios":[{"use":"para qué","ratio":"cómo cambia (con °C si aplica)","note":"nota"}],"variants":[{"id": null o un id de la lista,"name","note"}],"keys":[4-6 claves],"errors":[{"p":"problema","fix":"cómo se arregla"}],"history": 2-3 frases,"uses":[...],"keep":"conservación y regeneración","pro":"en producción y en el pase","related":[ids de la lista]}. ' +
  'En los textos puedes enlazar otras fichas como [[id]] o [[id|texto]], SOLO con estos ids: ' + ids + '.';
}

function entryFromReply(text, topic) {
 const v = parseReply(text);
 if (!v || typeof v !== 'object' || Array.isArray(v) || !String(v.name || topic).trim()) return null;
 const name = clip(String(v.name || topic), 80), taken = new Set(entries().map(e => e.id).concat(builtIds()));
 let id = slug(name) || 'entrada', n = 2;
 while (taken.has(id)) id = slug(name) + '-' + n++;
 const s = x => (typeof x === 'string' ? x.slice(0, 3000) : '');
 const arr = x => (Array.isArray(x) ? x : []);
 return {id, name, aka: arr(v.aka).map(String).slice(0, 8), cat: ['salsas', 'fondos', 'bases', 'conceptos', 'cortes', 'tecnicas', 'dulce', 'producto', 'creatividad'].includes(v.cat) ? v.cat : 'conceptos', group: s(v.group).slice(0, 60), summary: s(v.summary), what: s(v.what),
  base: v.base && typeof v.base === 'object' && Array.isArray(v.base.items) && v.base.items.length ? {for: s(v.base.for), items: arr(v.base.items).filter(Array.isArray).map(x => [String(x[0] || ''), String(x[1] || '')]).slice(0, 30), steps: arr(v.base.steps).map(String).slice(0, 20)} : null,
  method: arr(v.method).map(String).filter(Boolean).slice(0, 20),
  ratios: arr(v.ratios).filter(x => x && x.use).map(x => ({use: String(x.use), ratio: String(x.ratio || ''), note: String(x.note || '')})).slice(0, 12),
  variants: arr(v.variants).filter(x => x && x.name).map(x => ({id: x.id && entryById(String(x.id)) ? String(x.id) : null, name: String(x.name), note: String(x.note || '')})).slice(0, 12),
  keys: arr(v.keys).map(String).slice(0, 8), errors: arr(v.errors).filter(x => x && x.p).map(x => ({p: String(x.p), fix: String(x.fix || '')})).slice(0, 8),
  history: s(v.history), uses: arr(v.uses).map(String).slice(0, 12), keep: s(v.keep), pro: s(v.pro), related: arr(v.related).map(String).filter(x => entryById(x)).slice(0, 12), source: 'chatgpt', created_at: new Date().toISOString()};
}

export function mount(root, params) {
 const repaint = () => { if (root.isConnected) root.innerHTML = render(params); };
 if (params[0] === 'diccionario') {
  root.addEventListener('input', e => { if (e.target.id !== 'dictQ') return; const dq = e.target, q = norm(dq.value).trim(); let n = 0; $$('.kdict-row', root).forEach(row => { row.hidden = !!q && !row.dataset.w.includes(q); if (!row.hidden) n++; }); $('#dictStatus', root).textContent = q ? (n === 1 ? t('1 término', '1 term') : n + t(' términos', ' terms')) : ''; });
  root.addEventListener('click', e => { const b = e.target.closest('[data-say]'); if (!b) return; try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(b.dataset.say); u.lang = b.dataset.lang || 'es-ES'; u.rate = .9; speechSynthesis.speak(u); } catch {} });
  if (params[1]) setTimeout(() => $('.kdict-row.is-focus', root)?.scrollIntoView({block: 'center'}), 50);
  return null;
 }
 if (params[0] && params[0] !== 'estante' && entryById(params[0])) markSeen(params[0]);
 const showTab = id => {
  activeTab = id; params[1] = id;
  $$('[data-ktab]', root).forEach(b => { const on = b.dataset.ktab === id; b.classList.toggle('active', on); b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; });
  $$('.kpanel', root).forEach(p => { p.hidden = p.id !== 'kp-' + id; });
  history.replaceState(null, '', '#/biblioteca/' + params[0] + '/' + id);
 };
 const refreshResults = () => {
  const result = results();
  $('#saberRes', root).innerHTML = result.html;
  $('#saberStatus', root).textContent = result.status;
  $$('.khome, .kstart', root).forEach(x => { x.hidden = hasSearch(); });
 };
 const stepStatus = () => {
  const steps = $$('[data-kstep]', root), done = steps.filter(box => box.checked).length;
  const status = $('#kStepStatus', root);
  if (status) status.textContent = t(done + ' de ' + steps.length + ' pasos hechos', done + ' of ' + steps.length + ' steps done');
 };
 const prepStatus = () => {
  const items = $$('[data-kprep]', root), done = items.filter(box => box.checked).length;
  $('#kPrepStatus', root).textContent = t(done + ' de ' + items.length + ' ingredientes preparados', done + ' of ' + items.length + ' ingredients ready');
 };
 const changeBatch = (showError = true) => {
  const custom = $('#kBatchCustom', root), useCustom = $('#kBatch', root).value === 'custom';
  $('#kBatchBox', root).hidden = !useCustom;
  const factor = batchFactor(root);
  custom.setAttribute('aria-invalid', factor === null);
  $('#kBatchError', root).textContent = factor === null && showError ? t('Escribe un número mayor que cero, como 1,25.', 'Enter a number greater than zero, such as 1.25.') : '';
  if (factor === null) return;
  let reset = false;
  $$('[data-quantity]', root).forEach(cell => {
   const original = cell.dataset.quantity, amount = original.match(metricAmount);
   const value = amount && factor !== 1 ? (Number(amount[1].replace(',', '.')) * factor).toLocaleString(en() ? 'en' : 'es', {maximumSignificantDigits: 8}) + ' ' + amount[2] : original;
   if (cell.textContent === value) return;
   cell.textContent = value;
   const row = cell.closest('tr'), check = $('[data-kprep]', row);
   if (check.checked) { check.checked = false; row.classList.remove('kprep-done'); reset = true; }
  });
  if (reset && $('[data-act=cook-mode]', root).getAttribute('aria-pressed') === 'true') prepStatus();
 };
 root.addEventListener('change', async e => {
  if (e.target.id === 'kPhoto' && e.target.files?.[0] && entryById(params[0])) {
   const lbl = $('label[for=kPhoto] span', root); if (lbl) lbl.textContent = t('Guardando la foto…', 'Saving the photo…');
   try { const blob = await shrinkImage(e.target.files[0]); await addSaberGuide(params[0], await uploadImage('saber', blob), {ai: false}); repaint(); toast(t('Foto guardada en la ficha.', 'Photo saved in the entry.')); }
   catch (err) { toast(t('No se pudo guardar la foto.', 'The photo could not be saved.'), 'error'); if (lbl) lbl.textContent = t('Añadir foto tuya', 'Add your photo'); }
   return;
  }
  if (e.target.hasAttribute('data-kprep')) {
   e.target.closest('tr').classList.toggle('kprep-done', e.target.checked);
   prepStatus();
   return;
  }
  if (e.target.hasAttribute('data-kstep')) {
   e.target.closest('li').classList.toggle('kstep-done', e.target.checked);
   stepStatus();
   return;
  }
  if (e.target.id === 'saberCategory' || e.target.id === 'saberFixes') {
   category = $('#saberCategory', root).value;
   fixes = $('#saberFixes', root).checked;
   refreshResults();
   return;
  }
  if (e.target.id === 'kBatch' || e.target.id === 'kBatchCustom') changeBatch();
 });
 const hydrate = () => $$('img[data-img]', root).forEach(async img => { const u = await imageUrl(img.dataset.img); if (u && img.isConnected) { img.src = u; img.removeAttribute('data-img'); } });
 hydrate(); new MutationObserver(hydrate).observe(root, {childList: true, subtree: true});
 root.addEventListener('focusin', e => { if (e.target.id === 'saberQ') attachSuggest(e.target, {onPick: en2 => { query = ''; go('biblioteca/' + en2.id); }}); });
 root.addEventListener('input', e => {
  if (e.target.id === 'kBatchCustom') { changeBatch(false); return; }
  if (e.target.id !== 'saberQ') return;
  query = e.target.value; showAll = false;
  refreshResults();
 });
 root.addEventListener('keydown', e => {
  if (e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
  const result = e.target.closest('#saberRes .krow');
  if (e.target.id === 'saberQ' || result) {
   const hits = $$('#saberRes .krow', root);
   if (hits.length && e.target.id === 'saberQ' && e.key === 'Enter') { e.preventDefault(); hits[0].click(); return; }
   if (hits.length && (e.key === 'ArrowDown' || (result && e.key === 'ArrowUp'))) {
    e.preventDefault();
    const i = hits.indexOf(result) + (e.key === 'ArrowDown' ? 1 : -1);
    (i < 0 ? $('#saberQ', root) : hits[Math.min(i, hits.length - 1)]).focus();
   }
  }
  const tab = e.target.closest('[data-ktab]');
  if (tab && ['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) {
   e.preventDefault();
   const all = $$('[data-ktab]', root), i = all.indexOf(tab);
   const next = e.key === 'Home' ? all[0] : e.key === 'End' ? all.at(-1) : all[(i + (e.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length];
   showTab(next.dataset.ktab);
   next.focus();
  }
 });
 root.addEventListener('click', async e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.kgroup !== undefined) {
   const group = $('#kgroup-' + b.dataset.kgroup, root);
   group?.scrollIntoView({block: 'start'});
   group?.focus({preventScroll: true});
   return;
  }
  if (b.dataset.restoreEntry) {
   await trashSaberEntry(b.dataset.restoreEntry, true);
   repaint();
   toast(t('Entrada recuperada.', 'Entry restored.'));
   return;
  }
  if (b.dataset.ktab) { showTab(b.dataset.ktab); return; }
  const act = b.dataset.act, id = params[0];
  if (act === 'kentry-more') { const on = b.closest('.kentry-acts').classList.toggle('is-open'); b.setAttribute('aria-expanded', on); b.lastChild.textContent = on ? t('Menos opciones', 'Fewer options') : t('Más opciones', 'More options'); return; }
  if (act === 'guide-hide' && b.dataset.path && entryById(id)) { await hideSaberGuide(id, b.dataset.path); repaint(); toast(t('Imagen quitada de la ficha. Sigue en la copia de seguridad.', 'Image removed from the entry. It stays in the backup.')); return; }
  if (act === 'guide-batch') {
   if (batch) { batch.stop = true; b.querySelector('span').textContent = t('Parando al terminar la que está en curso…', 'Stopping after the current one…'); return; }
   const todo = entries().filter(e => (e.cat || 'conceptos') === b.dataset.shelf && !liveGuides(e.id).length);
   if (!todo.length || !await ask({title: t('¿Crear ', 'Create ') + todo.length + t(' imágenes guía?', ' guide images?'), text: t('Se crean una a una con tu clave de OpenAI (entre medio minuto y un minuto cada una) y OpenAI las cobra en tu cuenta. Puedes pararlo cuando quieras tocando el mismo botón. No son fotos reales: son ilustraciones para guiarte.', 'They are created one by one with your OpenAI key (half a minute to a minute each) and OpenAI charges them to your account. You can stop at any time with the same button. They are not real photos: they are illustrations to guide you.'), yes: t('Crear las imágenes', 'Create the images')})) return;
   batch = {stop: false}; let done = 0;
   const label = () => { const el = $('[data-act=guide-batch] span', root); if (el) el.textContent = t('Creando ', 'Creating ') + (done + 1) + t(' de ', ' of ') + todo.length + t('… (toca para parar)', '… (tap to stop)'); };
   label();
   try {
    for (const e2 of todo) {
     if (batch.stop) break;
     const blob = await shrinkImage(await makeImage(guidePrompt(e2)));
     await addSaberGuide(e2.id, await uploadImage('saber', blob)); done++; label();
    }
    toast(done + t(' imágenes guía creadas.', ' guide images created.'));
   } catch (err) { toast((done ? done + t(' creadas. ', ' created. ') : '') + (err?.detail === 'verify' ? t('OpenAI pide verificar tu organización para crear imágenes.', 'OpenAI asks you to verify your organisation.') : iaMessage(err)), 'error', 9000); }
   finally { batch = null; repaint(); }
   return;
  }
  if (act === 'guide-img' && entryById(id)) {
   const e2 = entryById(id), label = b.querySelector('span');
   b.disabled = true; b.classList.add('is-busy'); if (label) label.textContent = t('Creando la imagen… (hasta un minuto)', 'Creating the image… (up to a minute)');
   try {
    const blob = await shrinkImage(await makeImage(guidePrompt(e2)));
    const path = await uploadImage('saber', blob);
    await addSaberGuide(id, path); repaint(); toast(t('Imagen guía guardada en la ficha.', 'Guide image saved in the entry.'));
   } catch (err) { toast(err?.detail === 'verify' ? t('OpenAI pide verificar tu organización para crear imágenes: entra en platform.openai.com → Settings → Organization → Verify.', 'OpenAI asks you to verify your organisation to create images.') : iaMessage(err), 'error', 9000); if (b.isConnected) { b.disabled = false; b.classList.remove('is-busy'); if (label) label.textContent = t('Crear imagen guía', 'Create guide image'); } }
   return;
  }
  if (act === 'more-results') { showAll = true; refreshResults(); $('#saberRes .krow:nth-of-type(' + (MAX_ROWS + 1) + ') ', root)?.focus?.(); return; }
  if (act === 'kbook') { bookSheet(favorites()); return; }
  if (act === 'random-entry') { const e2 = randomEntry(); if (e2) location.hash = href(e2.id); return; }
  if (act === 'seen-new') { try { localStorage.setItem(KNOWN, JSON.stringify(entries().map(e => e.id))); } catch {} b.closest('.knew')?.remove(); return; }
  if (act === 'compare-entry' && entryById(id)) { compareSheet(id); return; }
  if (act === 'share-entry' && entryById(id)) { const e2 = entryById(id), pl = v => String(v || '').replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, (m, x) => entryById(x)?.name || x); shareText(e2.name, [pl(e2.summary), (e2.keys || []).map(k => '- ' + pl(k)).join('\n'), t('Desde mi cuaderno I+D.', 'From my R&D notebook.')].filter(Boolean).join('\n\n')); return; }
  if (act === 'print-entry' && entryById(id)) { printBook(entryById(id).name, [entryById(id)]); return; }
  if (act === 'cook-mode') {
   const on = b.getAttribute('aria-pressed') === 'false';
   b.setAttribute('aria-pressed', on);
   $$('.kstep-check, .kprep-cell', root).forEach(control => { control.hidden = !on; });
   if (on) { prepStatus(); stepStatus(); }
   else {
    $('#kPrepStatus', root).textContent = '';
    const status = $('#kStepStatus', root);
    if (status) status.textContent = '';
   }
   return;
  }
  if (act === 'copy-recipe') {
   const recipe = entryById(id);
   const factor = batchFactor(root);
   if (factor === null) { changeBatch(); $('#kBatchCustom', root).focus(); return; }
   const base = $('#kp-receta caption', root).textContent;
   const batch = factor === 1 ? base : t('Tanda ×', 'Batch ×') + factor.toLocaleString(en() ? 'en' : 'es', {maximumSignificantDigits: 16}) + ' (' + base + ')';
   const ingredients = $$('#kRecipeIngredients tbody tr', root).map(row => [$('th', row), $('[data-quantity]', row)].map(cell => cell.textContent.trim()).filter(Boolean).join(' — '));
   const steps = $$('#kRecipeSteps .kstep-text', root).map((step, i) => (i + 1) + '. ' + step.innerText.trim());
   const done = await copy([recipe.name, batch, ingredients.join('\n'), steps.join('\n')].filter(Boolean).join('\n\n'), {forChat: false});
   if (b.isConnected) b.focus({preventScroll: true});
   toast(done ? t('Receta copiada.', 'Recipe copied.') : t('No se pudo copiar.', 'Could not copy.'), done ? 'info' : 'error');
   return;
  }
  if (act === 'use-recipe' && id) {
   const dishes = liveDishes();
   const selection = sheet({title: t('¿En qué plato?', 'Which dish?'), body:
    '<label class="sr" for="kDish">' + esc(t('Elige el plato', 'Choose the dish')) + '</label><select id="kDish"><option value="nuevo">' + esc(t('En un plato nuevo', 'In a new dish')) + '</option>' +
    dishes.map(dish => '<option value="' + esc(dish.id) + '">' + esc(dish.name) + '</option>').join('') + '</select><div class="row-actions"><button type="button" class="btn primary" data-use-go>' + esc(t('Abrir mesa de trabajo', 'Open workbench')) + '</button></div>'});
   $('[data-use-go]', selection.el).onclick = () => {
    const dish = $('#kDish', selection.el).value;
    selection.close();
    go('plato/' + dish + '/biblioteca/' + id);
   };
   return;
  }
  if (act === 'favorite' && id) {
   const saved = favorites(), on = !saved.includes(id);
   try {
    const ids = on ? [id, ...saved] : saved.filter(x => x !== id);
    saveDoc('favoritas', FAV_DOC, {ids});
    try { localStorage.setItem(FAVORITES, JSON.stringify(ids)); } catch {}
    b.setAttribute('aria-pressed', on);
    b.innerHTML = icon('star') + esc(on ? t('Quitar de favoritas', 'Remove from favourites') : t('Guardar en favoritas', 'Save to favourites'));
   } catch { toast(t('No se pudo guardar la selección.', 'Could not save this selection.'), 'error'); }
   return;
  }
  if (act === 'save-version' && id) {
   const text = ($('#kText', root)?.value || '').trim();
   if (!text) { toast(t('Escribe tu versión primero.', 'Write your version first.'), 'error'); return; }
   const last = saberMine(id)?.versions?.slice(-1)[0];
   if (last && last.text === text) { toast(t('No has cambiado nada.', 'Nothing has changed.')); return; }
   await addSaberVersion(id, text, clip($('#kWhy', root)?.value || '', 300));
   activeTab = params[1] = 'tuya'; repaint(); toast(t('Versión guardada. La anterior queda en el historial.', 'Version saved. The previous one stays in the history.'));
  }
  if (act === 'trash-entry' && id) { await trashSaberEntry(id); toast(t('En la papelera.', 'Moved to the bin.')); go('biblioteca'); }
  if (act === 'create-copy') { const done = await copy(createPrompt(query.trim())); toast(done ? t('Petición copiada.', 'Request copied.') : t('No se pudo copiar.', 'It could not be copied.'), done ? 'info' : 'error'); }
  if (act === 'create-save') {
   const entry = entryFromReply($('#kReply', root)?.value || '', query.trim());
   if (!entry) { toast(t('No encuentro la entrada en esa respuesta. Pega la respuesta entera.', 'I cannot find the entry in that answer. Paste the whole answer.'), 'error'); return; }
   await saveSaberEntry(entry); query = ''; go('biblioteca/' + entry.id); toast(t('Entrada guardada en tu Biblioteca.', 'Entry saved in your library.'));
  }
  if (act === 'create-ia') {
   const topic = query.trim(), have = exactEntry(topic);
   if (have) { query = ''; go('biblioteca/' + have.id); return; }
   const st = $('#kcreateStatus', root); if (st) st.textContent = t('Escribiendo la ficha con el modelo más listo de ChatGPT. Puede tardar un minuto o dos; no cierres esta pantalla.', 'Writing the entry with the smartest ChatGPT model. It can take a minute or two; keep this screen open.');
   b.disabled = true; b.classList.add('is-busy'); b.lastChild.textContent = t('ChatGPT está escribiendo la ficha…', 'ChatGPT is writing the entry…');
   try {
    const entry = entryFromReply(await askIa({text: createPrompt(topic), json: true, smart: true, effort: 'medium'}), topic);
    if (!entry) throw Object.assign(Error('empty'), {kind: 'empty'});
    await saveSaberEntry(entry); query = ''; go('biblioteca/' + entry.id); toast(t('Entrada escrita por ChatGPT. Revísala y añade tu versión.', 'Entry written by ChatGPT. Check it and add your version.'));
   } catch (err) { toast(iaMessage(err), 'error', 7000); if (b.isConnected) { b.disabled = false; b.classList.remove('is-busy'); b.lastChild.textContent = t('Escribir la ficha de «', 'Write the entry for “') + topic + t('»', '”'); } if (st) st.textContent = ''; }
  }
 });
 if (!params[0]) (window.requestIdleCallback || (f => setTimeout(f, 300)))(() => { try { search('preparar', 1); } catch {} });
 if (!params[0] && matchMedia('(min-width: 960px)').matches) setTimeout(() => $('#saberQ', root)?.focus(), 50);
 return null;
}
// Se repinta al llegar datos, salvo si estás escribiendo en un campo de esta pantalla (para no quitarte el foco).
export function onData(what, el, params) { const a = document.activeElement, typing = el?.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a?.tagName || ''); if (['saber', 'remote', 'load'].includes(what) && el && !typing) el.innerHTML = render(params); }
