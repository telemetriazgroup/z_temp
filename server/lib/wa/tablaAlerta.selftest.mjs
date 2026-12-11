import assert from 'node:assert/strict';
import { armarTablaAlerta, celdaTablaAlerta, columnasDeTabla, puntosCada10Min } from './consultaEquipo.js';
import { narrarEstadoGrupo, redactarRelatoGrupo } from './analisisChat.js';
import { planUmbralAviso } from '../alertEngine.js';
import { puedeAvisarDeNuevo } from './gruposAlerta.js';

assert.equal(celdaTablaAlerta('evaporation_coil', 120), '-');
assert.equal(celdaTablaAlerta('evaporation_coil', -80), '-');
assert.equal(celdaTablaAlerta('evaporation_coil', -20), '-20.0');
assert.equal(celdaTablaAlerta('cargo_1_temp', -40), '—');
assert.equal(celdaTablaAlerta('cargo_1_temp', -18), '-18.0');
assert.equal(celdaTablaAlerta('relative_humidity', 10), '—');
assert.equal(celdaTablaAlerta('relative_humidity', 55), '55');
assert.equal(celdaTablaAlerta('line_voltage', 600), '—');
assert.equal(celdaTablaAlerta('line_voltage', 380), '380');
assert.equal(celdaTablaAlerta('consumption_ph_1', 20), '—');
assert.equal(celdaTablaAlerta('consumption_ph_1', 3.2), '3.2');
assert.equal(celdaTablaAlerta('return_air', null), '—');

const base = new Date('2026-11-28T12:00:00-05:00').getTime();
const finos = [];
for (let i = 0; i < 400; i += 1) {
  finos.push({
    at: new Date(base - i * 60 * 1000).toISOString(),
    temp_supply_1: -18,
    return_air: -17,
    evaporation_coil: i === 0 ? 150 : -12,
    ambient_air: 24,
    set_point: -18,
    compress_coil_1: 40,
    cargo_1_temp: -40,
    cargo_2_temp: -10,
    relative_humidity: 10,
    line_voltage: 220,
    line_frequency: 60,
    consumption_ph_1: 4,
    consumption_ph_2: 4.2,
    consumption_ph_3: 30,
  });
}
const treinta = puntosCada10Min(finos, 30);
assert.equal(treinta.length, 30);
const span = new Date(treinta[0].at).getTime() - new Date(treinta[29].at).getTime();
assert.ok(span <= 5 * 3600000);
assert.ok(span >= 4.5 * 3600000);

const star = columnasDeTabla('STARCOOL2', treinta);
assert.deepEqual(star.map((c) => c.key), [
  'hora',
  'temp_supply_1',
  'return_air',
  'evaporation_coil',
  'ambient_air',
  'set_point',
]);

const tunel = columnasDeTabla('TUNEL', treinta);
const keys = tunel.map((c) => c.key);
for (const key of [
  'compress_coil_1',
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
]) {
  assert.ok(keys.includes(key), key);
}

const tabla = armarTablaAlerta(finos, 'TUNEL', 'ZGRU6711030 4G DONOFRIO PVE ICA');
assert.equal(tabla.filas.length, 20);
assert.match(tabla.texto, /^Datos del equipo \*ZGRU6711030 4G DONOFRIO PVE ICA\*\.$/);
assert.equal(tabla.texto.includes('2026-11-28'), false);
assert.equal(tabla.texto.includes('10 minutos'), false);
assert.match(tabla.svg, /Del 2026-11-28/);
assert.match(tabla.svg, /Suministro/);
assert.match(tabla.svg, /Set temp/);
assert.match(tabla.svg, /Compresor/);
assert.match(tabla.svg, /USDA 1/);
assert.match(tabla.svg, /Humedad/);
assert.match(tabla.svg, />—</);

const viejos = [];
for (let i = 0; i < 20; i += 1) {
  viejos.push({
    at: new Date(base - (8 * 3600000 + i * 10 * 60 * 1000)).toISOString(),
    temp_supply_1: -20,
    return_air: -19,
    set_point: -18,
  });
}
const lejos = armarTablaAlerta(viejos, 'STARCOOL', 'ZGRU viejo');
assert.equal(lejos.filas.length, 20);
const spanH = (new Date(lejos.filas[0].at).getTime() - new Date(lejos.filas[lejos.filas.length - 1].at).getTime()) / 3600000;
assert.ok(spanH > 2);
assert.equal(lejos.columnas.some((c) => c.key === 'compress_coil_1'), false);

const normal = narrarEstadoGrupo({ energia: 1 }, new Date('2026-11-28T17:20:00Z'));
const auto = redactarRelatoGrupo(normal, { alertaAutomatica: true });
assert.equal(auto.includes('encendido'), false);
assert.equal(auto.includes('todo está normal'), false);

const apagado = narrarEstadoGrupo({ energia: 0, apagadoDesde: '2026-11-28T14:00:00Z' }, new Date('2026-11-28T17:20:00Z'));
const autoOff = redactarRelatoGrupo(apagado, { alertaAutomatica: true });
assert.match(autoOff, /Está \*APAGADO\*/);

const fuera = narrarEstadoGrupo(
  { energia: 1, fueraDesde: '2026-11-28T15:00:00Z' },
  new Date('2026-11-28T17:20:00Z')
);
const autoFuera = redactarRelatoGrupo(fuera, { alertaAutomatica: true });
assert.equal(autoFuera.includes('encendido'), false);
assert.match(autoFuera, /fuera de rango/);

const sin = redactarRelatoGrupo(normal, {
  sinCobertura: true,
  since: '2026-11-27T08:10:00Z',
  now: new Date('2026-11-28T17:20:00Z'),
});
assert.match(sin, /sin cobertura/i);
assert.match(sin, /Gráfica de 12 horas/);
assert.equal(sin.includes('todo está normal'), false);
assert.equal(sin.includes('encendido'), false);
assert.equal(sin.includes('no hay otra observación'), false);
assert.equal(sin.includes('Observaciones'), false);

const sinObs = redactarRelatoGrupo(fuera, {
  sinCobertura: true,
  since: '2026-11-27T08:10:00Z',
  now: new Date('2026-11-28T17:20:00Z'),
});
assert.match(sinObs, /sin cobertura/i);
assert.match(sinObs, /Observaciones/);
assert.match(sinObs, /fuera de rango/);
assert.equal(sinObs.includes('encendido'), false);
assert.equal(sinObs.includes('todo está normal'), false);

const ahora = new Date('2026-11-28T21:00:00Z');
const umbrales = [2, 3, 4, 5, 6];
const primero = planUmbralAviso(umbrales, 6, [], ahora, {});
assert.equal(primero.enviar, 6);
assert.deepEqual(primero.caducar, [2, 3, 4, 5]);
assert.equal(primero.diferirActual, false);
const seguido = planUmbralAviso(umbrales, 7, [2, 3, 4, 5, 6], ahora, { avisado: true });
assert.equal(seguido.enviar, null);

const ahoraMs = new Date('2026-11-28T21:00:00Z');
assert.equal(puedeAvisarDeNuevo(null, ahoraMs), true);
assert.equal(puedeAvisarDeNuevo({ at: new Date(ahoraMs.getTime() - 10 * 60 * 1000).toISOString(), abierto: true }, ahoraMs), false);
assert.equal(puedeAvisarDeNuevo({ at: new Date(ahoraMs.getTime() - 30 * 60 * 1000).toISOString(), abierto: false }, ahoraMs), false);
assert.equal(puedeAvisarDeNuevo({ at: new Date(ahoraMs.getTime() - 70 * 60 * 1000).toISOString(), abierto: false }, ahoraMs), true);

console.log('tabla-alerta ok');
