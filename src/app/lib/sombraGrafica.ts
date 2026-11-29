import type { DatoOficialHistorial } from '../types';
import type { DeviceAlertConfig } from '../modules/correo/types';
import { getMargenesSetpoint } from '../modules/correo/rangoTemperatura';
import { powerStateEfectivo } from './powerEfectivo';
import { celsiusToDisplay, type TemperaturaUnidad } from './temperatureUnit';
import { parseTelemetryTimestampClient } from './telemetryTimezone';

/** Solo se sombrea un apagado o un fuera de rango que dura más de esto. */
export const SOMBRA_MIN_MS = 90 * 60 * 1000;

export type TramoSombra = {
  desde: number;
  hasta: number;
  tipo: 'apagado' | 'fuera';
};

function num(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

export function tramosSombra(
  puntos: { t: number; apagado: boolean; fuera: boolean }[],
  finMs: number,
  minMs = SOMBRA_MIN_MS
): TramoSombra[] {
  const orden = puntos.filter((p) => Number.isFinite(p.t)).sort((a, b) => a.t - b.t);
  const tipoDe = (p: { apagado: boolean; fuera: boolean }) =>
    p.apagado ? 'apagado' : p.fuera ? 'fuera' : null;
  const tramos: TramoSombra[] = [];
  let abierto: { tipo: 'apagado' | 'fuera'; desde: number } | null = null;
  for (const p of orden) {
    const tipo = tipoDe(p);
    if (abierto && abierto.tipo !== tipo) {
      tramos.push({ ...abierto, hasta: p.t });
      abierto = null;
    }
    if (tipo && !abierto) abierto = { tipo, desde: p.t };
  }
  if (abierto && Number.isFinite(finMs) && finMs > abierto.desde) {
    tramos.push({ ...abierto, hasta: finMs });
  }
  return tramos.filter((t) => t.hasta - t.desde > minMs);
}

export type PuntoAlertaGrafica = {
  t: number;
  apagado: boolean;
  fuera: boolean;
  bandaBaja: number | null;
  bandaAlta: number | null;
};

/**
 * Cada muestra de las últimas 12 h: banda del set y si esa muestra
 * está apagada o fuera de rango. Defrost encendido no se pinta como fuera.
 */
export function puntosAlertaGrafica(
  datos: DatoOficialHistorial[],
  codigo: string | null | undefined,
  cfg: DeviceAlertConfig | null | undefined,
  unidad: TemperaturaUnidad
): PuntoAlertaGrafica[] {
  const out: PuntoAlertaGrafica[] = [];
  for (const row of datos) {
    const t = parseTelemetryTimestampClient(String(row.created_at ?? row.fecha ?? ''));
    if (Number.isNaN(t)) continue;
    const sp = num(row.set_point);
    const ret = num(row.return_air);
    const power = powerStateEfectivo(
      {
        power_state: num(row.power_state),
        consumption_ph_1: num(row.consumption_ph_1),
        consumption_ph_2: num(row.consumption_ph_2),
        consumption_ph_3: num(row.consumption_ph_3),
        set_point: sp,
        temp_supply_1: num(row.temp_supply_1),
        supply_air_temp: num(row.supply_air_temp),
        return_air: ret,
        return_air_temp: num(row.return_air_temp),
      },
      codigo
    );
    const margenes = sp == null ? null : getMargenesSetpoint(sp, cfg ?? null);
    const enBanda =
      ret != null && sp != null && margenes
        ? ret >= sp - margenes.inferior && ret <= sp + margenes.superior
        : null;
    const defrost = (row.en_defrost === true || row.en_defrost === 1) && power === 1;
    const apagado = power === 0;
    const fuera = power === 1 && !defrost && enBanda === false;
    const aDisplay = (c: number | null) =>
      c == null ? null : celsiusToDisplay(c, unidad);
    out.push({
      t,
      apagado,
      fuera,
      bandaBaja: aDisplay(sp != null && margenes ? sp - margenes.inferior : null),
      bandaAlta: aDisplay(sp != null && margenes ? sp + margenes.superior : null),
    });
  }
  return out;
}
