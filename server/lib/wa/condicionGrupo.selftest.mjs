/**
 * Fuera de rango vs apagado: el episodio consecutivo más largo prevalece.
 * Caso IMEI 869387065276025: power off reciente/corto no debe ocultar fuera de rango largo.
 */
import assert from 'node:assert/strict';
import {
  computeApagadoIntervals,
  horasDesdeReferencia,
  resolveAlertOutOfRangeSince,
  rowEnRangoTemperaturaParaAlerta,
} from '../historicalTelemetry.js';

const set = -25;
const ahora = new Date('2026-12-12T20:20:00-05:00');

/** 13:16 fuera (ON) → 16:26 apagado con retorno aún fuera → ahora. */
function filasCasoDonofrio() {
  const filas = [];
  // En rango hasta ~13:15
  filas.push({
    created_at: '2026-12-12T13:15:00-05:00',
    return_air: -24.7,
    set_point: set,
    power_state: 1,
    codigo: 'TERMOKING',
  });
  // Fuera de rango con ON
  filas.push({
    created_at: '2026-12-12T13:16:00-05:00',
    return_air: -16.6,
    set_point: set,
    power_state: 1,
    codigo: 'TERMOKING',
  });
  filas.push({
    created_at: '2026-12-12T16:25:00-05:00',
    return_air: -16.6,
    set_point: set,
    power_state: 1,
    codigo: 'TERMOKING',
  });
  // Apagado: retorno salta pero sigue fuera de banda
  filas.push({
    created_at: '2026-12-12T16:26:00-05:00',
    return_air: 5.8,
    set_point: set,
    power_state: 0,
    codigo: 'TERMOKING',
  });
  filas.push({
    created_at: '2026-12-12T20:17:00-05:00',
    return_air: 0.8,
    set_point: set,
    power_state: 0,
    codigo: 'TERMOKING',
  });
  return filas;
}

const filas = filasCasoDonofrio();

assert.equal(
  rowEnRangoTemperaturaParaAlerta(
    { return_air: 0.8, set_point: set, power_state: 0, codigo: 'TERMOKING' },
    null
  ),
  false,
  'con power off igual se mide el retorno'
);

const sinceFuera = resolveAlertOutOfRangeSince(filas, ahora, null);
assert.ok(sinceFuera, 'debe haber episodio fuera abierto');
const hFuera = horasDesdeReferencia(sinceFuera, ahora);
assert.ok(hFuera >= 7, `fuera debe durar ≥7 h, got ${hFuera}`);

const apagados = computeApagadoIntervals(filas, ahora, 'TERMOKING');
const openApag = [...apagados].reverse().find((it) => !it.until);
assert.ok(openApag, 'debe haber apagado abierto');
const hApag = horasDesdeReferencia(openApag.since, ahora);
assert.ok(hApag >= 3.5 && hApag < 7, `apagado ~4 h, got ${hApag}`);

assert.ok(
  hFuera >= hApag,
  'fuera consecutivo más largo que apagado → debe prevalecer fuera_rango'
);

console.log('condicion-grupo-ok', {
  sinceFuera,
  hFuera: Math.round(hFuera * 10) / 10,
  sinceApag: openApag.since,
  hApag: Math.round(hApag * 10) / 10,
});
