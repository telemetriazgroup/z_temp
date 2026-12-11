import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { query } from '../db.js';
import { resolveRangoOptsForDevice } from '../deviceAlertConfigRepository.js';
import { rowEnRangoEffective } from '../historicalTelemetry.js';
import { lecturasParaAlerta } from '../lecturas/recientes.js';
import { getHistorialVistaPrefs } from '../historialVistaPrefsRepository.js';
import { parseTelemetryTimestamp } from '../timezone.js';
import { evaporadorParaGrafica, evaporadorValido, numeroLectura, temperaturaCajaValida, usdaValido } from '../lecturasValidas.js';
import { marcasEjeFechas, svgEtiquetasEje, svgLineasHoras, svgSombra, tramosCondicion } from '../ejeFechas.js';
import { etiqueta } from './equiposCuenta.js';
import { rangoWhatsappDe } from './controlFlota.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function num(v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function fmtNumero(v) {
  const n = num(v);
  return n == null ? '—' : n.toFixed(1);
}

function fmt(v) {
  return fmtNumero(v);
}

function negrita(v) {
  return `*${v}*`;
}

function horaLima(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('es-PE', {
    timeZone: 'America/Lima',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(d);
}

function esTermokingOTunel(codigo) {
  const c = String(codigo || '').toUpperCase();
  return c === 'TERMOKING' || c === 'TUNEL' || c === 'THERMOKING';
}

export function marcaDe(codigo) {
  const c = String(codigo || '').toUpperCase();
  if (c === 'TERMOKING' || c === 'TUNEL' || c === 'THERMOKING') return 'Thermoking';
  if (c === 'STARCOOL' || c === 'STARCOOL2') return 'StarCool';
  return c || null;
}

export function fechaCorta(value) {
  if (value == null || value === '') return '—';
  const ms = value instanceof Date ? value.getTime() : parseTelemetryTimestamp(value);
  if (!Number.isFinite(ms)) return '—';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(ms));
  const g = (tipo) => parts.find((p) => p.type === tipo)?.value ?? '';
  return `${g('year')}-${g('month')}-${g('day')} ${g('hour')}:${g('minute')}`;
}

export function detalleLinea(e) {
  const marca = marcaDe(e.codigo);
  return [
    marca ? `Marca ${marca}` : null,
    `IMEI ${e.imei}`,
    e.celular ? `cel ${e.celular}` : null,
    e.estado_conexion ? String(e.estado_conexion).toUpperCase() : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function resaltarZgru(texto) {
  return String(texto ?? '').replace(/(ZGRU\w*)/gi, '*$1*');
}

export function labelLista(e) {
  return resaltarZgru(etiqueta(e));
}

export function pieMenu() {
  return [
    '1 - Último dato',
    '2 - Información detallada',
    '3 - Últimos 20 datos, uno cada 10 min',
    '4 - Gráfica 3 horas',
    '5 - Gráfica 12 horas',
    '6 - Archivo CSV 12 horas',
    '7 - Análisis de rango y apagado',
    'volver - lista de equipos',
  ].join('\n');
}

const PIE_MENU = pieMenu();

export function textoMenuEquipo(e) {
  return `*${etiqueta(e)}*\n\nElige una opción:\n${PIE_MENU}`;
}

export function bandaNormal(e, username) {
  const rowKey = e?.rowKey || (e?.codigo && e?.imei ? `${e.codigo}-${e.imei}` : null);
  const wa = rangoWhatsappDe(username, rowKey);
  if (wa) {
    return {
      min: wa.rangoMin,
      max: wa.rangoMax,
      opts: { useRangoPersonalizado: true, margenInferior: wa.rangoMin, margenSuperior: wa.rangoMax },
    };
  }
  const correo = resolveRangoOptsForDevice(rowKey, username);
  if (correo) {
    return { min: correo.margenInferior, max: correo.margenSuperior, opts: correo };
  }
  return { min: 4, max: 4, opts: null };
}

function textoBanda(setPoint, banda) {
  const min = banda?.min ?? 4;
  const max = banda?.max ?? 4;
  const sp = num(setPoint);
  if (sp == null) return `${fmt(min)} °C bajo el set y ${fmt(max)} °C sobre el set`;
  const bajo = Math.round((sp - min) * 10) / 10;
  const alto = Math.round((sp + max) * 10) / 10;
  return `${fmt(bajo)} a ${fmt(alto)} °C (set ${fmt(sp)}, mínimo ${fmt(min)}, máximo ${fmt(max)})`;
}

export function lineaRangoNormal(setPoint, banda) {
  const min = banda?.min ?? 4;
  const max = banda?.max ?? 4;
  const sp = num(setPoint);
  if (sp == null) {
    return `Rango normal: ${negrita(fmt(min))} °C bajo el set y ${negrita(fmt(max))} °C sobre el set.`;
  }
  const bajo = Math.round((sp - min) * 10) / 10;
  const alto = Math.round((sp + max) * 10) / 10;
  return `Rango normal: ${negrita(fmt(bajo))} a ${negrita(fmt(alto))} °C (set ${negrita(fmt(sp))}, mínimo ${fmt(min)}, máximo ${fmt(max)}).`;
}

export function textoDetalle(e, username) {
  const u = e._flota?.ultimo_dato ?? e.ultimo_dato ?? {};
  const lineas = [
    `*${etiqueta(e)}*`,
    detalleLinea(e),
    `Última conexión: ${fechaCorta(e.ultima_actualizacion || e._flota?.ultima_actualizacion)}`,
    lineaRangoNormal(u.set_point, bandaNormal(e, username)),
    '',
    `Set ${negrita(fmt(u.set_point))} °C`,
    `Suministro ${negrita(fmt(u.temp_supply_1))} °C`,
    `Retorno ${negrita(fmt(u.return_air))} °C`,
    `Evaporador ${negrita(fmt(evaporadorValido(u.evaporation_coil)))} °C`,
  ];
  if (esTermokingOTunel(e.codigo)) {
    const energia = e._flota?.power_state_texto || (num(u.power_state) === 1 ? 'on' : num(u.power_state) === 0 ? 'off' : null);
    lineas.push(`Compresor ${negrita(fmt(u.compress_coil_1))} °C`);
    lineas.push(`Potencia ${negrita(fmt(u.power_kwh))} kWh${energia ? ` · energía ${negrita(energia)}` : ''}`);
  }
  lineas.push('', PIE_MENU);
  return lineas.join('\n');
}

function puntoDe(row) {
  const t = row.telemetry && typeof row.telemetry === 'object' ? row.telemetry : row;
  const ret = temperaturaCajaValida(t.return_air);
  const sup = temperaturaCajaValida(t.temp_supply_1);
  const retornoMalo = numeroLectura(t.return_air) != null && ret == null;
  return {
    at: t.capturedAt || row.created_at || row.fecha || row.captured_at || row.capturedAt,
    set: num(t.set_point),
    sup,
    ret,
    eva: evaporadorParaGrafica(t.evaporation_coil),
    power: num(t.power_state),
    enRango: rowEnRangoEffective({
      ...t,
      return_air: ret,
      temp_supply_1: sup,
      en_rango: retornoMalo ? null : t.en_rango,
    }),
  };
}

function anclaConexion(e) {
  const ms = parseTelemetryTimestamp(
    e?.ultima_actualizacion || e?._flota?.ultima_actualizacion || e?.ultimo_dato?.created_at || e?.ultimo_dato?.fecha
  );
  if (!Number.isFinite(ms)) return new Date();
  return new Date(ms);
}

function notaConexion(e, ancla) {
  const edadMin = (Date.now() - ancla.getTime()) / 60000;
  if (edadMin < 20) return null;
  const estado = String(e?.estado_conexion || e?._flota?.estado_conexion || 'wait').toUpperCase();
  return `Sin datos nuevos desde ${fechaCorta(ancla)}. El equipo está en *${estado}*. Esto es la última información real de esa conexión, no la hora de ahora.`;
}

function dedupeFilas(filas) {
  const vistas = new Set();
  const out = [];
  for (const row of filas) {
    const t = parseTelemetryTimestamp(row?.created_at ?? row?.fecha);
    const clave = Number.isFinite(t)
      ? String(t)
      : `${row?.set_point}|${row?.return_air}|${row?.temp_supply_1}|${row?.created_at || ''}`;
    if (vistas.has(clave)) continue;
    vistas.add(clave);
    out.push(row);
  }
  return out;
}

function dedupePuntos(puntos) {
  const out = [];
  for (const p of puntos) {
    const prev = out[out.length - 1];
    if (
      prev &&
      prev.set === p.set &&
      prev.sup === p.sup &&
      prev.ret === p.ret &&
      prev.eva === p.eva &&
      prev.power === p.power
    ) {
      continue;
    }
    out.push(p);
  }
  return out;
}

async function muestrasLocales(imei, horas, limit) {
  const params = [String(imei)];
  let sql = `SELECT captured_at, telemetry
     FROM dashboard_device_sample
     WHERE imei = $1 AND telemetry IS NOT NULL`;
  if (horas) {
    params.push(horas);
    sql += ` AND captured_at >= now() - ($2::text || ' hours')::interval`;
  }
  sql += ` ORDER BY captured_at DESC`;
  if (limit) {
    params.push(limit);
    sql += ` LIMIT $${params.length}`;
  }
  const r = await query(sql, params);
  return r.rows.map(puntoDe).filter((p) => p.at);
}

function puntosHistorico3h(equipo) {
  const datos = equipo?._flota?.historico_3h?.datos;
  if (!Array.isArray(datos)) return [];
  return datos.map((row) => puntoDe(row)).filter((p) => p.at);
}

/** Una muestra por ventana de 10 minutos, de la más reciente hacia atrás. */
export function puntosCada10Min(puntos, n = 20) {
  const orden = puntos
    .map((p) => ({ ...p, t: new Date(p.at).getTime() }))
    .filter((p) => Number.isFinite(p.t))
    .sort((a, b) => b.t - a.t);
  if (!orden.length) return [];
  const paso = 10 * 60 * 1000;
  const out = [];
  let limite = orden[0].t + 1;
  let i = 0;
  while (out.length < n && limite > orden[orden.length - 1].t - paso) {
    const desde = limite - paso;
    let elegido = null;
    while (i < orden.length && orden[i].t >= limite) i += 1;
    const inicio = i;
    while (i < orden.length && orden[i].t > desde) {
      if (!elegido) elegido = orden[i];
      i += 1;
    }
    if (elegido) out.push(elegido);
    else if (i === inicio && i < orden.length && orden[i].t <= desde) {
      /* ventana vacía: se sigue hacia atrás sin repetir la misma muestra */
    }
    if (i >= orden.length && !elegido) break;
    limite = desde;
  }
  return out;
}

function lineaMuestra(p) {
  return `${fechaCorta(p.at)}  set ${fmt(p.set)} · sum ${fmt(p.sup)} · ret ${fmt(p.ret)} · eva ${fmt(p.eva)}`;
}

export async function muestrasCada10Min(e) {
  const { filas, nota } = await filasHistorial(e, 12);
  let puntos = dedupePuntos(filas.map((row) => puntoDe(row)).filter((p) => p.at));
  if (puntos.length < 2) {
    const local = dedupePuntos(await muestrasLocales(e.imei, null, 400));
    if (local.length) puntos = local;
  }
  if (!puntos.length) puntos = dedupePuntos(puntosHistorico3h(e));
  const elegidos = puntosCada10Min(puntos, 20);
  return { puntos: elegidos, nota };
}

export async function textoMuestraAlerta(e) {
  const { puntos, nota } = await muestrasCada10Min(e);
  if (puntos.length < 2) return '';
  const reciente = puntos[0];
  const antiguo = puntos[puntos.length - 1];
  const aviso = nota ? `${nota}\n` : '';
  return `*${etiqueta(e)}* · ${puntos.length} datos, uno cada 10 min\n${aviso}Desde ${fechaCorta(antiguo.at)} hasta ${fechaCorta(reciente.at)}.\n${puntos.map(lineaMuestra).join('\n')}`;
}

export async function textoUltimos20(e, username) {
  const { puntos, nota } = await muestrasCada10Min(e);
  if (!puntos.length) {
    return `*${etiqueta(e)}*\nNo hay muestras guardadas de este equipo.\n\n${PIE_MENU}`;
  }
  const lineas = puntos.map(
    (p) =>
      `${fechaCorta(p.at)}\nset ${negrita(fmt(p.set))} · sum ${negrita(fmt(p.sup))} · ret ${negrita(fmt(p.ret))} · eva ${negrita(fmt(p.eva))}`
  );
  const reciente = puntos[0];
  const antiguo = puntos[puntos.length - 1];
  const aviso = nota ? `${nota}\n` : '';
  return `*${etiqueta(e)}* · últimos ${puntos.length}, uno cada 10 min\n${aviso}Desde ${fechaCorta(antiguo.at)} hasta ${fechaCorta(reciente.at)}.\n${lineaRangoNormal(reciente?.set, bandaNormal(e, username))}\n\n${lineas.join('\n')}\n\n${PIE_MENU}`;
}

const RANGOS_TABLA = {
  temp_supply_1: [-45, 50],
  return_air: [-45, 50],
  evaporation_coil: [-70, 99],
  ambient_air: [-45, 50],
  set_point: [-40, 50],
  compress_coil_1: [-45, 120],
  cargo_1_temp: [-30, 50],
  cargo_2_temp: [-30, 50],
  cargo_3_temp: [-30, 50],
  cargo_4_temp: [-30, 50],
  line_voltage: [0, 500],
  line_frequency: [0, 90],
  consumption_ph_1: [0, 19.9],
  consumption_ph_2: [0, 19.9],
  consumption_ph_3: [0, 19.9],
  relative_humidity: [20, 99],
};

const COLUMNAS_TABLA = [
  { key: 'hora', titulo: 'Hora', ancho: 96 },
  { key: 'temp_supply_1', titulo: 'Suministro', ancho: 82 },
  { key: 'return_air', titulo: 'Retorno', ancho: 72 },
  { key: 'evaporation_coil', titulo: 'Evaporador', ancho: 88 },
  { key: 'ambient_air', titulo: 'Exterior', ancho: 72 },
  { key: 'set_point', titulo: 'Set temp.', ancho: 76 },
];

const COLUMNAS_EXTRA = [
  { key: 'compress_coil_1', titulo: 'Compresor', ancho: 82 },
  { key: 'cargo_1_temp', titulo: 'USDA 1', ancho: 66 },
  { key: 'cargo_2_temp', titulo: 'USDA 2', ancho: 66 },
  { key: 'cargo_3_temp', titulo: 'USDA 3', ancho: 66 },
  { key: 'cargo_4_temp', titulo: 'USDA 4', ancho: 66 },
  { key: 'line_voltage', titulo: 'Voltaje', ancho: 66 },
  { key: 'line_frequency', titulo: 'Frecuencia', ancho: 82 },
  { key: 'consumption_ph_1', titulo: 'Fase 1', ancho: 60 },
  { key: 'consumption_ph_2', titulo: 'Fase 2', ancho: 60 },
  { key: 'consumption_ph_3', titulo: 'Fase 3', ancho: 60 },
  { key: 'relative_humidity', titulo: 'Humedad', ancho: 72 },
];

/** Fuera del rango de la tabla del sistema, o sin número, se muestra como -. */
export function celdaTablaAlerta(key, value) {
  const n = num(value);
  if (n == null) return '-';
  const rango = RANGOS_TABLA[key];
  if (!rango || n < rango[0] || n > rango[1]) return '-';
  if (key === 'relative_humidity' || key === 'line_voltage' || key === 'line_frequency') {
    return Number.isInteger(n) ? String(n) : n.toFixed(1);
  }
  return n.toFixed(1);
}

function tramaDe(row) {
  return row?.telemetry && typeof row.telemetry === 'object' ? row.telemetry : row || {};
}

function filaParaTabla(row) {
  const t = tramaDe(row);
  return {
    at: t.capturedAt || row?.created_at || row?.fecha || row?.captured_at || row?.capturedAt || t.created_at,
    temp_supply_1: t.temp_supply_1,
    return_air: t.return_air,
    evaporation_coil: t.evaporation_coil,
    ambient_air: t.ambient_air,
    set_point: t.set_point,
    compress_coil_1: t.compress_coil_1,
    cargo_1_temp: t.cargo_1_temp,
    cargo_2_temp: t.cargo_2_temp,
    cargo_3_temp: t.cargo_3_temp,
    cargo_4_temp: t.cargo_4_temp,
    line_voltage: t.line_voltage,
    line_frequency: t.line_frequency,
    consumption_ph_1: t.consumption_ph_1,
    consumption_ph_2: t.consumption_ph_2,
    consumption_ph_3: t.consumption_ph_3,
    relative_humidity: t.relative_humidity,
  };
}

function filaTieneLectura(fila) {
  return ['temp_supply_1', 'return_air', 'evaporation_coil', 'ambient_air', 'set_point'].some(
    (key) => celdaTablaAlerta(key, fila?.[key]) !== '—'
  );
}

/** Túnel y Thermoking llevan todas las columnas, con o sin lectura. StarCool solo las de temperatura. */
export function columnasDeTabla(codigo) {
  return esTermokingOTunel(codigo) ? [...COLUMNAS_TABLA, ...COLUMNAS_EXTRA] : [...COLUMNAS_TABLA];
}

function horaTabla(iso) {
  const s = fechaCorta(iso);
  if (!s || s === '—') return '—';
  return `${s.slice(8, 10)}/${s.slice(5, 7)} ${s.slice(11, 16)}`;
}

function svgTablaDatos(filas, columnas, titulo, subtitulo) {
  const anchos = columnas.map((c) => c.ancho);
  const W = 24 + anchos.reduce((a, b) => a + b, 0);
  const rowH = 22;
  const headH = 28;
  const top = 58;
  const H = top + headH + filas.length * rowH + 14;
  const xs = [];
  let x = 12;
  for (const ancho of anchos) {
    xs.push(x);
    x += ancho;
  }
  const cabezas = columnas
    .map((col, i) => {
      return `<rect x="${xs[i]}" y="${top}" width="${col.ancho}" height="${headH}" fill="#0f172a"/>
        <text x="${xs[i] + col.ancho / 2}" y="${top + 18}" font-size="11" font-weight="700" fill="#ffffff" text-anchor="middle">${escapeXml(col.titulo)}</text>`;
    })
    .join('');
  const cuerpo = filas
    .map((fila, r) => {
      const y = top + headH + r * rowH;
      const fondo = r % 2 === 0 ? '#ffffff' : '#f1f5f9';
      return columnas
        .map((col, i) => {
          const valor = col.key === 'hora' ? horaTabla(fila.at) : celdaTablaAlerta(col.key, fila[col.key]);
          const color = valor === '—' ? '#94a3b8' : '#111827';
          return `<rect x="${xs[i]}" y="${y}" width="${col.ancho}" height="${rowH}" fill="${fondo}" stroke="#e2e8f0"/>
            <text x="${xs[i] + col.ancho / 2}" y="${y + 15}" font-size="11" fill="${color}" text-anchor="middle">${escapeXml(valor)}</text>`;
        })
        .join('');
    })
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="#ffffff"/>
  <text x="12" y="22" font-size="15" font-weight="700" fill="#111827">${escapeXml(titulo)}</text>
  <text x="12" y="42" font-size="12" fill="#334155">${escapeXml(subtitulo)}</text>
  ${cabezas}
  ${cuerpo}
</svg>`;
}

/** Arma la tabla sin consultar la base. 20 lecturas, una cada 10 minutos, del historial que exista. */
export function armarTablaAlerta(filas, codigo, nombre) {
  const validas = filas.filter(filaTieneLectura);
  const elegidos = puntosCada10Min(validas.length ? validas : filas, 20);
  if (!elegidos.length) return null;
  const columnas = columnasDeTabla(codigo);
  const desde = fechaCorta(elegidos[elegidos.length - 1].at);
  const hasta = fechaCorta(elegidos[0].at);
  const subtitulo = `Del ${desde} al ${hasta}`;
  const svg = svgTablaDatos(elegidos, columnas, `Datos del equipo · ${nombre}`, subtitulo);
  const texto = `Datos del equipo *${nombre}*.`;
  return { svg, texto, columnas, desde, hasta, filas: elegidos };
}

/**
 * Foto de 20 datos, uno cada 10 minutos, de las lecturas guardadas.
 * En alertas de grupo solo se envía si está fuera de rango (no en apagado).
 */
export async function imagenDatosRelevantes(e) {
  const { filas } = await filasHistorial(e, 12);
  const puntos = filas.map(filaParaTabla).filter((p) => p.at);
  const tabla = armarTablaAlerta(puntos, e.codigo, etiqueta(e));
  if (!tabla) return null;
  const png = await pngDeSvg(tabla.svg, Math.min(1400, 24 + tabla.columnas.reduce((a, c) => a + c.ancho, 0)));
  return {
    media: {
      mimetype: 'image/png',
      base64: png.toString('base64'),
      filename: `datos_${e.imei || 'equipo'}.png`,
    },
    texto: tabla.texto,
  };
}

function etiquetasDeRetorno(puntos, x, y, tope) {
  const con = puntos.filter((p) => p.ret != null && Number.isFinite(p.t));
  if (!con.length) return '';
  const picos = [];
  for (let i = 1; i < con.length - 1; i += 1) {
    const v = con[i].ret;
    const prev = con[i - 1].ret;
    const next = con[i + 1].ret;
    if (v >= prev && v >= next && v > (prev + next) / 2 + 0.4) picos.push(con[i]);
  }
  const paso = Math.max(1, Math.ceil(con.length / 8));
  const base = con.filter((_, i) => i % paso === 0 || i === con.length - 1);
  const elegidos = [];
  for (const p of [...picos, ...base]) {
    const px = x(p.t);
    if (elegidos.some((e) => Math.abs(x(e.t) - px) < 56)) continue;
    elegidos.push(p);
    if (elegidos.length >= 10) break;
  }
  return elegidos
    .map((p) => {
      const px = x(p.t).toFixed(1);
      const py = Math.max(y(p.ret) - 8, tope + 14).toFixed(1);
      return `<text x="${px}" y="${py}" font-size="11" font-weight="700" fill="#E53935" text-anchor="middle">${Number(p.ret).toFixed(1)}°C</text>`;
    })
    .join('');
}

function escapeXml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function pathDe(puntos, key, x, y) {
  let d = '';
  let abierto = false;
  for (const p of puntos) {
    const v = p[key];
    if (v == null) {
      abierto = false;
      continue;
    }
    d += `${abierto ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(v).toFixed(1)} `;
    abierto = true;
  }
  return d.trim();
}

function pathBanda(puntos, margen, x, y) {
  let d = '';
  let abierto = false;
  for (const p of puntos) {
    if (p.set == null || !Number.isFinite(p.t)) {
      abierto = false;
      continue;
    }
    d += `${abierto ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.set + margen).toFixed(1)} `;
    abierto = true;
  }
  return d.trim();
}

function marcaRecuperacion(marcaMs, x, minT, maxT, techo, piso) {
  if (!Number.isFinite(marcaMs)) return '';
  let t = marcaMs;
  if (t > maxT && t - maxT <= 30 * 60 * 1000) t = maxT;
  if (t < minT || t > maxT) return '';
  const xx = x(t).toFixed(1);
  return (
    `<line x1="${xx}" y1="${techo}" x2="${xx}" y2="${piso}" stroke="#2563eb" stroke-width="2.5"/>` +
    `<text x="${xx}" y="${techo + 14}" font-size="11" font-weight="700" fill="#2563eb" text-anchor="middle">Volvió</text>`
  );
}

function selloVuelta(leyenda, izquierda, techo, derecha, piso) {
  const texto = String(leyenda || '').trim();
  if (!texto) return '';
  const ancho = derecha - izquierda;
  const alto = piso - techo;
  const cx = izquierda + ancho / 2;
  const cy = techo + alto / 2;
  return (
    `<rect x="${izquierda.toFixed(1)}" y="${techo.toFixed(1)}" width="${ancho.toFixed(1)}" height="${alto.toFixed(1)}" fill="#2563eb" fill-opacity="0.14"/>` +
    `<rect x="${izquierda.toFixed(1)}" y="${(cy - 42).toFixed(1)}" width="${ancho.toFixed(1)}" height="84" fill="#ffffff" fill-opacity="0.88"/>` +
    `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" font-family="DejaVu Sans" font-size="46" font-weight="700" fill="#1d4ed8" text-anchor="middle" dominant-baseline="middle" textLength="${(ancho * 0.94).toFixed(1)}" lengthAdjust="spacingAndGlyphs">${escapeXml(texto)}</text>`
  );
}

function svgGrafica(puntos, titulo, tramos = [], sombra, banda = null, marcaMs = null, sello = null) {
  const W = 820;
  const H = 500;
  const L = 52;
  const R = 16;
  const T = 56;
  const B = 62;
  const bajo = banda ? puntos.map((p) => (p.set == null ? null : p.set - banda.bajo)) : [];
  const alto = banda ? puntos.map((p) => (p.set == null ? null : p.set + banda.alto)) : [];
  const vals = puntos.flatMap((p, i) => [p.set, p.sup, p.ret, p.eva, bajo[i], alto[i]].filter((v) => v != null));
  if (!vals.length) return null;
  let minY = Math.min(...vals);
  let maxY = Math.max(...vals);
  if (minY === maxY) {
    minY -= 1;
    maxY += 1;
  }
  const pad = (maxY - minY) * 0.12;
  minY -= pad;
  maxY += pad;
  const minT = puntos[0].t;
  const maxT = puntos[puntos.length - 1].t || minT + 1;
  const x = (t) => L + ((t - minT) / (maxT - minT || 1)) * (W - L - R);
  const y = (v) => T + ((maxY - v) / (maxY - minY || 1)) * (H - T - B);
  const series = [
    ['set', '#FDD835', 'Set Temp', 2.5],
    ['eva', '#9E9E9E', 'Evaporador', 2],
    ['sup', '#1B5E20', 'Suministro', 2],
    ['ret', '#E53935', 'Retorno', 2],
  ];
  const grid = [];
  for (let i = 0; i <= 4; i++) {
    const v = minY + ((maxY - minY) * i) / 4;
    const yy = y(v);
    grid.push(
      `<line x1="${L}" y1="${yy.toFixed(1)}" x2="${W - R}" y2="${yy.toFixed(1)}" stroke="#e5e7eb"/>` +
        `<text x="${L - 6}" y="${(yy + 3).toFixed(1)}" font-size="11" text-anchor="end" fill="#666">${v.toFixed(0)}</text>`
    );
  }
  const marcas = marcasEjeFechas(minT, maxT, 16);
  const lineasHora = svgLineasHoras(marcas, x, T, H - B);
  const sombras = svgSombra(tramos, x, T, H - T - B, sombra);
  const lineaBajo = banda ? pathBanda(puntos, -Number(banda.bajo), x, y) : '';
  const lineaAlto = banda ? pathBanda(puntos, Number(banda.alto), x, y) : '';
  const bandas = [lineaBajo, lineaAlto]
    .filter(Boolean)
    .map(
      (d) =>
        `<path d="${d}" fill="none" stroke="#64748b" stroke-width="1.4" stroke-dasharray="7 5"/>`
    )
    .join('');
  const ejes = svgEtiquetasEje(marcas, x, H - B, escapeXml);
  const paths = series
    .map(([key, color, , ancho]) => {
      const d = pathDe(puntos, key, x, y);
      return d ? `<path d="${d}" fill="none" stroke="${color}" stroke-width="${ancho}"/>` : '';
    })
    .join('');
  const etiquetasRetorno = etiquetasDeRetorno(puntos, x, y, T);
  const leyendaOrden = [
    ['sup', '#1B5E20', 'Suministro'],
    ['ret', '#E53935', 'Retorno'],
    ['eva', '#9E9E9E', 'Evaporador'],
    ['set', '#FDD835', 'Set Temp'],
  ];
  const leyenda = leyendaOrden
    .map(
      ([, color, nombre], i) =>
        `<line x1="${L + i * 175}" y1="34" x2="${L + 22 + i * 175}" y2="34" stroke="${color}" stroke-width="3"/>` +
        `<text x="${L + 28 + i * 175}" y="38" font-size="12" fill="#333">${nombre}</text>`
    )
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="#ffffff"/>
  <text x="${W / 2}" y="20" font-size="15" text-anchor="middle" fill="#111">${escapeXml(titulo)}</text>
  ${leyenda}
  ${grid.join('')}
  ${lineasHora}
  ${sombras}
  ${bandas}
  <line x1="${L}" y1="${T}" x2="${L}" y2="${H - B}" stroke="#999"/>
  <line x1="${L}" y1="${H - B}" x2="${W - R}" y2="${H - B}" stroke="#999"/>
  ${paths}
  ${etiquetasRetorno}
  ${sello ? '' : marcaRecuperacion(marcaMs, x, minT, maxT, T, H - B)}
  ${ejes}
  ${selloVuelta(sello, L, T, W - R, H - B)}
</svg>`;
}

function fuentesDejaVu() {
  const regular = [
    path.join(__dirname, '../../assets/fonts/DejaVuSans.ttf'),
    '/usr/share/fonts/dejavu/DejaVuSans.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
  ];
  const bold = [
    path.join(__dirname, '../../assets/fonts/DejaVuSans-Bold.ttf'),
    '/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  ];
  const files = [];
  const a = regular.find((p) => fs.existsSync(p));
  const b = bold.find((p) => fs.existsSync(p));
  if (a) files.push(a);
  if (b) files.push(b);
  return files;
}

async function pngDeSvg(svg, ancho = 820) {
  const { Resvg } = await import('@resvg/resvg-js');
  const fontFiles = fuentesDejaVu();
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: ancho },
    background: 'white',
    font: {
      loadSystemFonts: fontFiles.length === 0,
      fontFiles,
      defaultFontFamily: 'DejaVu Sans',
      sansSerifFamily: 'DejaVu Sans',
      serifFamily: 'DejaVu Sans',
      monospaceFamily: 'DejaVu Sans',
    },
  });
  return Buffer.from(resvg.render().asPng());
}

function adelgazar(puntos, tope = 80) {
  if (puntos.length <= tope) return puntos;
  const paso = Math.ceil(puntos.length / tope);
  const out = puntos.filter((_, i) => i % paso === 0);
  const ultimo = puntos[puntos.length - 1];
  if (out[out.length - 1] !== ultimo) out.push(ultimo);
  return out;
}

export async function graficaHoras(e, horas, opts = {}) {
  const { filas, origen, nota } = await filasHistorial(e, horas, { ancla: opts.ancla });
  let puntos = dedupePuntos(filas.map((row) => puntoDe(row)).filter((p) => p.at));
  let fuente = origen;
  if (puntos.length < 2) {
    const local = dedupePuntos(await muestrasLocales(e.imei, null, 400));
    const pedida = opts.ancla ? new Date(opts.ancla).getTime() : NaN;
    const ancla = Number.isFinite(pedida) ? pedida : anclaConexion(e).getTime();
    const desde = ancla - horas * 3600000;
    const enVentana = local.filter((p) => {
      const t = new Date(p.at).getTime();
      return t >= desde - 60000 && t <= ancla + 60000;
    });
    if (enVentana.length >= 2) {
      puntos = enVentana;
      fuente = 'muestras guardadas';
    } else if (horas === 3 && puntosHistorico3h(e).length >= 2) {
      puntos = dedupePuntos(puntosHistorico3h(e));
      fuente = 'historial de 3 h guardado';
    }
  }
  const aviso = nota ? `${nota}\n` : '';
  if (puntos.length < 2) {
    return {
      texto: `*${etiqueta(e)}*\n${aviso}No hay suficientes datos distintos en las ${horas} h anteriores a su última conexión para graficar.\n\n${PIE_MENU}`,
    };
  }
  const conTiempo = puntos
    .map((p) => ({ ...p, t: new Date(p.at).getTime() }))
    .filter((p) => !Number.isNaN(p.t))
    .sort((a, b) => a.t - b.t);
  const esDoceHoras = Number(horas) >= 12;
  let tramos = tramosCondicion(
    conTiempo.map((p) => ({
      t: p.t,
      apagado: p.power === 0,
      fuera: p.power !== 0 && p.enRango === false,
    })),
    conTiempo[conTiempo.length - 1].t,
    esDoceHoras ? 90 * 60 * 1000 : 0
  );
  if (opts.episodio?.desde) {
    const inicio = new Date(opts.episodio.desde).getTime();
    const t0 = conTiempo[0].t;
    const t1 = conTiempo[conTiempo.length - 1].t;
    if (Number.isFinite(inicio) && t1 - Math.max(inicio, t0) > 90 * 60 * 1000) {
      const desde = Math.max(inicio, t0);
      const tipo = opts.episodio.tipo === 'apagado' ? 'apagado' : 'fuera';
      tramos = tramos.filter((t) => t.hasta <= desde || t.desde >= t1);
      tramos.push({ tipo, desde, hasta: t1 });
    }
  }
  const bandaCfg = bandaNormal(e, null);
  const marca = opts.recuperacion ? new Date(opts.recuperacion).getTime() : null;
  const svg = svgGrafica(
    adelgazar(conTiempo),
    opts.titulo || `${etiqueta(e)} · ${horas} h`,
    tramos,
    esDoceHoras ? { suave: true, opacidad: 0.4 } : undefined,
    { bajo: Number(bandaCfg?.min ?? 4), alto: Number(bandaCfg?.max ?? 4) },
    marca,
    opts.leyenda || null
  );
  if (!svg) {
    return { texto: `*${etiqueta(e)}*\nLas muestras no traen temperaturas.\n\n${PIE_MENU}` };
  }
  const png = await pngDeSvg(svg);
  const desde = fechaCorta(conTiempo[0].at);
  const hasta = fechaCorta(conTiempo[conTiempo.length - 1].at);
  return {
    media: {
      mimetype: 'image/png',
      base64: png.toString('base64'),
      filename: `ztrack_${horas}h_${e.imei}.png`,
    },
    texto: `Gráfica ${horas} h de su conexión · ${etiqueta(e)}\n${aviso}${desde} a ${hasta} (${fuente}, ${conTiempo.length} muestras)\n${PIE_MENU}`,
  };
}

const COLUMNAS = {
  temp_supply_1: ['Suministro °C', '°C'],
  temp_supply_2: ['Suministro 2 °C', '°C'],
  return_air: ['Retorno °C', '°C'],
  evaporation_coil: ['Evaporador °C', '°C'],
  condensation_coil: ['Condensador °C', '°C'],
  compress_coil_1: ['Compresor °C', '°C'],
  ambient_air: ['Exterior °C', '°C'],
  cargo_1_temp: ['USDA 1 °C', '°C'],
  cargo_2_temp: ['USDA 2 °C', '°C'],
  cargo_3_temp: ['USDA 3 °C', '°C'],
  cargo_4_temp: ['USDA 4 °C', '°C'],
  relative_humidity: ['Humedad %', '%'],
  avl: ['AVL cfm', 'cfm'],
  line_voltage: ['Voltaje V', 'V'],
  line_frequency: ['Frecuencia Hz', 'Hz'],
  consumption_ph_1: ['Fase 1 A', 'A'],
  consumption_ph_2: ['Fase 2 A', 'A'],
  consumption_ph_3: ['Fase 3 A', 'A'],
  set_point: ['Set °C', '°C'],
  capacity_load: ['Potencia compresor %', '%'],
  power_state: ['Energía', ''],
  power_kwh: ['Potencia kWh', 'kWh'],
  co2_reading: ['CO2', ''],
  ethylene: ['Etileno', ''],
  controlling_mode: ['Modo control', ''],
  alarm_present: ['Alarmas', ''],
};

const TABLA_DEFECTO = [
  'temp_supply_1',
  'return_air',
  'evaporation_coil',
  'set_point',
  'compress_coil_1',
  'ambient_air',
  'cargo_1_temp',
  'cargo_2_temp',
  'cargo_3_temp',
  'cargo_4_temp',
  'line_voltage',
  'line_frequency',
  'consumption_ph_1',
  'consumption_ph_2',
  'consumption_ph_3',
  'relative_humidity',
  'power_state',
];

function columnasDe(e, username) {
  const prefs = username ? getHistorialVistaPrefs(username, e.imei) : null;
  const keys = Array.isArray(prefs?.tableKeys) && prefs.tableKeys.length ? prefs.tableKeys : TABLA_DEFECTO;
  return [...new Set(keys.map(String))];
}

const USDA = new Set(['cargo_1_temp', 'cargo_2_temp', 'cargo_3_temp', 'cargo_4_temp']);
const CERO_SIN_LECTURA_STARCOOL = new Set([
  'line_voltage',
  'consumption_ph_1',
  'consumption_ph_2',
  'consumption_ph_3',
  'relative_humidity',
]);

function esStarcool(codigo) {
  const c = String(codigo || '').toUpperCase();
  return c === 'STARCOOL' || c === 'STARCOOL2';
}

/** USDA menor a −30 °C y evaporador mayor a 99 °C no se muestran. En StarCool, 0 en voltaje, fases y humedad es el valor por defecto, no una medición. */
export function lecturaVisible(key, value, codigo) {
  const n = num(value);
  if (n == null) return value == null || value === '' ? '' : String(value);
  if (USDA.has(key) && (usdaValido(n) == null || n > 40)) return '';
  if (key === 'evaporation_coil' && evaporadorValido(n) == null) return '';
  if (esStarcool(codigo) && CERO_SIN_LECTURA_STARCOOL.has(key) && n === 0) return 'NA';
  return fmt(n);
}

function valorColumna(row, key, codigo) {
  if (key === 'power_state') {
    const n = num(row?.power_state);
    if (n === 1) return 'encendido';
    if (n === 0) return 'apagado';
    return '';
  }
  return lecturaVisible(key, row?.[key], codigo);
}

function nombreArchivo(e) {
  const base = String(e.nombre || `equipo_${e.imei}`)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 48);
  return `${base || 'equipo'}_12h.csv`;
}

function celdaCsv(v) {
  const s = v == null ? '' : String(v);
  if (/[;"\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function numCsv(v) {
  const n = num(v);
  if (n == null) return '';
  return String(n).replace('.', ',');
}

function valorCsv(row, key, codigo) {
  if (key === 'power_state') return valorColumna(row, key);
  const visible = lecturaVisible(key, row?.[key], codigo);
  if (visible === '' || visible === 'NA' || visible === 'dato erróneo') return visible;
  const n = num(row?.[key]);
  return n == null ? visible : numCsv(n);
}

function filaMasNueva(filas) {
  let mejor = null;
  let ts = -Infinity;
  for (const row of filas) {
    const t = parseTelemetryTimestamp(row.created_at ?? row.fecha);
    if (!Number.isFinite(t) || t < ts) continue;
    ts = t;
    mejor = row;
  }
  return mejor;
}

export async function textoUltimoDato(e, username) {
  const { filas, origen, nota } = await filasHistorial(e, 6);
  const row = filaMasNueva(filas);
  const local = e._flota?.ultimo_dato ?? e.ultimo_dato ?? null;
  const trama = row || local;
  if (!trama) {
    return `*${etiqueta(e)}*\n${nota ? `${nota}\n` : ''}No hay una trama de su última conexión.\n\n${PIE_MENU}`;
  }
  const keys = columnasDe(e, username);
  const lineas = [
    `*${etiqueta(e)}* · último dato`,
    nota,
    detalleLinea(e),
    `Hora de la trama: ${fechaCorta(trama.created_at ?? trama.fecha ?? e.ultima_actualizacion)}`,
    origen && row ? `Fuente: ${origen}` : 'Fuente: última trama del sistema',
    lineaRangoNormal(trama.set_point, bandaNormal(e, username)),
    '',
  ].filter((linea) => linea != null && linea !== '');
  let conValor = false;
  for (const k of keys) {
    const valor = valorColumna(trama, k, e.codigo);
    if (!valor) continue;
    conValor = true;
    lineas.push(`${COLUMNAS[k]?.[0] || k}: ${negrita(valor)}`);
  }
  if (!conValor) lineas.push('La trama no trae temperaturas.');
  lineas.push('', PIE_MENU);
  return lineas.join('\n');
}

export async function filasHistorial(e, horas, opts = {}) {
  const pedida = opts.ancla ? new Date(opts.ancla) : null;
  const ancla = pedida && !Number.isNaN(pedida.getTime()) ? pedida : anclaConexion(e);
  const nota = notaConexion(e, ancla);
  try {
    const local = await lecturasParaAlerta({
      codigo: e.codigo,
      imei: e.imei,
      horas,
      ancla,
    });
    const datos = dedupeFilas(Array.isArray(local?.datos) ? local.datos : []);
    if (datos.length) return { filas: datos, origen: 'lecturas guardadas', ancla, nota };
  } catch (err) {
    console.warn('[wa] lecturas', e.imei, err.message);
  }
  const local = dedupePuntos([...(await muestrasLocales(e.imei, null, 400))].reverse());
  const hasta = ancla.getTime();
  const desde = hasta - horas * 3600000;
  const enVentana = local.filter((p) => {
    const t = new Date(p.at).getTime();
    return Number.isFinite(t) && t >= desde - 60000 && t <= hasta + 60000;
  });
  const elegidos = enVentana.length ? enVentana : local.slice(-1);
  const filas = elegidos.map((p) => ({
    created_at: p.at,
    set_point: p.set,
    temp_supply_1: p.sup,
    return_air: p.ret,
    evaporation_coil: p.eva,
    power_state: p.power,
  }));
  return { filas, origen: filas.length ? 'muestras guardadas' : 'sin datos', ancla, nota };
}

export async function excel12h(e, username) {
  const { filas, origen, nota } = await filasHistorial(e, 12);
  if (!filas.length) {
    return {
      texto: `*${etiqueta(e)}*\nNo hay datos de las últimas 12 h para el archivo.\n\n${PIE_MENU}`,
    };
  }
  const keys = columnasDe(e, username);
  const horas = filas.map((row) => fechaCorta(row.created_at ?? row.fecha)).filter((h) => h && h !== '—');
  const desde = horas.length ? horas.reduce((a, b) => (a < b ? a : b)) : '—';
  const hasta = horas.length ? horas.reduce((a, b) => (a > b ? a : b)) : '—';
  const setRef = filas.reduce((sp, row) => (num(row.set_point) != null ? row.set_point : sp), null);
  const banda = bandaNormal(e, username);
  const encabezado = ['Hora (GMT-5)', ...keys.map((k) => COLUMNAS[k]?.[0] || k)];
  const filasCsv = [
    ['Equipo', etiqueta(e)],
    ['Marca', marcaDe(e.codigo) || ''],
    ['IMEI', e.imei],
    ['Celular', e.celular || ''],
    ['Ventana', '12 horas anteriores a la última conexión'],
    ['Desde', desde],
    ['Hasta', hasta],
    ['Rango normal', textoBanda(setRef, banda)],
    ['Registros', String(filas.length)],
    ['Origen', origen],
    [],
    encabezado,
    ...filas.map((row) => [
      fechaCorta(row.created_at ?? row.fecha),
      ...keys.map((k) => valorCsv(row, k, e.codigo)),
    ]),
  ];
  const cuerpo = `\uFEFFsep=;\n${filasCsv.map((fila) => fila.map(celdaCsv).join(';')).join('\n')}\n`;
  return {
    media: {
      mimetype: 'text/csv',
      base64: Buffer.from(cuerpo, 'utf8').toString('base64'),
      filename: nombreArchivo(e),
      documento: true,
    },
    texto: `CSV 12 h de su conexión · ${etiqueta(e)}\n${nota ? `${nota}\n` : ''}${desde} a ${hasta} · ${filas.length} registros (${origen}).\n${lineaRangoNormal(setRef, banda)}\n${PIE_MENU}`,
  };
}
