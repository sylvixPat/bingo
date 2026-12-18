/**
 * Bingo Bazar Turó 2026 · servidor (Google Apps Script)
 *
 * Va pegado en el Google Sheet de respuestas: Extensiones → Apps Script.
 * Hace tres cosas:
 *  1. Cuando en "Respuestas de formulario 1" pones "Sí" en Pago Aprobado, asigna tarjetones libres
 *     y escribe los números en "Tarjetones asignados" y los links en "Links".
 *  2. Sirve a la página web (GitHub Pages) los datos de cada tarjetón y el juego en vivo.
 *  3. Recibe las acciones del panel del comité (con clave): cantar balotas, rondas, mesa, verificar.
 *  4. Registra en la pestaña "Ganadores" cada premio entregado (la pestaña se crea sola con el primero).
 *
 * Primera vez: ejecuta la función configurar() desde el editor (botón ▶) y acepta los permisos.
 * Instrucciones completas: docs/PUBLICAR.md
 */

const HOJA_RESP = 'Respuestas de formulario 1';
const HOJA_TARJ = 'Tarjetones';
const COLS_TARJ = ['N.º', 'Clave', 'B', 'I', 'N', 'G', 'O', 'Tipo', 'Nombre', 'Apto', 'Celular', 'Emprendimiento', 'Cortesía', 'Grupo', 'Origen', 'Asignado'];
const HOJA_GAN = 'Ganadores';
const COLS_GAN = ['Fecha', 'Ronda', 'Modalidad', 'Premio', 'Tarjetón', 'Nombre', 'Apto', 'Emprendimiento', 'Balotas cantadas', 'Estado', 'Id', 'Juego', 'Partida', 'Ronda id', 'Prueba'];
const PROP = PropertiesService.getScriptProperties();

// ======================================================================= configuración

function configurar() {
  const ss = SpreadsheetApp.getActive();
  // hoja de tarjetones
  let h = ss.getSheetByName(HOJA_TARJ);
  if (!h) h = ss.insertSheet(HOJA_TARJ);
  if (h.getLastRow() === 0) { h.appendRow(COLS_TARJ); h.setFrozenRows(1); h.getRange('A:A').setNumberFormat('@'); }
  // columnas de apoyo en las respuestas
  const r = ss.getSheetByName(HOJA_RESP);
  if (!r) throw new Error('No encuentro la hoja "' + HOJA_RESP + '". Revisa el nombre de la pestaña.');
  const enc = r.getRange(1, 1, 1, r.getLastColumn()).getValues()[0];
  ['Tarjetones asignados', 'Links', 'Entregado'].forEach(function (t) {
    if (enc.indexOf(t) < 0) { r.getRange(1, r.getLastColumn() + 1).setValue(t); enc.push(t); }
  });
  // clave del comité y URL pública
  if (!PROP.getProperty('PIN')) PROP.setProperty('PIN', String(Math.floor(100000 + Math.random() * 900000)));
  if (!PROP.getProperty('BASE_URL')) PROP.setProperty('BASE_URL', 'https://sylvixpat.github.io/bingo/');
  // disparador al editar (reemplaza los anteriores)
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'alEditar') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('alEditar').forSpreadsheet(ss).onEdit().create();
  Logger.log('Listo. Clave del comité: ' + PROP.getProperty('PIN') + ' · URL: ' + PROP.getProperty('BASE_URL'));
}

/** Para cambiar la clave: escribe la nueva aquí, ejecuta y vuelve a dejar las comillas vacías. */
function cambiarClave() {
  const nueva = '';
  if (!/^\d{6,}$/.test(nueva)) throw new Error('Escribe una clave de al menos 6 dígitos en la línea "const nueva".');
  PROP.setProperty('PIN', nueva);
  Logger.log('Clave cambiada.');
}

function verClave() { Logger.log('Clave del comité: ' + PROP.getProperty('PIN')); }

/** Vuelve a revisar todas las filas aprobadas sin tarjetones (por si alguna se aprobó antes de configurar). */
function asignarPendientes() {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const r = SpreadsheetApp.getActive().getSheetByName(HOJA_RESP);
    for (let f = 2; f <= r.getLastRow(); f++) asignarFila_(r, f);
  } finally { lock.releaseLock(); }
}

// ======================================================================= formulario → tarjetones

function alEditar(e) {
  const h = e.range.getSheet();
  if (h.getName() !== HOJA_RESP) return;
  const c = columnas_(h);
  if (c.aprobado < 0) return;
  const col = c.aprobado + 1;
  if (e.range.getColumn() > col || e.range.getLastColumn() < col) return;
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    for (let f = Math.max(2, e.range.getRow()); f <= e.range.getLastRow(); f++) asignarFila_(h, f);
  } finally { lock.releaseLock(); }
}

function esSi_(v) { return v === true || /^(s[ií]|si|x|ok|aprobado|true)$/i.test(String(v).trim()); }

function columnas_(h) {
  const enc = h.getRange(1, 1, 1, h.getLastColumn()).getValues()[0].map(function (t) { return norm_(t); });
  const busca = function (re) { for (let i = 0; i < enc.length; i++) if (re.test(enc[i])) return i; return -1; };
  return {
    nombre: busca(/nombre/), apto: busca(/apartamento|apto/), celular: busca(/celular|whatsapp/),
    cantidad: busca(/cuant/), aprobado: busca(/pago aprobado/), asignados: busca(/tarjetones asignados/),
    links: busca(/^links?$/), medio: busca(/medio de pago/),
  };
}

function asignarFila_(h, f) {
  const c = columnas_(h);
  const fila = h.getRange(f, 1, 1, h.getLastColumn()).getValues()[0];
  if (!esSi_(fila[c.aprobado])) return;
  if (c.asignados < 0 || String(fila[c.asignados]).trim()) return; // ya tiene tarjetones
  const cantidad = parseInt(String(fila[c.cantidad]).replace(/\D/g, ''), 10) || 1;
  const res = asignar_({
    tipo: 'residente', nombre: String(fila[c.nombre] || '').trim(), apto: String(fila[c.apto] || ''),
    celular: String(fila[c.celular] || '').replace(/\D/g, ''), cantidad: Math.min(cantidad, 10),
    origen: 'Formulario fila ' + f,
  });
  if (res.error) { h.getRange(f, c.asignados + 1).setValue('ERROR: ' + res.error); return; }
  h.getRange(f, c.asignados + 1).setValue(res.tarjetones.map(function (t) { return t.id; }).join(', '));
  if (c.links >= 0) h.getRange(f, c.links + 1).setValue(res.tarjetones.map(function (t) { return link_(t); }).join('\n'));
}

// ======================================================================= web app

function doGet(e) {
  const p = e.parameter || {};
  try {
    if (p.accion === 'estado') return json_(estado_());
    if (p.accion === 'rondas') return json_(rondas_());
    if (p.accion === 'tarjeton') return json_(tarjetonPublico_(p.t, p.k));
    return json_({ ok: true, servicio: 'Bingo Bazar Turó' });
  } catch (err) { return json_({ error: String(err.message || err) }); }
}

function doPost(e) {
  let b;
  try { b = JSON.parse(e.postData.contents); } catch (x) { return json_({ error: 'Solicitud inválida.' }); }
  if (!claveOk_(b.pin)) return json_({ error: 'Clave incorrecta.', clave: false });
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return json_({ error: 'Servidor ocupado, intenta de nuevo.' });
  try {
    switch (b.accion) {
      case 'entrar': return json_({ ok: true });
      case 'sacar': return json_(sacar_());
      case 'registrar': return json_(registrar_(Number(b.n)));
      case 'deshacer': { const s = estado_(); s.balotas.pop(); return json_(setEstado_(s)); }
      case 'ronda': return json_(setEstado_({ ronda: b.ronda || null, balotas: [], partida: String(Date.now()), ganadores: (estado_().ganadores || []).filter(function (g) { return !g.prueba; }) }));
      case 'reiniciar': return json_(setEstado_({ ronda: null, balotas: [], juego: String(Date.now()), partida: '', ganadores: [] }));
      case 'ganador': return json_(registrarGanador_(b));
      case 'cambiarGanador': return json_(cambiarGanador_(b));
      case 'ganadores': return json_(ganadoresDelJuego_());
      case 'guardarRondas': PROP.setProperty('RONDAS', JSON.stringify(b.lista || [])); return json_(b.lista || []);
      case 'verificar': return json_(verificarDatos_(b.t));
      case 'asignar': { const r = b.reg || {}; r.origen = 'Mesa'; return json_(asignar_(r)); }
      case 'listado': return json_(listado_());
      case 'cargarTarjetones': return json_(cargarTarjetones_(b.tarjetones));
      default: return json_({ error: 'Acción desconocida.' });
    }
  } catch (err) { return json_({ error: String(err.message || err) }); }
  finally { lock.releaseLock(); }
}

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

// Bloquea 10 minutos después de 15 claves erradas seguidas.
function claveOk_(pin) {
  const cache = CacheService.getScriptCache();
  const fallos = Number(cache.get('fallos') || 0);
  if (fallos >= 15) return false;
  if (String(pin || '') === PROP.getProperty('PIN')) return true;
  cache.put('fallos', String(fallos + 1), 600);
  return false;
}

// ======================================================================= estado del juego

function estado_() {
  const cache = CacheService.getScriptCache();
  const c = cache.get('estado');
  if (c) return JSON.parse(c);
  const s = JSON.parse(PROP.getProperty('ESTADO') || '{"ronda":null,"balotas":[],"version":0}');
  s.ganadores = vigentes_(s);
  cache.put('estado', JSON.stringify(s), 21600);
  return s;
}

function setEstado_(s) {
  const viejo = estado_();
  s.version = (viejo.version || 0) + 1;
  s.actualizado = Date.now();
  if (s.juego === undefined) s.juego = viejo.juego || '';
  if (s.partida === undefined) s.partida = viejo.partida || '';
  if (!s.ganadores) s.ganadores = viejo.ganadores || [];
  // los ganadores no van en la propiedad (máx. 9 KB): su registro es la pestaña "Ganadores"
  const base = Object.assign({}, s); delete base.ganadores;
  PROP.setProperty('ESTADO', JSON.stringify(base));
  CacheService.getScriptCache().put('estado', JSON.stringify(s), 21600);
  return s;
}

function sacar_() {
  const s = estado_();
  const libres = [];
  for (let n = 1; n <= 75; n++) if (s.balotas.indexOf(n) < 0) libres.push(n);
  if (!libres.length) return s;
  s.balotas.push(libres[Math.floor(Math.random() * libres.length)]);
  return setEstado_(s);
}

function registrar_(n) {
  if (!(n >= 1 && n <= 75)) return { error: 'Número fuera de rango.' };
  const s = estado_();
  if (s.balotas.indexOf(n) < 0) s.balotas.push(n);
  return setEstado_(s);
}

function rondas_() { return JSON.parse(PROP.getProperty('RONDAS') || 'null'); }

// ======================================================================= ganadores

function leerGan_() {
  const h = SpreadsheetApp.getActive().getSheetByName(HOJA_GAN);
  if (!h || h.getLastRow() < 2) return [];
  return h.getRange(2, 1, h.getLastRow() - 1, COLS_GAN.length).getValues().map(function (r, i) {
    return {
      fila: i + 2, fecha: r[0] instanceof Date ? r[0].getTime() : 0, ronda: String(r[1]), modalidad: String(r[2]), premio: String(r[3]),
      t: id3_(r[4]), nombre: String(r[5]), apto: String(r[6]), emprendimiento: String(r[7]), balotas: Number(r[8]),
      anulado: String(r[9]) === 'Anulado', id: String(r[10]), juego: String(r[11]), partida: String(r[12]), rondaId: String(r[13]), prueba: String(r[14]) === 'Sí',
    };
  }).filter(function (g) { return g.id; });
}

/** Premios que deshabilitan tarjetones ahora. Sin nombres: el estado del juego es público. */
function vigentes_(s) {
  return leerGan_().filter(function (g) {
    return g.juego === String(s.juego || '') && !g.anulado && (!g.prueba || g.partida === String(s.partida || ''));
  }).map(function (g) { return { id: g.id, t: g.t, rondaId: g.rondaId, ronda: g.ronda, modalidad: g.modalidad, premio: g.premio, prueba: g.prueba }; });
}

function ganadoresDelJuego_() {
  const j = String(estado_().juego || '');
  return leerGan_().filter(function (g) { return g.juego === j && !g.anulado; });
}

function registrarGanador_(b) {
  const s = estado_();
  const premio = String(b.premio || '').trim().slice(0, 120);
  if (!premio) return { error: 'Escribe el premio.' };
  if (!s.ronda || String(s.partida || '') !== String(b.partida || '') || s.balotas.length < Number(b.cantadas || 0)) {
    return { error: 'El juego cambió desde que verificaste. Verifica el tarjetón otra vez.' };
  }
  const t = leerTarj_().filter(function (x) { return x.id === id3_(b.t); })[0];
  if (!t) return { error: 'No existe ese número de tarjetón.' };
  const ya = vigentes_(s).filter(function (g) { return g.t === t.id; })[0];
  if (ya) return { error: 'El tarjetón ' + t.id + ' ya ganó "' + ya.premio + '" (' + ya.ronda + ').' };
  const ss = SpreadsheetApp.getActive();
  let h = ss.getSheetByName(HOJA_GAN);
  if (!h) {
    h = ss.insertSheet(HOJA_GAN, ss.getNumSheets());
    h.getRange('B:H').setNumberFormat('@'); h.getRange('J:O').setNumberFormat('@'); h.getRange('A:A').setNumberFormat('dd/mm/yyyy hh:mm');
    h.getRange(1, 1, 1, COLS_GAN.length).setValues([COLS_GAN]); h.setFrozenRows(1);
  }
  const d = t.dueno || {};
  h.getRange(h.getLastRow() + 1, 1, 1, COLS_GAN.length).setValues([[
    new Date(), s.ronda.nombre, s.ronda.modalidad, premio, t.id, d.nombre || '', d.apto || '', d.emprendimiento || '', s.balotas.length,
    'Vigente', Utilities.getUuid(), String(s.juego || ''), String(s.partida || ''), s.ronda.id, s.ronda.prueba ? 'Sí' : 'No',
  ]]);
  SpreadsheetApp.flush();
  s.ganadores = vigentes_(s);
  return setEstado_(s);
}

/** Corrige el texto del premio o anula el registro (la fila queda en la hoja como "Anulado"). */
function cambiarGanador_(b) {
  const g = leerGan_().filter(function (x) { return x.id === String(b.id); })[0];
  if (!g) return { error: 'No se encontró ese registro.' };
  const h = SpreadsheetApp.getActive().getSheetByName(HOJA_GAN);
  if (b.anulado) h.getRange(g.fila, 10).setValue('Anulado');
  const premio = String(b.premio || '').trim().slice(0, 120);
  if (premio) h.getRange(g.fila, 4).setValue(premio);
  SpreadsheetApp.flush();
  const s = estado_();
  s.ganadores = vigentes_(s);
  return setEstado_(s);
}

// ======================================================================= tarjetones

function norm_(s) { return String(s == null ? '' : s).trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
function normApto_(s) { return String(s == null ? '' : s).toUpperCase().replace(/\s+/g, '').replace(/^(APTO?|APARTAMENTO)\.?/, ''); }
function grupo_(d) { return d.tipo === 'emprendimiento' ? 'EMP:' + normApto_(d.emprendimiento) : normApto_(d.apto); }
function link_(t) { return PROP.getProperty('BASE_URL') + '?t=' + t.id + '&k=' + t.k; }
function nums_(s) { return String(s).split(',').map(Number); }
function id3_(v) { return ('00' + String(v).replace(/\D/g, '')).slice(-3); }

function hojaTarj_() {
  const h = SpreadsheetApp.getActive().getSheetByName(HOJA_TARJ);
  if (!h) throw new Error('Falta ejecutar configurar() en Apps Script.');
  return h;
}

function leerTarj_() {
  const h = hojaTarj_();
  if (h.getLastRow() < 2) return [];
  return h.getRange(2, 1, h.getLastRow() - 1, COLS_TARJ.length).getValues().map(function (r, i) {
    const t = { fila: i + 2, id: id3_(r[0]), k: String(r[1]), cols: { B: nums_(r[2]), I: nums_(r[3]), N: nums_(r[4]), G: nums_(r[5]), O: nums_(r[6]) } };
    t.dueno = r[8] || r[11] ? {
      tipo: r[7] || 'residente', nombre: String(r[8]), apto: String(r[9]), celular: String(r[10]),
      emprendimiento: String(r[11]), cortesia: r[12] === true || r[12] === 'Sí', grupo: String(r[13]),
    } : null;
    return t;
  });
}

function publico_(d) { return d && { nombre: d.nombre, apto: d.apto, tipo: d.tipo, emprendimiento: d.emprendimiento }; }

function tarjetonPublico_(id, k) {
  const ts = leerTarj_();
  const t = ts.filter(function (x) { return x.id === id3_(id); })[0];
  if (!t || t.k !== String(k)) return { error: 'Este link no corresponde a ningún tarjetón.' };
  let mios = [{ id: t.id, k: t.k }];
  if (t.dueno) mios = ts.filter(function (x) { return x.dueno && x.dueno.grupo === t.dueno.grupo; }).map(function (x) { return { id: x.id, k: x.k }; });
  return { id: t.id, cols: t.cols, dueno: publico_(t.dueno), mios: mios };
}

function verificarDatos_(id) {
  const t = leerTarj_().filter(function (x) { return x.id === id3_(id); })[0];
  if (!t) return { error: 'No existe ese número de tarjetón.' };
  return { id: t.id, cols: t.cols, dueno: t.dueno };
}

function listado_() {
  return leerTarj_().map(function (t) { return { id: t.id, k: t.k, dueno: t.dueno }; });
}

function asignar_(reg) {
  const cantidad = Number(reg.cantidad) || 1;
  if (!(cantidad >= 1 && cantidad <= 10)) return { error: 'Entre 1 y 10 tarjetones.' };
  const libres = leerTarj_().filter(function (t) { return !t.dueno; });
  if (libres.length < cantidad) return { error: 'Solo quedan ' + libres.length + ' tarjetones disponibles.' };
  const d = {
    tipo: reg.tipo === 'emprendimiento' ? 'emprendimiento' : 'residente', nombre: String(reg.nombre || '').trim(),
    apto: normApto_(reg.apto), celular: String(reg.celular || ''), emprendimiento: String(reg.emprendimiento || '').trim(),
    cortesia: !!reg.cortesia,
  };
  d.grupo = grupo_(d);
  const h = hojaTarj_();
  const dados = libres.slice(0, cantidad);
  const ahora = new Date();
  dados.forEach(function (t) {
    h.getRange(t.fila, 8, 1, 9).setValues([[d.tipo, d.nombre, d.apto, d.celular, d.emprendimiento, d.cortesia ? 'Sí' : 'No', d.grupo, reg.origen || '', ahora]]);
  });
  SpreadsheetApp.flush();
  return { ok: true, apto: d.apto, tarjetones: dados.map(function (t) { return { id: t.id, k: t.k }; }) };
}

function cargarTarjetones_(lista) {
  const h = hojaTarj_();
  if (h.getLastRow() > 1) return { error: 'La hoja Tarjetones ya tiene datos. Para volver a cargar, borra sus filas (menos el encabezado).' };
  if (!Array.isArray(lista) || !lista.length) return { error: 'Archivo sin tarjetones.' };
  const filas = lista.map(function (t) {
    return [t.id, t.k, t.cols.B.join(','), t.cols.I.join(','), t.cols.N.join(','), t.cols.G.join(','), t.cols.O.join(','), '', '', '', '', '', '', '', '', ''];
  });
  h.getRange('A:G').setNumberFormat('@');
  h.getRange(2, 1, filas.length, COLS_TARJ.length).setValues(filas);
  return { ok: true, cargados: filas.length };
}
