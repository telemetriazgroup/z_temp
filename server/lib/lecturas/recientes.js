import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { query } from '../db.js';
import { deviceRowKey, ultimaActualizacionMs } from '../telemetry.js';
import { fetchHistorialRango, timestampRegistroHistorial } from '../historicalTelemetry.js';
import { puntosRegularizacion } from '../regularizacion.js';
import {
  mezclarConAsimilacion,
  puntosAsimilacion,
} from '../asimilacion/index.js';

const sqlPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../sql/006_lectura_reciente.sql');

const H12 = 12 * 60 * 60 * 1000;
const H24 = 24 * 60 * 60 * 1000;
const COBERTURA_MINIMA_MS = 11 * 60 * 60 * 1000;

let listo = false;

export async function ensureLecturasSchema() {
  if (listo) return true;
  await query(fs.readFileSync(sqlPath, 'utf8'));
  listo = true;
  return true;
}

export function debeRellenar(coberturaMs, yaIntento) {
  if (yaIntento) return false;
  return !(coberturaMs >= COBERTURA_MINIMA_MS);
}

function filaDeEquipo(dispositivo) {
  if (!dispositivo?.imei || !dispositivo?.codigo) return null;
  const ms = ultimaActualizacionMs(dispositivo.ultima_actualizacion);
  if (Number.isNaN(ms)) return null;
  const lecturaAt = new Date(ms).toISOString();
  const dato = dispositivo.ultimo_dato && typeof dispositivo.ultimo_dato === 'object'
    ? dispositivo.ultimo_dato
    : {};
  return {
    row_key: deviceRowKey(dispositivo),
    imei: String(dispositivo.imei),
    codigo: String(dispositivo.codigo),
    lectura_at: lecturaAt,
    payload: {
      ...dato,
      created_at: dato.created_at ?? lecturaAt,
      fecha: dato.fecha ?? dispositivo.ultima_actualizacion ?? lecturaAt,
    },
  };
}

function filaDeHistorial(codigo, imei, row) {
  const ms = timestampRegistroHistorial(row);
  if (Number.isNaN(ms)) return null;
  const lecturaAt = new Date(ms).toISOString();
  return {
    row_key: `${codigo}-${imei}`,
    imei: String(imei),
    codigo: String(codigo),
    lectura_at: lecturaAt,
    payload: {
      ...row,
      created_at: row.created_at ?? row.fecha ?? lecturaAt,
    },
  };
}

async function insertar(filas, { reemplazar = false } = {}) {
  if (!filas.length) return 0;
  await ensureLecturasSchema();
  // El histórico reemplaza la fila. La flota solo la completa si el dato nuevo
  // trae más campos (view=full) y no pisa un documento ya completo con uno corto.
  const conflicto = reemplazar
    ? `ON CONFLICT (row_key, lectura_at) DO UPDATE SET payload = EXCLUDED.payload`
    : `ON CONFLICT (row_key, lectura_at) DO UPDATE SET payload = EXCLUDED.payload
       WHERE (SELECT count(*) FROM jsonb_object_keys(EXCLUDED.payload))
           > (SELECT count(*) FROM jsonb_object_keys(lectura_reciente.payload))`;
  const r = await query(
    `INSERT INTO lectura_reciente (row_key, imei, codigo, lectura_at, payload)
     SELECT row_key, imei, codigo, lectura_at, payload
     FROM jsonb_to_recordset($1::jsonb) AS x(
       row_key text, imei text, codigo text, lectura_at timestamptz, payload jsonb
     )
     ${conflicto}`,
    [JSON.stringify(filas)]
  );
  return r.rowCount ?? 0;
}

async function podar24h() {
  await query(
    `DELETE FROM lectura_reciente r
     USING (
       SELECT row_key, max(lectura_at) AS ultima
       FROM lectura_reciente
       GROUP BY row_key
     ) m
     WHERE r.row_key = m.row_key
       AND r.lectura_at < m.ultima - interval '24 hours'`
  );
}

export async function guardarLecturasDeFlota(dispositivos) {
  const filas = [];
  for (const dispositivo of dispositivos ?? []) {
    const fila = filaDeEquipo(dispositivo);
    if (fila) filas.push(fila);
  }
  if (!filas.length) return 0;
  const n = await insertar(filas);
  await podar24h();
  return n;
}

let colaGuardado = Promise.resolve();

/** Encola cada lote. El par del minuto no puede perder al segundo origen. */
export function guardarLecturasDeFlotaEnBackground(dispositivos) {
  const lote = Array.isArray(dispositivos) ? dispositivos.slice() : [];
  colaGuardado = colaGuardado
    .then(() => guardarLecturasDeFlota(lote))
    .catch((e) => console.warn('[lecturas] flota', e.message));
  return colaGuardado;
}

/** Hay tramas para el lapso pedido. 12 h piden 11 h; una ventana corta pide una hora menos. */
export function cubreVentanaAlerta(coberturaMs, ventanaMs) {
  const ventana = Number(ventanaMs);
  if (!Number.isFinite(coberturaMs) || !Number.isFinite(ventana) || ventana <= 0) return false;
  const pide = Math.min(COBERTURA_MINIMA_MS, Math.max(30 * 60 * 1000, ventana - 60 * 60 * 1000));
  return coberturaMs >= pide;
}

async function ultimaDe(rowKey) {
  const r = await query(
    `SELECT max(lectura_at) AS ultima FROM lectura_reciente WHERE row_key = $1`,
    [rowKey]
  );
  const ultima = r.rows[0]?.ultima;
  return ultima ? new Date(ultima) : null;
}

function puntoDesdeFila(row) {
  const iso = new Date(row.lectura_at).toISOString();
  const payload = row.payload ?? {};
  return {
    ...payload,
    created_at: iso,
    fecha: payload.fecha ?? payload.created_at ?? iso,
  };
}

function coberturaDe(datos, ultima) {
  if (!datos.length || !ultima) return 0;
  const primero = new Date(datos[0].created_at).getTime();
  if (Number.isNaN(primero)) return 0;
  return ultima.getTime() - primero;
}

async function leerEntre(rowKey, desde, hasta) {
  const r = await query(
    `SELECT payload, lectura_at
     FROM lectura_reciente
     WHERE row_key = $1 AND lectura_at >= $2 AND lectura_at <= $3
     ORDER BY lectura_at ASC`,
    [rowKey, desde, hasta]
  );
  return r.rows.map(puntoDesdeFila);
}

async function rellenoHecho(rowKey, ancla) {
  const r = await query(`SELECT ancla FROM lectura_relleno WHERE row_key = $1`, [rowKey]);
  const previa = r.rows[0]?.ancla;
  if (!previa || !ancla) return false;
  // Un intento cubre la misma última lectura y las que lleguen dentro de las 12 h.
  // Si el equipo vuelve mucho después, se vuelve a completar esa ventana.
  return new Date(ancla).getTime() - new Date(previa).getTime() < H12;
}

async function marcarRelleno(rowKey, ancla) {
  await query(
    `INSERT INTO lectura_relleno (row_key, ancla, intentado_at)
     VALUES ($1, $2, now())
     ON CONFLICT (row_key) DO UPDATE SET ancla = EXCLUDED.ancla, intentado_at = now()`,
    [rowKey, ancla]
  );
}

async function traerYGuardar(codigo, imei, desde, hasta) {
  const data = await fetchHistorialRango(codigo, imei, desde, hasta);
  const filas = [];
  for (const row of data?.datos ?? []) {
    const fila = filaDeHistorial(codigo, imei, row);
    if (fila) filas.push(fila);
  }
  await insertar(filas, { reemplazar: true });
  await podar24h();
  return filas;
}

async function anexarRegularizacion(rowKey, datos, desde, hasta) {
  try {
    const puntos = await puntosRegularizacion(rowKey, desde, hasta);
    return mezclar(datos, puntos);
  } catch (e) {
    console.warn('[lecturas] regularizacion', rowKey, e.message);
    return datos;
  }
}

async function anexarAsimilacion(rowKey, datos, desde, hasta) {
  try {
    const puntos = await puntosAsimilacion(rowKey, desde, hasta);
    return mezclarConAsimilacion(datos, puntos);
  } catch (e) {
    console.warn('[lecturas] asimilacion', rowKey, e.message);
    return datos;
  }
}

async function anexarExtras(rowKey, datos, desde, hasta) {
  const conReg = await anexarRegularizacion(rowKey, datos, desde, hasta);
  return anexarAsimilacion(rowKey, conReg, desde, hasta);
}

function mezclar(datos, puntos) {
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

function respuesta(datos, extra) {
  const horas = datos.map((d) => new Date(d.created_at).getTime()).filter((n) => !Number.isNaN(n));
  const desde = horas.length ? new Date(Math.min(...horas)).toISOString() : null;
  const hasta = horas.length ? new Date(Math.max(...horas)).toISOString() : null;
  return { datos, desde, hasta, ...extra };
}

/** Últimas 12 h respecto de la última transmisión guardada, no respecto de ahora. */
export async function lecturasRecientes({ codigo, imei }) {
  await ensureLecturasSchema();
  const rowKey = `${codigo}-${imei}`;
  let ultima = await ultimaDe(rowKey);
  if (!ultima) {
    const hasta = new Date();
    const desde = new Date(hasta.getTime() - H12);
    try {
      await traerYGuardar(codigo, imei, desde, hasta);
    } catch (e) {
      console.warn('[lecturas] relleno inicial', rowKey, e.message);
    }
    ultima = await ultimaDe(rowKey);
    if (!ultima) {
      const solo = await anexarExtras(rowKey, [], new Date(Date.now() - H12), new Date());
      if (solo.length) {
        return respuesta(solo, {
          ultima: solo.at(-1).created_at,
          fuente: 'local',
          completa: false,
        });
      }
      return respuesta([], { ultima: null, fuente: 'local', completa: false });
    }
  }
  const desde = new Date(ultima.getTime() - H12);
  let datos = await leerEntre(rowKey, desde, ultima);
  let cobertura = coberturaDe(datos, ultima);
  const ya = await rellenoHecho(rowKey, ultima);
  if (debeRellenar(cobertura, ya)) {
    try {
      await traerYGuardar(codigo, imei, desde, ultima);
      await marcarRelleno(rowKey, ultima);
      datos = await leerEntre(rowKey, desde, ultima);
      cobertura = coberturaDe(datos, ultima);
    } catch (e) {
      console.warn('[lecturas] relleno', rowKey, e.message);
    }
  }
  const techo = new Date(Math.max(ultima.getTime(), Date.now()));
  datos = await anexarExtras(rowKey, datos, desde, techo);
  const ultimaPunto = datos.at(-1)?.created_at ?? ultima.toISOString();
  return respuesta(datos, {
    ultima: ultimaPunto,
    fuente: 'local',
    completa: cobertura >= COBERTURA_MINIMA_MS,
  });
}

/** Lecturas locales estrictamente posteriores a `after`. */
export async function lecturasDesde({ codigo, imei, after }) {
  await ensureLecturasSchema();
  const rowKey = `${codigo}-${imei}`;
  const desde = new Date(after);
  if (Number.isNaN(desde.getTime())) return respuesta([], { ultima: null, fuente: 'local' });
  const r = await query(
    `SELECT payload, lectura_at
     FROM lectura_reciente
     WHERE row_key = $1 AND lectura_at > $2
     ORDER BY lectura_at ASC`,
    [rowKey, desde]
  );
  const datos = await anexarExtras(
    rowKey,
    r.rows.map(puntoDesdeFila),
    desde,
    new Date()
  );
  const ultimaIso = datos.at(-1)?.created_at ?? new Date(after).toISOString();
  return respuesta(datos, { ultima: ultimaIso, fuente: 'local' });
}

/**
 * Completa el hueco en la API y devuelve lo que la pantalla todavía no muestra.
 * `after` es la última lectura que la pantalla tiene en este momento.
 */
export async function lecturasEnVivo({ codigo, imei, after }) {
  await ensureLecturasSchema();
  const rowKey = `${codigo}-${imei}`;
  const ultima = await ultimaDe(rowKey);
  const pantalla = after ? new Date(after) : null;
  const pantallaOk = pantalla && !Number.isNaN(pantalla.getTime()) ? pantalla : null;
  const hasta = new Date();
  const piso = new Date(hasta.getTime() - H24);
  const ancla = ultima ?? pantallaOk;
  const desde = ancla
    ? new Date(Math.max(ancla.getTime(), piso.getTime()))
    : new Date(hasta.getTime() - H12);
  let falloApi = null;
  try {
    await traerYGuardar(codigo, imei, desde, hasta);
  } catch (e) {
    falloApi = e;
  }
  let datos = [];
  if (!falloApi) {
    datos = pantallaOk
      ? await leerEntre(rowKey, pantallaOk, new Date(hasta.getTime() + 60_000))
      : await leerPosteriores(rowKey, ultima);
  }
  datos = await anexarExtras(
    rowKey,
    datos,
    pantallaOk ?? ultima ?? piso,
    hasta
  );
  if (falloApi && !datos.some((d) => d.regularizacion)) {
    const err = new Error(falloApi.message || 'La API externa no respondió');
    err.status = 502;
    throw err;
  }
  const ultimaIso = datos.at(-1)?.created_at ?? ultima?.toISOString() ?? null;
  return respuesta(datos, { ultima: ultimaIso, fuente: 'api' });
}

async function leerPosteriores(rowKey, ultima) {
  if (!ultima) return [];
  const r = await query(
    `SELECT payload, lectura_at
     FROM lectura_reciente
     WHERE row_key = $1 AND lectura_at > $2
     ORDER BY lectura_at ASC`,
    [rowKey, ultima]
  );
  return r.rows.map(puntoDesdeFila);
}

/**
 * Lecturas del programa para una alerta de N horas.
 * Si ese lapso ya está guardado, no llama a la API de detalle.
 * La regularización no entra aquí: una alerta no se arma con un dato escrito a mano.
 */
export async function lecturasParaAlerta({ codigo, imei, horas = 12, ancla } = {}) {
  await ensureLecturasSchema();
  const rowKey = `${codigo}-${imei}`;
  const hasta = ancla ? new Date(ancla) : new Date();
  const fin = Number.isNaN(hasta.getTime()) ? new Date() : hasta;
  const ventana = Math.max(1, Number(horas) || 12) * 60 * 60 * 1000;
  const desde = new Date(fin.getTime() - ventana);
  let datos = await leerEntre(rowKey, desde, fin);
  let cobertura = coberturaDe(datos, fin);
  if (datos.length >= 2 && cubreVentanaAlerta(cobertura, ventana)) {
    return respuesta(datos, { fuente: 'programa', completa: true });
  }
  if (!(await rellenoHecho(rowKey, fin))) {
    try {
      await traerYGuardar(codigo, imei, desde, fin);
      await marcarRelleno(rowKey, fin);
      datos = await leerEntre(rowKey, desde, fin);
      cobertura = coberturaDe(datos, fin);
    } catch (e) {
      console.warn('[lecturas] alerta', rowKey, e.message);
    }
  }
  return respuesta(datos, {
    fuente: 'programa',
    completa: datos.length >= 2 && cubreVentanaAlerta(cobertura, ventana),
  });
}

/** Rango dentro de las 24 h locales. Si pide días anteriores, la fuente es la API externa. */
export async function lecturasRango({ codigo, imei, desde, hasta }) {
  await ensureLecturasSchema();
  const rowKey = `${codigo}-${imei}`;
  const ini = new Date(desde);
  const fin = new Date(hasta);
  if (Number.isNaN(ini.getTime()) || Number.isNaN(fin.getTime()) || ini >= fin) {
    return { fuente: 'externa', datos: [] };
  }
  const ultima = await ultimaDe(rowKey);
  const limite = (ultima ? ultima.getTime() : Date.now()) - H24;
  if (ini.getTime() < limite - 60_000 || fin.getTime() - ini.getTime() > H24) {
    return { fuente: 'externa', datos: [] };
  }
  const datos = await anexarExtras(rowKey, await leerEntre(rowKey, ini, fin), ini, fin);
  return respuesta(datos, { ultima: ultima?.toISOString() ?? null, fuente: 'local' });
}
