import assert from 'node:assert/strict';
import {
  aplicarEnDispositivo,
  leerCamposRegularizacion,
  mezclarPuntos,
  validarMomentoRegularizacion,
} from './regularizacion.js';

const ahora = new Date('2026-12-01T07:00:00-05:00');
const campos = leerCamposRegularizacion({
  return_air: -23.7,
  temp_supply_1: '-30',
  set_point: -25,
  evaporation_coil: '',
  power_state: 1,
});
assert.deepEqual(campos.errores, []);
assert.equal(campos.payload.return_air, -23.7);
assert.equal(campos.payload.temp_supply_1, -30);
assert.equal(campos.payload.power_state, 1);
assert.equal('evaporation_coil' in campos.payload, false);

const malo = leerCamposRegularizacion({ return_air: 1958 });
assert.ok(malo.errores.length > 0);
assert.deepEqual(leerCamposRegularizacion({}).errores, ['Indica al menos un dato']);

assert.equal(validarMomentoRegularizacion('2026-12-01T06:40:00-05:00', ahora), null);
assert.equal(
  validarMomentoRegularizacion('2026-12-01T08:00:00-05:00', ahora),
  'La fecha no puede ser futura'
);
assert.ok(validarMomentoRegularizacion('2026-11-01T06:40:00-05:00', ahora));

const base = {
  imei: '866782043513650',
  codigo: 'STARCOOL2',
  estado_conexion: 'offline',
  ultima_actualizacion: '2026-11-29T15:52:18.583000',
  power_state_texto: 'on',
  ultimo_dato: {
    return_air: 12,
    temp_supply_1: -18,
    set_point: -25,
    consumption_ph_1: 4,
  },
};
const vigente = {
  id: 'reg-1',
  lectura_at: '2026-12-01T06:50:00-05:00',
  payload: { return_air: -23.5, power_state: 0 },
  nota: 'procesador',
  actor: 'superadmin',
};
const aplicado = aplicarEnDispositivo(base, vigente);
assert.equal(aplicado.ultimo_dato.return_air, -23.5);
assert.equal(aplicado.ultimo_dato.temp_supply_1, -18);
assert.equal(aplicado.ultimo_dato.power_state, 0);
assert.equal(aplicado.ultimo_dato.consumption_ph_1, 0);
assert.equal(aplicado.power_state_texto, 'off');
assert.equal(aplicado.estado_conexion, 'offline');
assert.equal(aplicado.ultima_actualizacion, base.ultima_actualizacion);
assert.equal(aplicado.regularizacion.actor, 'superadmin');

const online = aplicarEnDispositivo({ ...base, estado_conexion: 'online' }, vigente);
assert.equal(online.regularizacion, undefined);
assert.equal(online.ultimo_dato.return_air, 12);

const tramaNueva = aplicarEnDispositivo(
  { ...base, ultima_actualizacion: '2026-12-01T06:55:00-05:00' },
  vigente
);
assert.equal(tramaNueva.regularizacion, undefined);
assert.equal(tramaNueva.ultimo_dato.return_air, 12);

const mezclado = mezclarPuntos(
  [{ created_at: '2026-12-01T06:00:00Z', return_air: 1 }],
  [
    { created_at: '2026-12-01T06:00:00Z', return_air: 9, regularizacion: true },
    { created_at: '2026-12-01T07:00:00Z', return_air: -23.5, regularizacion: true },
  ]
);
assert.equal(mezclado.length, 2);
assert.equal(mezclado[0].return_air, 1);
assert.equal(mezclado[1].regularizacion, true);

console.log('regularizacion-ok');
