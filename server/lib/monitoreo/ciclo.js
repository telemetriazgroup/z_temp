import { deviceRowKey } from '../telemetry.js';
import { getDeviceAlertConfigMap } from '../deviceAlertConfigRepository.js';
import { getDeviceNameByRowKey } from '../deviceNamesRepository.js';
import { fetchHistorialUltimasHoras, timestampRegistroHistorial } from '../historicalTelemetry.js';
import { clasificarLectura, pasoMonitoreo } from './eventos.js';
import {
  cargarEstadoMonitoreo,
  guardarMuestrasEvento,
  guardarPasoMonitoreo,
} from './store.js';

const MAX_MUESTRAS_POR_CICLO = 20;

function rangoOptsDe(cfg) {
  if (!cfg?.useRangoPersonalizado) return null;
  return {
    useRangoPersonalizado: true,
    margenInferior: cfg.margenInferior ?? 0.5,
    margenSuperior: cfg.margenSuperior ?? 0.5,
  };
}

function compactarMuestras(datos) {
  const puntos = [];
  for (const row of datos ?? []) {
    const ms = timestampRegistroHistorial(row);
    if (Number.isNaN(ms)) continue;
    puntos.push({
      at: new Date(ms).toISOString(),
      suministro: row.temp_supply_1 ?? null,
      retorno: row.return_air ?? null,
      set: row.set_point ?? null,
      power: row.power_state ?? null,
    });
  }
  puntos.sort((a, b) => (a.at < b.at ? 1 : -1));
  return { ventanaHoras: 3, puntos: puntos.slice(0, 36) };
}

async function copiarMuestras(cerrados) {
  const pendientes = cerrados.filter((row) => row.codigo && row.imei).slice(0, MAX_MUESTRAS_POR_CICLO);
  for (const row of pendientes) {
    try {
      const data = await fetchHistorialUltimasHoras(row.codigo, row.imei, 3, new Date(row.hasta));
      const muestras = compactarMuestras(data?.datos);
      if (muestras.puntos.length) await guardarMuestrasEvento(row.id, muestras);
    } catch (e) {
      console.warn('[monitoreo] muestras', row.row_key ?? row.imei, e.message);
    }
  }
}

export async function analizarEventosMonitoreo(dispositivos, now = new Date()) {
  const lista = Array.isArray(dispositivos) ? dispositivos : [];
  if (!lista.length) return { equipos: 0, cerrados: 0 };
  const estado = await cargarEstadoMonitoreo();
  const configs = getDeviceAlertConfigMap();
  const nowMs = now.getTime();
  const filas = [];

  for (const dispositivo of lista) {
    if (!dispositivo?.imei) continue;
    const rowKey = deviceRowKey(dispositivo);
    const previo = estado.get(rowKey) ?? null;
    const lectura = clasificarLectura(dispositivo, now, rangoOptsDe(configs[rowKey]));
    const paso = pasoMonitoreo(previo, previo?.abiertos ?? [], lectura, nowMs);
    const cursorCambio =
      !previo?.visto ||
      paso.cursor.ultimaMs !== (previo?.ultimaMs ?? null) ||
      paso.cursor.setSostenido !== (previo?.setSostenido ?? null) ||
      paso.cursor.setCandidato !== (previo?.setCandidato ?? null) ||
      paso.cursor.setMuestras !== (previo?.setMuestras ?? 0);
    const hubo =
      cursorCambio ||
      paso.abrir.length ||
      paso.cerrar.length ||
      paso.extender.length ||
      paso.cambiosSet.length;
    if (!hubo) continue;
    let nombre = null;
    try {
      nombre = getDeviceNameByRowKey(rowKey);
    } catch {
      nombre = null;
    }
    filas.push({
      rowKey,
      imei: String(dispositivo.imei),
      codigo: dispositivo.codigo ? String(dispositivo.codigo) : null,
      nombre,
      cursor: paso.cursor,
      abrir: paso.abrir,
      cerrar: paso.cerrar,
      extender: paso.extender,
      cambiosSet: paso.cambiosSet,
    });
  }

  const cerrados = await guardarPasoMonitoreo(filas);
  if (cerrados.length) {
    copiarMuestras(cerrados).catch((e) => console.warn('[monitoreo] muestras', e.message));
  }
  return { equipos: filas.length, cerrados: cerrados.length };
}

let corriendo = false;

export function registrarEventosMonitoreoEnBackground(dispositivos) {
  if (corriendo) return;
  corriendo = true;
  analizarEventosMonitoreo(dispositivos)
    .then((r) => {
      if (r.cerrados || r.equipos) {
        console.log(`[monitoreo] ${r.equipos} equipos revisados, ${r.cerrados} eventos cerrados`);
      }
    })
    .catch((e) => console.warn('[monitoreo] eventos', e.message))
    .finally(() => {
      corriendo = false;
    });
}
