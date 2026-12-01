import { readJson, writeJson } from '../store.js';

const ARCHIVO = 'grupos_wa_chat.json';
const TOPE = 800;

let memoria = null;

function vacio() {
  return { mensajes: [], entregas: {} };
}

export function usarHistorialEnMemoria() {
  memoria = vacio();
  return memoria;
}

function leer() {
  if (memoria) return memoria;
  const raw = readJson(ARCHIVO, vacio());
  if (!Array.isArray(raw.mensajes)) raw.mensajes = [];
  if (!raw.entregas || typeof raw.entregas !== 'object') raw.entregas = {};
  return raw;
}

function guardar(data) {
  if (memoria) {
    memoria = data;
    return;
  }
  writeJson(ARCHIVO, data);
}

export function firmaTexto(texto) {
  return String(texto || '').replace(/\s+/g, ' ').trim().slice(0, 80).toLowerCase();
}

function mismoTexto(a, b) {
  const x = firmaTexto(a);
  const y = firmaTexto(b);
  return Boolean(x) && x === y;
}

export function yaEntregada(clave) {
  if (!clave) return false;
  return Boolean(leer().entregas[clave]);
}

export function entregaDe(clave) {
  if (!clave) return null;
  return leer().entregas[clave] || null;
}

export function anotarEntrega({ clave, jid, id, texto, tipo, tieneMedia, intentos = 0, evitado = false, citado = null }) {
  const data = leer();
  const at = new Date().toISOString();
  if (clave) {
    const previa = data.entregas[clave];
    data.entregas[clave] = {
      id: id || previa?.id || null,
      at,
      jid: jid || previa?.jid || null,
      tipo: tipo || previa?.tipo || null,
      tieneMedia: tieneMedia === true || previa?.tieneMedia === true,
      intentos,
      evitado: evitado === true || previa?.evitado === true,
    };
  }
  if (id || texto) {
    data.mensajes.push({
      id: id || null,
      jid: jid || null,
      at,
      direccion: 'out',
      tipo: tipo || null,
      texto: String(texto || '').slice(0, 1024),
      clave: clave || null,
      tieneMedia: tieneMedia === true,
      citado: citado || null,
    });
    if (data.mensajes.length > TOPE) data.mensajes.splice(0, data.mensajes.length - TOPE);
  }
  guardar(data);
  return data.entregas[clave] || null;
}

export function anotarEntrada({ jid, id, texto, autor, at }) {
  if (!jid || !texto) return;
  const data = leer();
  if (id && data.mensajes.some((m) => m.id === id)) return;
  data.mensajes.push({
    id: id || null,
    jid,
    at: at || new Date().toISOString(),
    direccion: 'in',
    tipo: 'grupo',
    texto: String(texto).slice(0, 1024),
    autor: autor || null,
    clave: null,
    tieneMedia: false,
    citado: null,
  });
  if (data.mensajes.length > TOPE) data.mensajes.splice(0, data.mensajes.length - TOPE);
  guardar(data);
}

export function registrarPropio({ jid, id, texto, tieneMedia = false, at }) {
  if (!jid) return null;
  const data = leer();
  if (id && data.mensajes.some((m) => m.id === id && m.direccion === 'out')) {
    return data.mensajes.find((m) => m.id === id) || null;
  }
  const mensaje = {
    id: id || null,
    jid,
    at: at || new Date().toISOString(),
    direccion: 'out',
    tipo: 'propio',
    texto: String(texto || '').slice(0, 1024),
    clave: null,
    tieneMedia: tieneMedia === true,
    citado: null,
  };
  data.mensajes.push(mensaje);
  if (data.mensajes.length > TOPE) data.mensajes.splice(0, data.mensajes.length - TOPE);
  guardar(data);
  return mensaje;
}

export function propioReciente({ jid, texto, ventanaMs = 10 * 60 * 1000, ahora = Date.now() }) {
  const data = leer();
  const desde = ahora - ventanaMs;
  for (let i = data.mensajes.length - 1; i >= 0; i -= 1) {
    const m = data.mensajes[i];
    if (m.direccion !== 'out' || m.jid !== jid || !m.id) continue;
    const t = new Date(m.at).getTime();
    if (Number.isFinite(t) && t < desde) break;
    if (mismoTexto(m.texto, texto)) return m;
  }
  return null;
}

export function idGraficaDe({ jid, rowKey, kind } = {}) {
  const data = leer();
  const prefijo = `${jid}|${rowKey}|`;
  const pieza = kind ? `|${kind}|grafica|` : '|grafica|';
  let mejor = null;
  for (const [clave, entrega] of Object.entries(data.entregas)) {
    if (!clave.startsWith(prefijo) || !clave.includes(pieza) || !entrega?.id) continue;
    if (!mejor || String(entrega.at) > String(mejor.at)) mejor = { ...entrega, clave };
  }
  return mejor;
}

export function graficaReciente({ jid, rowKey, maxEdadMs = 60 * 60 * 1000, ahora = Date.now() } = {}) {
  const encontrada = idGraficaDe({ jid, rowKey });
  if (!encontrada?.at || !encontrada.id) return null;
  const t = new Date(encontrada.at).getTime();
  if (!Number.isFinite(t) || ahora - t > maxEdadMs) return null;
  return encontrada;
}

export function mensajesDe(jid) {
  return leer().mensajes.filter((m) => m.jid === jid);
}
