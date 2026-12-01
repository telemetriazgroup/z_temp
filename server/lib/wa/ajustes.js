import { readJson, writeJson } from '../store.js';
import { normalizarTelefono } from './telefono.js';

const FILE = 'waAjustes.json';
const MIN_SEG = 1;
const MAX_SEG = 10;
const DEF_SEG = 2;
const MIN_CHARLA = 1;
const MAX_CHARLA = 30;
const DEF_CHARLA = 1;

function acotar(valor) {
  const n = Number(valor);
  if (!Number.isFinite(n)) return DEF_SEG;
  return Math.min(MAX_SEG, Math.max(MIN_SEG, Math.round(n)));
}

export function leerAjustesWa() {
  const raw = readJson(FILE, {});
  const pedido = raw?.gapChatSeg;
  const gapChatSeg = pedido == null || pedido === '' ? DEF_SEG : acotar(pedido);
  const telefonoDesarrollo = normalizarTelefono(raw?.telefonoDesarrollo || '');
  const charlaPedida = Number(raw?.charlaMin);
  const charlaMin = Number.isFinite(charlaPedida)
    ? Math.min(MAX_CHARLA, Math.max(MIN_CHARLA, Math.round(charlaPedida)))
    : DEF_CHARLA;
  return {
    gapChatSeg,
    minSeg: MIN_SEG,
    maxSeg: MAX_SEG,
    telefonoDesarrollo,
    charlaMin,
    charlaMinMin: MIN_CHARLA,
    charlaMinMax: MAX_CHARLA,
  };
}

export function guardarGapChatSeg(seg) {
  const n = Number(seg);
  if (!Number.isFinite(n) || n < MIN_SEG || n > MAX_SEG) {
    throw new Error(`La espera debe estar entre ${MIN_SEG} y ${MAX_SEG} segundos`);
  }
  const actual = readJson(FILE, {});
  const gapChatSeg = Math.round(n);
  writeJson(FILE, { ...actual, gapChatSeg });
  return leerAjustesWa();
}

export function guardarTelefonoDesarrollo(valor) {
  const texto = String(valor ?? '').trim();
  const telefonoDesarrollo = texto ? normalizarTelefono(texto) : '';
  if (texto && telefonoDesarrollo.length < 8) {
    throw new Error('El número interno necesita prefijo de país, por ejemplo 51987654321.');
  }
  const actual = readJson(FILE, {});
  writeJson(FILE, { ...actual, telefonoDesarrollo });
  return leerAjustesWa();
}

export function guardarCharlaMin(minutos) {
  const n = Number(minutos);
  if (!Number.isFinite(n) || n < MIN_CHARLA || n > MAX_CHARLA) {
    throw new Error(`La consulta queda abierta entre ${MIN_CHARLA} y ${MAX_CHARLA} minutos`);
  }
  const actual = readJson(FILE, {});
  writeJson(FILE, { ...actual, charlaMin: Math.round(n) });
  return leerAjustesWa();
}

export function gapChatMs() {
  return leerAjustesWa().gapChatSeg * 1000;
}

export function charlaMs() {
  return leerAjustesWa().charlaMin * 60 * 1000;
}

/** La ventana se cuenta desde la etiqueta, no se alarga con cada mensaje. */
export function dentroDeVentana(desde, ahora, ventanaMs) {
  const t = Number(desde);
  const v = Number(ventanaMs);
  if (!Number.isFinite(t) || !Number.isFinite(v)) return false;
  return ahora - t <= v;
}
