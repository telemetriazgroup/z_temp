import assert from 'node:assert/strict';
import { armarTablaAlerta, celdaTablaAlerta, columnasDeTabla, puntosCada10Min } from './consultaEquipo.js';
import { narrarEstadoGrupo, redactarRelatoGrupo } from './analisisChat.js';

assert.equal(celdaTablaAlerta('evaporation_coil', 120), '—');
assert.equal(celdaTablaAlerta('evaporation_coil', -80), '—');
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
assert.ok(keys.includes('compress_coil_1'));
assert.ok(keys.includes('cargo_2_temp'));
assert.ok(keys.includes('line_voltage'));
assert.ok(keys.includes('line_frequency'));
assert.ok(keys.includes('consumption_ph_1'));
assert.ok(keys.includes('consumption_ph_2'));
assert.equal(keys.includes('cargo_1_temp'), false);
assert.equal(keys.includes('relative_humidity'), false);
assert.equal(keys.includes('consumption_ph_3'), false);

const tabla = armarTablaAlerta(finos, 'TUNEL', 'ZGRU6711030 4G DONOFRIO PVE ICA');
assert.equal(tabla.filas.length, 30);
assert.match(tabla.texto, /Datos del equipo/);
assert.match(tabla.texto, /2026-11-28/);
assert.match(tabla.texto, /últimas 5 horas/);
assert.match(tabla.svg, /Suministro/);
assert.match(tabla.svg, /Set temp/);
assert.match(tabla.svg, /Compresor/);
assert.match(tabla.svg, /USDA 2/);
assert.doesNotMatch(tabla.svg, /USDA 1/);
assert.match(tabla.svg, />—</);

const normal = narrarEstadoGrupo({ energia: 1 }, new Date('2026-11-28T17:20:00Z'));
const auto = redactarRelatoGrupo(normal, { alertaAutomatica: true });
assert.equal(auto.includes('encendido'), false);
assert.equal(auto.includes('todo está normal'), false);

const apagado = narrarEstadoGrupo({ energia: 0, apagadoDesde: '2026-11-28T14:00:00Z' }, new Date('2026-11-28T17:20:00Z'));
const autoOff = redactarRelatoGrupo(apagado, { alertaAutomatica: true });
assert.match(autoOff, /Está apagado/);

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
assert.equal(sin.includes('todo está normal'), false);
assert.equal(sin.includes('encendido'), false);
assert.match(sin, /no hay otra observación/);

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

console.log('tabla-alerta ok');
