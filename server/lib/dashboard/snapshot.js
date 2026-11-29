import {
  fetchSourcesDetailed,
  fetchOneSource,
  telemetrySourceAt,
  listTelemetrySources,
  deviceRowKey,
} from '../telemetry.js';
import { recordLinkProbes } from './linkHealth.js';
import { upsertKnownDevices } from './deviceRegistry.js';
import { ensureDashboardSchema } from '../db.js';
import {
  countCurrentDevices,
  getSyncState,
  loadCurrentDispositivos,
  markSourceDevicesAbsent,
  saveSyncState,
  upsertCurrentDevices,
} from './fleetStore.js';
import {
  getDeviceAlertConfigMap,
} from '../deviceAlertConfigRepository.js';
import { isEquipoApagado, isEquipoEncendido, defrostActivoEfectivo } from '../powerState.js';
import { effectiveEnRangoFromDispositivo } from '../historicalTelemetry.js';
import {
  saveSnapshotTransaction,
  pruneDashboardHistory,
} from './repository.js';
import { resolveUserEffectiveImeis } from '../gruposEquiposRepository.js';
import { dispositivoPermitido, imeisDuplicadosEn } from '../asignacionEquipo.js';
import { pickTelemetryFromDispositivo } from '../senal/telemetry.js';
import { registrarEventosMonitoreoEnBackground } from '../monitoreo/ciclo.js';
import { guardarLecturasDeFlotaEnBackground } from '../lecturas/recientes.js';

function conexionOf(d) {
  if (d?.ausente_api === true) return 'historial';
  const s = String(d.estado_conexion ?? '').toLowerCase();
  if (s === 'online' || s === 'wait' || s === 'offline' || s === 'historial') return s;
  return 'offline';
}

function rangoOptsFromConfig(cfg) {
  if (!cfg?.useRangoPersonalizado) return null;
  return {
    useRangoPersonalizado: true,
    margenInferior: cfg.margenInferior ?? 0.5,
    margenSuperior: cfg.margenSuperior ?? 0.5,
  };
}

function evaluarRangoEstado(dispositivo, rangoOpts) {
  if (isEquipoApagado(dispositivo) === true) return 'apagado';
  if (isEquipoEncendido(dispositivo) !== true) return 'indeterminado';
  const enRango = effectiveEnRangoFromDispositivo(dispositivo, rangoOpts);
  if (enRango === true) return 'normal';
  if (enRango === false) return 'fuera';
  if (dispositivo.en_rango === true) return 'normal';
  if (dispositivo.en_rango === false) return 'fuera';
  return 'indeterminado';
}

function emptyByCodigoBucket() {
  return {
    total: 0,
    online: 0,
    wait: 0,
    offline: 0,
    historial: 0,
    en_rango: 0,
    fuera_rango: 0,
    apagado: 0,
    indeterminado: 0,
  };
}

/**
 * Cuenta KPIs de una lista de dispositivos (misma lógica que listado/dashboard).
 */
export function computeFleetCounts(dispositivos, configMap = null) {
  const map = configMap ?? getDeviceAlertConfigMap();
  const counts = {
    total: 0,
    online: 0,
    wait: 0,
    offline: 0,
    historial: 0,
    power_on: 0,
    power_off: 0,
    en_defrost: 0,
    en_rango: 0,
    fuera_rango: 0,
    apagado: 0,
    indeterminado: 0,
  };
  const by_codigo = {};
  const samples = [];
  const captured_at = new Date().toISOString();

  for (const d of dispositivos) {
    const rowKey = deviceRowKey(d);
    const rangoOpts = rangoOptsFromConfig(map[rowKey]);
    const conexion = conexionOf(d);
    const rango = evaluarRangoEstado(d, rangoOpts);
    const power =
      d.power_state_texto === 'on' || d.power_state_texto === 'off'
        ? d.power_state_texto
        : null;
    const defrost = defrostActivoEfectivo(d);

    counts.total++;
    counts[conexion]++;
    const codigo = d.codigo ? String(d.codigo).toUpperCase() : 'OTRO';
    if (!by_codigo[codigo]) by_codigo[codigo] = emptyByCodigoBucket();
    const bc = by_codigo[codigo];
    bc.total++;
    bc[conexion]++;

    if (conexion === 'historial') continue;

    if (power === 'on') counts.power_on++;
    else if (power === 'off') counts.power_off++;
    if (defrost) counts.en_defrost++;
    if (rango === 'normal') counts.en_rango++;
    else if (rango === 'fuera') counts.fuera_rango++;
    else if (rango === 'apagado') counts.apagado++;
    else counts.indeterminado++;

    if (rango === 'normal') bc.en_rango++;
    else if (rango === 'fuera') bc.fuera_rango++;
    else if (rango === 'apagado') bc.apagado++;
    else bc.indeterminado++;

    samples.push({
      captured_at,
      imei: d.imei,
      codigo: d.codigo ?? null,
      row_key: rowKey,
      estado_conexion: conexion,
      power_state: power,
      rango_estado: rango,
      en_defrost: defrost,
      telemetry: pickTelemetryFromDispositivo(d, d.ultima_actualizacion || captured_at),
    });
  }

  const knownRango = counts.en_rango + counts.fuera_rango;
  const activos = counts.total - counts.historial;
  const pct_online =
    activos > 0 ? Math.round((1000 * counts.online) / activos) / 10 : 0;
  const pct_en_rango =
    knownRango > 0
      ? Math.round((1000 * counts.en_rango) / knownRango) / 10
      : null;

  return {
    fleet: {
      captured_at,
      ...counts,
      pct_online,
      pct_en_rango,
      by_codigo,
    },
    samples,
    dispositivos,
  };
}

export function filterDispositivosForUser(dispositivos, user) {
  if (!user || user.superUser === true || user.category === 'superadmin') {
    return dispositivos;
  }
  if (user.deviceAccess?.includes('all')) {
    return dispositivos;
  }
  const allowedList = resolveUserEffectiveImeis(user);
  if (allowedList == null) return dispositivos;
  const allowed = allowedList.map(String);
  const duplicados = imeisDuplicadosEn(dispositivos);
  const codigos = Array.isArray(user.allowedCodigos)
    ? new Set(user.allowedCodigos.map((c) => String(c).toUpperCase()))
    : null;
  return dispositivos.filter((d) => {
    if (!dispositivoPermitido(d, allowed, duplicados)) return false;
    if (codigos && codigos.size > 0) {
      const code = d.codigo ? String(d.codigo).toUpperCase() : '';
      if (!codigos.has(code)) return false;
    }
    return true;
  });
}

function linkSummary(link) {
  return {
    codigo: link.codigo,
    url: link.url,
    ok: link.ok,
    latencyMs: link.latencyMs ?? null,
    error: link.error ?? null,
    deviceCount: link.dispositivos?.length ?? 0,
    resumen: link.resumen ?? null,
  };
}

async function resumenesDeEnlaces(links, { conservarPrevios }) {
  const summaries = links.map(linkSummary);
  if (!conservarPrevios) return summaries;
  const previo = await getSyncState().catch(() => null);
  const anteriores = Array.isArray(previo?.detail?.links) ? previo.detail.links : [];
  const porCodigo = new Map(anteriores.map((link) => [link.codigo, link]));
  for (const summary of summaries) porCodigo.set(summary.codigo, summary);
  const orden = listTelemetrySources().map((source) => source.codigo);
  return orden.map((codigo) => porCodigo.get(codigo)).filter(Boolean);
}

/**
 * Guarda lo que respondieron los orígenes consultados.
 * Un origen lento o caído no borra sus equipos: se conserva el último payload.
 * Una respuesta vacía tampoco marca ausencias.
 */
async function persistirEnlaces(links, { trigger, startedAt, guardarFlota, conservarPrevios }) {
  const seenAt = new Date().toISOString();

  for (const link of links) {
    if (!link.ok) continue;
    const list = Array.isArray(link.dispositivos) ? link.dispositivos : [];
    if (list.length === 0) continue;
    await upsertCurrentDevices(list, seenAt);
    await markSourceDevicesAbsent(
      link.codigo,
      list.map((d) => deviceRowKey(d)),
      seenAt
    );
  }

  try {
    await recordLinkProbes(links);
  } catch (e) {
    console.warn('[dashboard] sondas:', e.message);
  }

  const frescos = links.flatMap((link) => (link.ok ? link.dispositivos ?? [] : []));
  if (frescos.length > 0) {
    registrarEventosMonitoreoEnBackground(frescos);
    guardarLecturasDeFlotaEnBackground(frescos);
    try {
      await upsertKnownDevices(frescos);
    } catch (e) {
      console.warn('[dashboard] equipos conocidos:', e.message);
    }
  }

  const stored = await loadCurrentDispositivos();
  let saved = null;
  let fleetCounts = null;
  if (guardarFlota && stored.length > 0) {
    const { fleet, samples } = computeFleetCounts(stored);
    fleetCounts = fleet;
    saved = await saveSnapshotTransaction(fleet, samples);
    try {
      await pruneDashboardHistory();
    } catch (e) {
      console.warn('[dashboard] prune:', e.message);
    }
  }

  const counts = await countCurrentDevices();
  const summaries = await resumenesDeEnlaces(links, { conservarPrevios });
  const anyOk = summaries.some((l) => l.ok && l.deviceCount > 0);
  const detail = {
    links: summaries,
    ...counts,
    snapshotId: saved?.id ?? null,
  };
  const finishedAt = new Date().toISOString();
  const error = anyOk || stored.length > 0 ? null : 'Ningún origen devolvió equipos';
  await saveSyncState({
    started_at: startedAt,
    finished_at: finishedAt,
    trigger,
    ok: error == null,
    error,
    detail,
  });

  return {
    id: saved?.id ?? null,
    captured_at: saved?.captured_at ?? finishedAt,
    total: fleetCounts?.total ?? counts.total,
    online: fleetCounts?.online ?? 0,
    wait: fleetCounts?.wait ?? 0,
    offline: fleetCounts?.offline ?? 0,
    en_rango: fleetCounts?.en_rango ?? 0,
    fuera_rango: fleetCounts?.fuera_rango ?? 0,
    ...counts,
    links: summaries,
    trigger,
    finishedAt,
  };
}

/**
 * Consulta los cuatro orígenes juntos. Lo usa «Sincronizar ahora».
 * El ciclo automático no pasa por aquí: Túnel y TermoKing en el minuto par,
 * StarCool 2 y StarCool en el impar, uno tras otro.
 */
export async function captureDashboardSnapshot({ trigger = 'manual' } = {}) {
  await ensureDashboardSchema();
  const startedAt = new Date().toISOString();
  await saveSyncState({
    started_at: startedAt,
    finished_at: null,
    trigger,
    ok: null,
    error: null,
    detail: { phase: 'fetching' },
  });
  const { links } = await fetchSourcesDetailed({ timeoutMs: 50_000 });
  return persistirEnlaces(links, {
    trigger,
    startedAt,
    guardarFlota: true,
    conservarPrevios: false,
  });
}

/** Un origen. El ciclo automático pide el par del minuto, uno tras otro. */
export async function captureDashboardSource({
  trigger = 'interval',
  index = 0,
  guardarFlota,
} = {}) {
  await ensureDashboardSchema();
  const turno = telemetrySourceAt(index);
  const startedAt = new Date().toISOString();
  console.log(`[dashboard] origen ${turno.codigo} (${turno.index + 1}/${turno.total})`);
  const link = await fetchOneSource(turno.index, { timeoutMs: 50_000 });
  return persistirEnlaces([link], {
    trigger,
    startedAt,
    guardarFlota: guardarFlota ?? turno.index === turno.total - 1,
    conservarPrevios: true,
  });
}

let capturing = false;

async function capturarConCandado(run, opts) {
  if (capturing) return { skipped: 'busy' };
  capturing = true;
  try {
    return await run(opts);
  } catch (e) {
    await saveSyncState({
      started_at: new Date().toISOString(),
      finished_at: new Date().toISOString(),
      trigger: opts?.trigger ?? 'interval',
      ok: false,
      error: e?.message ?? String(e),
      detail: (await getSyncState().catch(() => null))?.detail ?? {},
    }).catch(() => {});
    throw e;
  } finally {
    capturing = false;
  }
}

export function captureDashboardSnapshotSafe(opts) {
  return capturarConCandado(captureDashboardSnapshot, opts);
}

export function captureDashboardSourceSafe(opts) {
  return capturarConCandado(captureDashboardSource, opts);
}

export function dashboardSyncInProgress() {
  return capturing;
}
