import assert from 'node:assert/strict';
import {
  excelSerialToDate,
  parseFechaAsimilacion,
  wallGmt5ToDate,
} from './fechas.js';
import { construirPlantillaBuffer, parsearYValidarAsimilacion } from './parser.js';
import { mezclarConAsimilacion } from './store.js';

// Fechas GMT-5
const d1 = parseFechaAsimilacion('2026-12-02 16:49:00', 'YYYY-MM-DD HH:mm:ss');
assert.ok(d1);
assert.equal(d1.toISOString(), wallGmt5ToDate(2026, 12, 2, 16, 49, 0).toISOString());

const d2 = parseFechaAsimilacion('02/12/2026 16:49:00', 'DD/MM/YYYY HH:mm:ss');
assert.ok(d2);
assert.equal(d2.toISOString(), d1.toISOString());

const d3 = parseFechaAsimilacion(1764706140, 'epoch_s');
assert.ok(d3);

const serial = excelSerialToDate(46000.7);
assert.ok(serial);

// Plantilla + parse roundtrip
const campos = ['set_point', 'return_air', 'temp_supply_1'];
const buf = construirPlantillaBuffer(campos, 'YYYY-MM-DD HH:mm:ss');
assert.ok(Buffer.isBuffer(buf) && buf.length > 100);

const parsed = parsearYValidarAsimilacion({
  buffer: buf,
  campos,
  formatoFecha: 'YYYY-MM-DD HH:mm:ss',
});
assert.equal(parsed.filasOk, 1);
assert.ok(parsed.rango_desde);
assert.equal(parsed.puntos[0].payload.set_point, -20);
assert.equal(parsed.puntos[0].payload.return_air, -18.5);

// Caso Chincha-like: retorno fuera de banda no afecta merge (API gana)
const oficial = [
  { created_at: '2026-12-02T21:49:00.000Z', return_air: -18, set_point: -20 },
];
const asimilados = [
  {
    created_at: '2026-12-02T21:49:00.000Z',
    return_air: 10.7,
    set_point: -20,
    asimilacion: true,
  },
  {
    created_at: '2026-12-02T20:00:00.000Z',
    return_air: -17,
    set_point: -20,
    asimilacion: true,
  },
];
const merged = mezclarConAsimilacion(oficial, asimilados);
assert.equal(merged.length, 2);
const mismoTs = merged.find((r) => r.created_at === '2026-12-02T21:49:00.000Z');
assert.equal(mismoTs.return_air, -18);
assert.equal(mismoTs.asimilacion, undefined);
const hueco = merged.find((r) => r.created_at === '2026-12-02T20:00:00.000Z');
assert.equal(hueco.asimilacion, true);

console.log('asimilacion-ok');
