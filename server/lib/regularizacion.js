import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { query } from './db.js';
import { deviceRowKey, ultimaActualizacionMs } from './telemetry.js';

const sqlPath = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../sql/007_regularizacion.sql'
);

const DIA_MS = 24 * 60 * 60 * 1000;
const MAX_ANTIGUEDAD_MS = 7 * DIA_MS;
const MAX_FUTURO_MS = 5 * 60 * 1000;

export const CAMPOS_REGULARIZACION = {
  set_point: { min: -40, max: 50 },
  temp_supply_1: { min: -45, max: 50 },
  return_air: { min: -45, max: 50 },
  evaporation_coil: { min: -70, max: 99 },
  compress_coil_1: { min: -45, max: 120 },
};

let listo = false;

export async function ensureRegularizacionSchema() {
  if (listo) return true;
  await query(fs.readFileSync(sqlPath, 'utf8'));
  listo = true;
  return true;
}

export function leerCamposRegularizacion(body) {
  const payload = {};
  const errores = [];
  for (const [key, lim] of Object.entries(CAMPOS_REGULARIZACION)) {
    const raw = body?.[key];
    if (raw == null || raw === '') continue;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < lim.min || n > lim.max) {
      errores.push(`${key} tiene que estar entre ${lim.min} y ${lim.max}`);
      continue;
    }
    payload[key] = Math.round(n * 10) / 10;
  }
  if (body?.power_state != null && body.power_state !== '') {
    const p = Number(body.power_state);
    if (p !== 0 && p !== 1) errores.push('power_state tiene que ser 0 o 1');
    else payload.power_state = p;
  }
  if (Object.keys(payload).length === 0) {
    errores.push('Indica al menos un dato');
  }
  return { payload, errores };
}

export function validarMomentoRegularizacion(iso, ahora = new Date()) {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return 'Fecha inválida';
  if (t.getTime() > ahora.getTime() + MAX_FUTURO_MS) return 'La fecha no puede ser futura';
  if (ahora.getTime() - t.getTime() > MAX_ANTIGUEDAD_MS) {
    return 'La fecha no puede tener más de 7 días';
  }
  return null;
}

export function filaAPunto(row) {
  const iso = new Date(row.lectura_at).toISOString();
  return {
    ...(row.payload ?? {}),
    created_at: iso,
    fecha: iso,
    regularizacion: true,
    regularizacion_id: row.id,
    regularizacion_nota: row.nota ?? null,
    regularizacion_actor: row.actor ?? null,
  };
}

export function mezclarPuntos(datos, puntos) {
  const ocupados = new Set(
    (datos ?? []).map((d) => new Date(d.created_at ?? d.fecha).getTime())
  );
  const extra = [];
  for (const punto of puntos ?? []) {
    const t = new Date(punto.created_at).getTime();
    if (Number.isNaN(t) || ocupados.has(t)) continue;
    extra.push(punto);
    ocupados.add(t);
  }
  return [...(datos ?? []), ...extra].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );
}

function textoPower(payload, previo) {
  if (payload.power_state === 1) return 'on';
  if (payload.power_state === 0) return 'off';
  return previo ?? null;
}

/** La trama real más nueva gana. Un equipo online no se pisa. */
export function aplicarEnDispositivo(dispositivo, vigente) {
  if (!dispositivo || !vigente) return dispositivo;
  const estado = String(dispositivo.estado_conexion ?? '').toLowerCase();
  if (estado === 'online') return dispositivo;
  const realMs = ultimaActualizacionMs(dispositivo.ultima_actualizacion);
  const regMs = new Date(vigente.lectura_at).getTime();
  if (Number.isNaN(regMs)) return dispositivo;
  if (!Number.isNaN(realMs) && regMs <= realMs) return dispositivo;
  const payload = vigente.payload ?? {};
  const ultimo = { ...(dispositivo.ultimo_dato ?? {}), ...payload };
  if (payload.power_state === 0) {
    ultimo.consumption_ph_1 = 0;
    ultimo.consumption_ph_2 = 0;
    ultimo.consumption_ph_3 = 0;
  }
  return {
    ...dispositivo,
    ultimo_dato: ultimo,
    power_state_texto: textoPower(payload, dispositivo.power_state_texto),
    regularizacion: {
      id: vigente.id,
      at: new Date(vigente.lectura_at).toISOString(),
      nota: vigente.nota ?? null,
      actor: vigente.actor ?? null,
    },
  };
}

function mapRow(row) {
  return {
    id: row.id,
    row_key: row.row_key,
    imei: row.imei,
    codigo: row.codigo,
    lectura_at: new Date(row.lectura_at).toISOString(),
    payload: row.payload ?? {},
    nota: row.nota ?? null,
    actor: row.actor ?? null,
  };
}

export async function listarRegularizacion(rowKey) {
  await ensureRegularizacionSchema();
  const r = await query(
    `SELECT id, row_key, imei, codigo, lectura_at, payload, nota, actor
     FROM regularizacion_lectura
     WHERE row_key = $1
     ORDER BY lectura_at ASC`,
    [rowKey]
  );
  return r.rows.map(mapRow);
}

export async function puntosRegularizacion(rowKey, desde, hasta) {
  await ensureRegularizacionSchema();
  const r = await query(
    `SELECT id, row_key, imei, codigo, lectura_at, payload, nota, actor
     FROM regularizacion_lectura
     WHERE row_key = $1 AND lectura_at >= $2 AND lectura_at <= $3
     ORDER BY lectura_at ASC`,
    [rowKey, desde, hasta]
  );
  return r.rows.map(filaAPunto);
}

export async function ultimasRegularizaciones() {
  await ensureRegularizacionSchema();
  const r = await query(
    `SELECT DISTINCT ON (row_key)
        id, row_key, imei, codigo, lectura_at, payload, nota, actor
     FROM regularizacion_lectura
     ORDER BY row_key, lectura_at DESC`
  );
  return r.rows.map(mapRow);
}

export async function aplicarSobreFlota(dispositivos) {
  if (!dispositivos?.length) return dispositivos ?? [];
  let vigentes = [];
  try {
    vigentes = await ultimasRegularizaciones();
  } catch (e) {
    console.warn('[regularizacion] flota', e.message);
    return dispositivos;
  }
  const por = new Map(vigentes.map((row) => [row.row_key, row]));
  return dispositivos.map((d) => aplicarEnDispositivo(d, por.get(deviceRowKey(d))));
}

export async function crearRegularizacion({ codigo, imei, lecturaAt, payload, nota, actor }) {
  await ensureRegularizacionSchema();
  const id = crypto.randomUUID();
  const rowKey = `${codigo}-${imei}`;
  const texto = String(nota ?? '').trim().slice(0, 240) || null;
  await query(
    `INSERT INTO regularizacion_lectura
       (id, row_key, imei, codigo, lectura_at, payload, nota, actor)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8)`,
    [id, rowKey, String(imei), String(codigo), lecturaAt, JSON.stringify(payload), texto, actor]
  );
  return {
    id,
    row_key: rowKey,
    imei: String(imei),
    codigo: String(codigo),
    lectura_at: new Date(lecturaAt).toISOString(),
    payload,
    nota: texto,
    actor,
  };
}

export async function borrarRegularizacion(id) {
  await ensureRegularizacionSchema();
  const r = await query(
    `DELETE FROM regularizacion_lectura WHERE id = $1 RETURNING id, imei, codigo`,
    [id]
  );
  return r.rows[0] ?? null;
}
