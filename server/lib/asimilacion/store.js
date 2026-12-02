import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { query } from '../db.js';

const sqlPath = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../sql/008_asimilacion.sql'
);

let listo = false;

export async function ensureAsimilacionSchema() {
  if (listo) return true;
  await query(fs.readFileSync(sqlPath, 'utf8'));
  listo = true;
  return true;
}

export function filaAPuntoAsimilacion(row) {
  const iso = new Date(row.lectura_at).toISOString();
  return {
    ...(row.payload ?? {}),
    created_at: iso,
    fecha: iso,
    asimilacion: true,
    asimilacion_id: row.id,
    asimilacion_lote_id: row.lote_id,
  };
}

export async function timestampsOcupadosAsimilacion(rowKey, desde, hasta) {
  await ensureAsimilacionSchema();
  const { rows } = await query(
    `SELECT lectura_at FROM asimilacion_lectura
     WHERE row_key = $1
       AND lectura_at >= $2
       AND lectura_at <= $3`,
    [rowKey, desde, hasta]
  );
  const set = new Set();
  for (const r of rows) {
    const t = new Date(r.lectura_at).getTime();
    if (!Number.isNaN(t)) {
      set.add(t);
      set.add(Math.floor(t / 1000) * 1000);
    }
  }
  return set;
}

export async function puntosAsimilacion(rowKey, desde, hasta) {
  await ensureAsimilacionSchema();
  const { rows } = await query(
    `SELECT id, lote_id, lectura_at, payload
     FROM asimilacion_lectura
     WHERE row_key = $1
       AND lectura_at >= $2
       AND lectura_at <= $3
     ORDER BY lectura_at ASC`,
    [rowKey, desde, hasta]
  );
  return rows.map(filaAPuntoAsimilacion);
}

export async function listarLotes(rowKey) {
  await ensureAsimilacionSchema();
  const { rows } = await query(
    `SELECT id, row_key, imei, codigo, actor, campos, formato_fecha, zona,
            filas_ok, filas_error, filas_omitidas, rango_desde, rango_hasta, nota, created_at
     FROM asimilacion_lote
     WHERE row_key = $1
     ORDER BY created_at DESC
     LIMIT 50`,
    [rowKey]
  );
  return rows.map((r) => ({
    id: r.id,
    row_key: r.row_key,
    imei: r.imei,
    codigo: r.codigo,
    actor: r.actor,
    campos: r.campos,
    formato_fecha: r.formato_fecha,
    zona: r.zona,
    filas_ok: r.filas_ok,
    filas_error: r.filas_error,
    filas_omitidas: r.filas_omitidas,
    rango_desde: r.rango_desde ? new Date(r.rango_desde).toISOString() : null,
    rango_hasta: r.rango_hasta ? new Date(r.rango_hasta).toISOString() : null,
    nota: r.nota,
    created_at: new Date(r.created_at).toISOString(),
  }));
}

/**
 * Inserta lote + lecturas. puntos: [{ lectura_at, payload }]
 */
export async function commitAsimilacion({
  codigo,
  imei,
  actor,
  campos,
  formatoFecha,
  puntos,
  filasError = 0,
  filasOmitidas = 0,
  nota = null,
}) {
  await ensureAsimilacionSchema();
  const rowKey = `${codigo}-${imei}`;
  const loteId = crypto.randomUUID();
  const times = (puntos ?? []).map((p) => new Date(p.lectura_at).getTime()).filter((n) => !Number.isNaN(n));
  const rangoDesde = times.length ? new Date(Math.min(...times)).toISOString() : null;
  const rangoHasta = times.length ? new Date(Math.max(...times)).toISOString() : null;

  await query(
    `INSERT INTO asimilacion_lote (
      id, row_key, imei, codigo, actor, campos, formato_fecha, zona,
      filas_ok, filas_error, filas_omitidas, rango_desde, rango_hasta, nota
    ) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11,$12,$13,$14)`,
    [
      loteId,
      rowKey,
      imei,
      codigo,
      actor,
      JSON.stringify(campos ?? []),
      formatoFecha,
      'GMT-5',
      puntos.length,
      filasError,
      filasOmitidas,
      rangoDesde,
      rangoHasta,
      nota,
    ]
  );

  let insertadas = 0;
  const CHUNK = 200;
  for (let i = 0; i < puntos.length; i += CHUNK) {
    const slice = puntos.slice(i, i + CHUNK);
    for (const p of slice) {
      const id = crypto.randomUUID();
      try {
        const r = await query(
          `INSERT INTO asimilacion_lectura (id, lote_id, row_key, imei, codigo, lectura_at, payload)
           VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)
           ON CONFLICT (row_key, lectura_at) DO NOTHING`,
          [
            id,
            loteId,
            rowKey,
            imei,
            codigo,
            p.lectura_at,
            JSON.stringify(p.payload ?? {}),
          ]
        );
        if ((r.rowCount ?? 0) > 0) insertadas++;
      } catch {
        /* skip bad row */
      }
    }
  }

  // Ajustar contador real si hubo conflictos
  if (insertadas !== puntos.length) {
    await query(`UPDATE asimilacion_lote SET filas_ok = $2 WHERE id = $1`, [
      loteId,
      insertadas,
    ]);
  }

  return {
    id: loteId,
    row_key: rowKey,
    imei,
    codigo,
    filas_ok: insertadas,
    rango_desde: rangoDesde,
    rango_hasta: rangoHasta,
  };
}

export async function borrarLote(loteId) {
  await ensureAsimilacionSchema();
  const { rows } = await query(
    `DELETE FROM asimilacion_lote WHERE id = $1
     RETURNING id, imei, codigo, row_key, filas_ok`,
    [loteId]
  );
  return rows[0] ?? null;
}

/** Mezcla: datos oficiales ganan; asimilados solo rellenan huecos. */
export function mezclarConAsimilacion(datosOficiales, puntosAsimilados) {
  const ocupados = new Set();
  for (const d of datosOficiales ?? []) {
    const t = new Date(d.created_at ?? d.fecha).getTime();
    if (!Number.isNaN(t)) {
      ocupados.add(t);
      ocupados.add(Math.floor(t / 1000) * 1000);
    }
  }
  const extra = [];
  for (const punto of puntosAsimilados ?? []) {
    const t = new Date(punto.created_at).getTime();
    if (Number.isNaN(t)) continue;
    const key = Math.floor(t / 1000) * 1000;
    if (ocupados.has(t) || ocupados.has(key)) continue;
    extra.push(punto);
    ocupados.add(t);
    ocupados.add(key);
  }
  return [...(datosOficiales ?? []), ...extra].sort(
    (a, b) =>
      new Date(a.created_at ?? a.fecha).getTime() -
      new Date(b.created_at ?? b.fecha).getTime()
  );
}
