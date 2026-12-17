import type { DispositivoUltimoEstado, UltimoDatoDispositivo } from '../types';
import { resolveAlarmSlotsFromDevice } from '../modules/alarma';
import {
  formatearNumero,
  textoEstadoPowerState,
} from './telemetriaDetalle';
import {
  formatDateTimeInTz,
  resolveDisplayTimeZone,
} from './telemetryTimezone';
import {
  formatTemperatura,
  type TemperaturaUnidad,
} from './temperatureUnit';

export interface ReeferDatoItem {
  id: string;
  label: string;
  value: string;
}

export type ReeferTelemetriaLabels = {
  setPoint: string;
  supply: string;
  returnAir: string;
  evaporator: string;
  condenser: string;
  compressor: string;
  powerPct: string;
  consumption: string;
  alarms: string;
  inRange: string;
  defrost: string;
  equipment: string;
  yes: string;
  no: string;
  active: string;
  inactive: string;
  setTemp: string;
  supplyShort: string;
  returnShort: string;
  compressorShort: string;
  electricConsumption: string;
  motorState: string;
  cargoSensor: string;
  ambient: string;
  humidity: string;
  voltage: string;
  frequency: string;
  phase: string;
  battery: string;
  alarmPresent: string;
  connection: string;
  tempInRange: string;
  lastTelemetry: string;
  telemetryId: string;
  location: string;
  model: string;
  unitCode: string;
  noRipenerNote: string;
};

function fmtTemp(
  v: number | null | undefined,
  unit: TemperaturaUnidad
): string {
  return formatTemperatura(v, unit);
}

function fmtPct(v: number | null | undefined): string {
  if (v == null || Number.isNaN(v)) return '—';
  return `${v} %`;
}

function fmtMedida(v: number | null | undefined, unidad: string): string {
  if (v == null || Number.isNaN(Number(v))) return '—';
  const n = Number(v);
  const texto = Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10);
  return `${texto} ${unidad}`;
}

function yesNo(
  v: boolean | null | undefined,
  L: Pick<ReeferTelemetriaLabels, 'yes' | 'no'>
): string {
  if (v == null) return '—';
  return v ? L.yes : L.no;
}

/** Tarjetas resumidas de estatus reefer (sin etileno / CO₂ — no es madurador). */
export function buildReeferEstatusCards(
  d: DispositivoUltimoEstado,
  unit: TemperaturaUnidad = 'C',
  L: ReeferTelemetriaLabels
): ReeferDatoItem[] {
  const ud = d.ultimo_dato;
  const alarmas = resolveAlarmSlotsFromDevice(d);
  const alarmasCount = alarmas.length;

  return [
    { id: 'set_point', label: L.setPoint, value: fmtTemp(ud.set_point, unit) },
    {
      id: 'temp_supply_1',
      label: L.supply,
      value: fmtTemp(ud.temp_supply_1, unit),
    },
    {
      id: 'return_air',
      label: L.returnAir,
      value: fmtTemp(ud.return_air, unit),
    },
    {
      id: 'evaporation_coil',
      label: L.evaporator,
      value: fmtTemp(ud.evaporation_coil, unit),
    },
    {
      id: 'condensation_coil',
      label: L.condenser,
      value: fmtTemp(ud.condensation_coil, unit),
    },
    {
      id: 'compress_coil_1',
      label: L.compressor,
      value: fmtTemp(ud.compress_coil_1, unit),
    },
    { id: 'capacity_load', label: L.powerPct, value: fmtPct(ud.capacity_load) },
    {
      id: 'power_kwh',
      label: L.consumption,
      value: formatearNumero(ud.power_kwh, ' kWh'),
    },
    {
      id: 'alarmas',
      label: L.alarms,
      value: alarmasCount === 0 ? '0' : String(alarmasCount),
    },
    {
      id: 'en_rango',
      label: L.inRange,
      value: yesNo(d.en_rango, L),
    },
    {
      id: 'defrost',
      label: L.defrost,
      value:
        d.en_defrost === true
          ? L.active
          : d.en_defrost === false
            ? L.no
            : '—',
    },
    {
      id: 'power',
      label: L.equipment,
      value:
        d.power_state_texto === 'on'
          ? 'ON'
          : d.power_state_texto === 'off'
            ? 'OFF'
            : '—',
    },
  ];
}

/** Detalle ampliado de telemetría reefer recibida del equipo. */
export function buildReeferDetalleItems(
  d: DispositivoUltimoEstado,
  unit: TemperaturaUnidad = 'C',
  L: ReeferTelemetriaLabels
): {
  principal: ReeferDatoItem[];
  sensores: ReeferDatoItem[];
  electrico: ReeferDatoItem[];
  meta: ReeferDatoItem[];
} {
  const ud = d.ultimo_dato;

  const principal: ReeferDatoItem[] = [
    { id: 'set_point', label: L.setTemp, value: fmtTemp(ud.set_point, unit) },
    {
      id: 'temp_supply_1',
      label: L.supplyShort,
      value: fmtTemp(ud.temp_supply_1, unit),
    },
    {
      id: 'return_air',
      label: L.returnShort,
      value: fmtTemp(ud.return_air, unit),
    },
    {
      id: 'evaporation_coil',
      label: L.evaporator,
      value: fmtTemp(ud.evaporation_coil, unit),
    },
    {
      id: 'condensation_coil',
      label: L.condenser,
      value: fmtTemp(ud.condensation_coil, unit),
    },
    {
      id: 'compress_coil_1',
      label: L.compressorShort,
      value: fmtTemp(ud.compress_coil_1, unit),
    },
    { id: 'capacity_load', label: L.powerPct, value: fmtPct(ud.capacity_load) },
    {
      id: 'power_kwh',
      label: L.electricConsumption,
      value: formatearNumero(ud.power_kwh, ' kWh'),
    },
    {
      id: 'power_state',
      label: L.motorState,
      value: textoEstadoPowerState(ud.power_state),
    },
  ];

  const sensores: ReeferDatoItem[] = [
    {
      id: 'cargo_1_temp',
      label: `${L.cargoSensor} 1`,
      value: fmtTemp(ud.cargo_1_temp, unit),
    },
    {
      id: 'cargo_2_temp',
      label: `${L.cargoSensor} 2`,
      value: fmtTemp(ud.cargo_2_temp, unit),
    },
    {
      id: 'cargo_3_temp',
      label: `${L.cargoSensor} 3`,
      value: fmtTemp(ud.cargo_3_temp, unit),
    },
    {
      id: 'cargo_4_temp',
      label: `${L.cargoSensor} 4`,
      value: fmtTemp(ud.cargo_4_temp, unit),
    },
  ];

  const electrico: ReeferDatoItem[] = [
    { id: 'ambient_air', label: L.ambient, value: fmtTemp(ud.ambient_air, unit) },
    { id: 'relative_humidity', label: L.humidity, value: fmtPct(ud.relative_humidity) },
    { id: 'line_voltage', label: L.voltage, value: fmtMedida(ud.line_voltage, 'V') },
    {
      id: 'line_frequency',
      label: L.frequency,
      value: fmtMedida(ud.line_frequency, 'Hz'),
    },
    {
      id: 'consumption_ph_1',
      label: `${L.phase} 1`,
      value: fmtMedida(ud.consumption_ph_1, 'A'),
    },
    {
      id: 'consumption_ph_2',
      label: `${L.phase} 2`,
      value: fmtMedida(ud.consumption_ph_2, 'A'),
    },
    {
      id: 'consumption_ph_3',
      label: `${L.phase} 3`,
      value: fmtMedida(ud.consumption_ph_3, 'A'),
    },
    {
      id: 'battery_voltage',
      label: L.battery,
      value: fmtMedida(ud.battery_voltage, 'V'),
    },
    {
      id: 'alarm_present',
      label: L.alarmPresent,
      value:
        ud.alarm_present == null || Number.isNaN(Number(ud.alarm_present))
          ? '—'
          : String(ud.alarm_present),
    },
  ];

  const meta: ReeferDatoItem[] = [
    {
      id: 'estado_conexion',
      label: L.connection,
      value: d.estado_conexion?.toUpperCase() ?? '—',
    },
    {
      id: 'en_rango',
      label: L.tempInRange,
      value: yesNo(d.en_rango, L),
    },
    {
      id: 'en_defrost',
      label: L.defrost,
      value:
        d.en_defrost === true
          ? L.active
          : d.en_defrost === false
            ? L.inactive
            : '—',
    },
    {
      id: 'ultima_actualizacion',
      label: L.lastTelemetry,
      value: formatFechaEquipo(
        ud.created_at ?? d.ultima_actualizacion,
        d.zona_horaria
      ),
    },
    {
      id: 'telemetria_id',
      label: L.telemetryId,
      value: ud.telemetria_id != null ? String(ud.telemetria_id) : '—',
    },
    {
      id: 'ubicacion',
      label: L.location,
      value: formatUbicacion(ud),
    },
  ];

  if (ud.modelo) meta.push({ id: 'modelo', label: L.model, value: String(ud.modelo) });
  if (ud.codigo_unidad) {
    meta.push({
      id: 'codigo_unidad',
      label: L.unitCode,
      value: String(ud.codigo_unidad),
    });
  }

  return { principal, sensores, electrico, meta };
}

function formatFechaEquipo(
  iso: string | null | undefined,
  zonaHoraria?: string | null
): string {
  if (iso == null) return '—';
  return formatDateTimeInTz(iso, resolveDisplayTimeZone(zonaHoraria).iana, {
    second: undefined,
  });
}

function formatUbicacion(ud: UltimoDatoDispositivo): string {
  if (ud.latitud == null || ud.longitud == null) return '—';
  const lat = Number(ud.latitud);
  const lng = Number(ud.longitud);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return '—';
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

/** @deprecated Prefer labels.noRipenerNote from i18n */
export const IFF_NO_MADURADOR_NOTA =
  'Contenedor reefer (Termo King MP4000). Etileno, CO₂ y ventilación AFAM+ no aplican — no es unidad maduradora.';
