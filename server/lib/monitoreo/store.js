import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { query, withClient } from '../db.js';

const sqlPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../sql/005_monitoreo_evento.sql');

let listo = false;

export async function ensureMonitoreoSchema() {
  if (listo) return true;
  await query(fs.readFileSync(sqlPath, 'utf8'));
  listo = true;
  return true;
}

export async function cargarEstadoMonitoreo() {
  await ensureMonitoreoSchema();
  const [cursores, abiertos] = await Promise.all([
    query(`SELECT row_key, ultima_ms, set_sostenido, set_candidato, set_muestras FROM monitoreo_cursor`),
    query(`SELECT row_key, tipo FROM monitoreo_evento WHERE abierto = true`),
  ]);
  const porEquipo = new Map();
  for (const row of cursores.rows) {
    porEquipo.set(row.row_key, {
      visto: true,
      ultimaMs: row.ultima_ms == null ? null : Number(row.ultima_ms),
      setSostenido: row.set_sostenido == null ? null : Number(row.set_sostenido),
      setCandidato: row.set_candidato == null ? null : Number(row.set_candidato),
      setMuestras: Number(row.set_muestras ?? 0),
      abiertos: [],
    });
  }
  for (const row of abiertos.rows) {
    const actual = porEquipo.get(row.row_key) ?? {
      visto: false,
      ultimaMs: null,
      setSostenido: null,
      setCandidato: null,
      setMuestras: 0,
      abiertos: [],
    };
    actual.abiertos.push({ tipo: row.tipo, abierto: true });
    porEquipo.set(row.row_key, actual);
  }
  return porEquipo;
}

function iso(ms) {
  return new Date(ms).toISOString();
}

/**
 * Persiste el paso de cada equipo. Devuelve los eventos de condición que se cerraron,
 * para guardar después una copia corta de sus lecturas.
 */
export async function guardarPasoMonitoreo(filas) {
  if (!filas.length) return [];
  await ensureMonitoreoSchema();
  return withClient(async (client) => {
    const cerrados = [];
    for (const fila of filas) {
      const c = fila.cursor;
      await client.query(
        `INSERT INTO monitoreo_cursor (
           row_key, imei, codigo, ultima_ms, set_sostenido, set_candidato, set_muestras, updated_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, now())
         ON CONFLICT (row_key) DO UPDATE SET
           imei = EXCLUDED.imei,
           codigo = EXCLUDED.codigo,
           ultima_ms = EXCLUDED.ultima_ms,
           set_sostenido = EXCLUDED.set_sostenido,
           set_candidato = EXCLUDED.set_candidato,
           set_muestras = EXCLUDED.set_muestras,
           updated_at = now()`,
        [
          fila.rowKey,
          fila.imei,
          fila.codigo,
          c.ultimaMs,
          c.setSostenido,
          c.setCandidato,
          c.setMuestras,
        ]
      );
      for (const item of fila.cerrar) {
        const updated = await client.query(
          `UPDATE monitoreo_evento
           SET abierto = false, hasta = $3, updated_at = now()
           WHERE row_key = $1 AND tipo = $2 AND abierto = true
           RETURNING id, codigo, imei, hasta`,
          [fila.rowKey, item.tipo, iso(item.hastaMs)]
        );
        cerrados.push(...updated.rows);
      }
      for (const item of fila.extender) {
        await client.query(
          `UPDATE monitoreo_evento
           SET hasta = $3, updated_at = now()
           WHERE row_key = $1 AND tipo = $2 AND abierto = true`,
          [fila.rowKey, item.tipo, iso(item.hastaMs)]
        );
      }
      for (const item of fila.abrir) {
        await client.query(
          `INSERT INTO monitoreo_evento (
             row_key, imei, codigo, nombre, tipo, desde, hasta, abierto,
             set_point, margen_bajo, margen_alto, detalle
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,true,$8,$9,$10,$11::jsonb)`,
          [
            fila.rowKey,
            fila.imei,
            fila.codigo,
            fila.nombre,
            item.tipo,
            iso(item.desdeMs),
            iso(item.hastaMs),
            item.setPoint,
            item.margen?.bajo ?? null,
            item.margen?.alto ?? null,
            JSON.stringify({ lectura: item.lecturaMs ? iso(item.lecturaMs) : null }),
          ]
        );
      }
      for (const item of fila.cambiosSet) {
        await client.query(
          `INSERT INTO monitoreo_evento (
             row_key, imei, codigo, nombre, tipo, desde, hasta, abierto,
             set_point, set_anterior, margen_bajo, margen_alto, detalle
           ) VALUES ($1,$2,$3,$4,'cambio_set',$5,$6,false,$7,$8,$9,$10,$11::jsonb)`,
          [
            fila.rowKey,
            fila.imei,
            fila.codigo,
            fila.nombre,
            iso(item.desdeMs),
            iso(item.hastaMs),
            item.setNuevo,
            item.setAnterior,
            item.margen?.bajo ?? null,
            item.margen?.alto ?? null,
            JSON.stringify({ setAnterior: item.setAnterior, setNuevo: item.setNuevo }),
          ]
        );
      }
    }
    return cerrados;
  });
}

export async function guardarMuestrasEvento(id, muestras) {
  await query(
    `UPDATE monitoreo_evento SET muestras = $2::jsonb, updated_at = now() WHERE id = $1`,
    [id, JSON.stringify(muestras)]
  );
}

function instanteLima(fecha, fin) {
  if (fecha == null || String(fecha).trim() === '') return null;
  const s = String(fecha).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return new Date(`${s}T${fin ? '23:59:59' : '00:00:00'}-05:00`);
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Sin búsqueda: los 60 más recientes.
 * Con nombre de equipo y sin fechas: solo los últimos 7 días de ese equipo.
 * Con fechas: el tramo pedido, con tope de 500 filas.
 */
export async function listarEventosMonitoreo({ tipo = null, q = null, desde = null, hasta = null, limite = null } = {}) {
  await ensureMonitoreoSchema();
  const busca = q?.trim() ? `%${q.trim()}%` : null;
  const tipoOk = ['fuera_rango', 'apagado', 'cobertura_inestable', 'cambio_set'].includes(tipo)
    ? tipo
    : null;
  let desdeAt = instanteLima(desde, false);
  let hastaAt = instanteLima(hasta, true);
  let periodo = 'ultimos-60';
  let lim = 60;
  if (desdeAt || hastaAt) {
    periodo = 'fechas';
    lim = Math.min(Math.max(Number(limite) || 500, 1), 500);
  } else if (busca) {
    periodo = '7-dias';
    desdeAt = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    lim = Math.min(Math.max(Number(limite) || 500, 1), 500);
  }
  const lista = await query(
    `SELECT id, row_key, imei, codigo, nombre, tipo, desde, hasta, abierto,
            set_point, set_anterior, margen_bajo, margen_alto, detalle
     FROM monitoreo_evento
     WHERE ($1::text IS NULL OR tipo = $1)
       AND (
         $2::text IS NULL
         OR nombre ILIKE $2
         OR imei ILIKE $2
         OR row_key ILIKE $2
         OR codigo ILIKE $2
       )
       AND ($3::timestamptz IS NULL OR hasta >= $3)
       AND ($4::timestamptz IS NULL OR desde <= $4)
     ORDER BY hasta DESC
     LIMIT $5`,
    [tipoOk, busca, desdeAt, hastaAt, lim]
  );
  return {
    eventos: lista.rows.map(filaApi),
    periodo,
    limite: lim,
  };
}

function filaApi(row) {
  return {
    id: Number(row.id),
    rowKey: row.row_key,
    imei: row.imei,
    codigo: row.codigo,
    nombre: row.nombre || row.imei,
    tipo: row.tipo,
    desde: row.desde instanceof Date ? row.desde.toISOString() : row.desde,
    hasta: row.hasta instanceof Date ? row.hasta.toISOString() : row.hasta,
    abierto: row.abierto === true,
    setPoint: row.set_point == null ? null : Number(row.set_point),
    setAnterior: row.set_anterior == null ? null : Number(row.set_anterior),
    margenBajo: row.margen_bajo == null ? null : Number(row.margen_bajo),
    margenAlto: row.margen_alto == null ? null : Number(row.margen_alto),
    lectura: row.detalle?.lectura ?? null,
  };
}
