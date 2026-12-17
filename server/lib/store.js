import fs from 'fs';
import path from 'path';

const DATA_DIR = process.env.CORREO_DATA_DIR ?? path.join(process.cwd(), 'data');

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function filePath(name) {
  ensureDir();
  return path.join(DATA_DIR, name);
}

export function readJson(name, fallback) {
  try {
    const fp = filePath(name);
    if (!fs.existsSync(fp)) return structuredClone(fallback);
    return JSON.parse(fs.readFileSync(fp, 'utf8'));
  } catch {
    return structuredClone(fallback);
  }
}

export function writeJson(name, data) {
  const fp = filePath(name);
  ensureDir();
  const tmp = `${fp}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, fp);
}

/** Escribe un binario bajo DATA_DIR (p. ej. `planos/foo.png`). */
export function writeBinary(relativePath, buffer) {
  const fp = filePath(relativePath);
  ensureDir();
  const dir = path.dirname(fp);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(fp, buffer);
  return fp;
}

export function resolveDataPath(relativePath) {
  return filePath(relativePath);
}

export function dataDir() {
  ensureDir();
  return DATA_DIR;
}

export function uid(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export const DEFAULT_UMBRALES = Array.from({ length: 23 }, (_, i) => i + 2);

export const UMBRAL_ALERTA_30_MIN = 0.5;

export function normalizeUmbrales(list) {
  const src = Array.isArray(list) && list.length ? list : DEFAULT_UMBRALES;
  return [...new Set(src.filter((h) => h >= 2 && h <= 24))].sort((a, b) => a - b);
}

/** Etiqueta legible para umbral (0.5 → 30 min). */
export function formatUmbralHoras(h) {
  if (h === UMBRAL_ALERTA_30_MIN) return '30 min';
  return `${h} h`;
}

export { todayKey, yesterdayKey, formatoFechaQueryApi, formatDateTimeTz, formatDateSubjectTz, CORREO_TZ } from './timezone.js';
