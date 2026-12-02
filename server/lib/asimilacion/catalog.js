/**
 * Catálogo de campos para plantilla/import (alineado a historialVista).
 * Keys = nombres API oficiales.
 */
export const CAMPOS_ASIMILACION = [
  { key: 'temp_supply_1', label: 'Suministro', unit: '°C' },
  { key: 'temp_supply_2', label: 'Suministro 2', unit: '°C' },
  { key: 'return_air', label: 'Retorno', unit: '°C' },
  { key: 'evaporation_coil', label: 'Evaporador', unit: '°C' },
  { key: 'condensation_coil', label: 'Condensador', unit: '°C' },
  { key: 'compress_coil_1', label: 'Compresor', unit: '°C' },
  { key: 'ambient_air', label: 'Exterior', unit: '°C' },
  { key: 'cargo_1_temp', label: 'USDA 1', unit: '°C' },
  { key: 'cargo_2_temp', label: 'USDA 2', unit: '°C' },
  { key: 'cargo_3_temp', label: 'USDA 3', unit: '°C' },
  { key: 'cargo_4_temp', label: 'USDA 4', unit: '°C' },
  { key: 'relative_humidity', label: 'Humedad', unit: '%' },
  { key: 'avl', label: 'AVL', unit: '' },
  { key: 'line_voltage', label: 'Voltaje', unit: 'V' },
  { key: 'line_frequency', label: 'Frecuencia', unit: 'Hz' },
  { key: 'consumption_ph_1', label: 'Fase 1', unit: 'A' },
  { key: 'consumption_ph_2', label: 'Fase 2', unit: 'A' },
  { key: 'consumption_ph_3', label: 'Fase 3', unit: 'A' },
  { key: 'co2_reading', label: 'CO2', unit: '%' },
  { key: 'o2_reading', label: 'O2', unit: '%' },
  { key: 'set_point', label: 'Set Temperatura', unit: '°C' },
  { key: 'capacity_load', label: 'Potencia Compresor', unit: '%' },
  { key: 'power_state', label: 'Power', unit: '' },
  { key: 'controlling_mode', label: 'Modo Control', unit: '' },
  { key: 'humidity_set_point', label: 'Set Humedad', unit: '%' },
  { key: 'set_point_o2', label: 'Set O2', unit: '%' },
  { key: 'set_point_co2', label: 'Set CO2', unit: '%' },
  { key: 'sp_ethyleno', label: 'SP Etileno', unit: 'ppm' },
  { key: 'ethylene', label: 'Etileno', unit: 'ppm' },
  { key: 'battery_voltage', label: 'V Batería', unit: 'V' },
  { key: 'power_kwh', label: 'Contador eléctrico', unit: 'kWh' },
];

const BY_KEY = new Map(CAMPOS_ASIMILACION.map((c) => [c.key, c]));

export const CAMPOS_OBLIGATORIOS_MIN = ['set_point', 'return_air'];

export function campoAsimilacion(key) {
  return BY_KEY.get(key) ?? null;
}

export function normalizarCamposSeleccion(campos) {
  const list = Array.isArray(campos) ? campos.map(String) : [];
  const out = [];
  const seen = new Set();
  for (const key of list) {
    if (!BY_KEY.has(key) || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out;
}
