import assert from 'node:assert/strict';
import { pasoMonitoreo } from './eventos.js';

const margen = { bajo: 4, alto: 4 };
const ahora = Date.parse('2026-11-28T21:00:00-05:00');
const lectura = (tipo, ultimaMs, setPoint = -20) => ({
  tipo,
  ultimaMs,
  setPoint,
  margen,
});

const primero = pasoMonitoreo(null, [], lectura('fuera_rango', ahora - 60_000), ahora);
assert.equal(primero.cambiosSet.length, 0);
assert.equal(primero.abrir.length, 1);
assert.equal(primero.abrir[0].desdeMs, ahora);
assert.equal(primero.cursor.setSostenido, -20);

const sigue = pasoMonitoreo(
  primero.cursor,
  [{ tipo: 'fuera_rango', abierto: true }],
  lectura('fuera_rango', ahora + 10 * 60_000),
  ahora + 10 * 60_000
);
assert.equal(sigue.abrir.length, 0);
assert.equal(sigue.extender.length, 1);
assert.equal(sigue.cambiosSet.length, 0);

const normal = pasoMonitoreo(
  sigue.cursor,
  [{ tipo: 'fuera_rango', abierto: true }],
  lectura('normal', ahora + 20 * 60_000),
  ahora + 20 * 60_000
);
assert.deepEqual(normal.cerrar.map((c) => c.tipo), ['fuera_rango']);

const pico = pasoMonitoreo(
  { ...primero.cursor, visto: true },
  [],
  lectura('normal', ahora + 30 * 60_000, 5),
  ahora + 30 * 60_000
);
assert.equal(pico.cambiosSet.length, 0);
assert.equal(pico.cursor.setCandidato, 5);
assert.equal(pico.cursor.setSostenido, -20);

const cambio = pasoMonitoreo(
  pico.cursor,
  [{ tipo: 'fuera_rango', abierto: true }],
  lectura('fuera_rango', ahora + 40 * 60_000, 5),
  ahora + 40 * 60_000
);
assert.equal(cambio.cambiosSet.length, 1);
assert.equal(cambio.cambiosSet[0].setAnterior, -20);
assert.equal(cambio.cambiosSet[0].setNuevo, 5);
assert.equal(cambio.cursor.setSostenido, 5);
assert.ok(cambio.cerrar.some((c) => c.tipo === 'fuera_rango'));
assert.ok(cambio.abrir.some((c) => c.tipo === 'fuera_rango'));

const cobertura = pasoMonitoreo(
  cambio.cursor,
  [
    { tipo: 'apagado', abierto: true },
    { tipo: 'fuera_rango', abierto: true },
  ],
  lectura('cobertura_inestable', ahora - 3 * 3600_000, 5),
  ahora + 50 * 60_000
);
assert.deepEqual(cobertura.cerrar.map((c) => c.tipo).sort(), ['apagado', 'fuera_rango']);
assert.equal(cobertura.abrir[0].tipo, 'cobertura_inestable');
assert.equal(cobertura.cambiosSet.length, 0);

const quieto = pasoMonitoreo(
  cobertura.cursor,
  [{ tipo: 'cobertura_inestable', abierto: true }],
  { tipo: 'desconocido', ultimaMs: null, setPoint: null, margen },
  ahora + 60 * 60_000
);
assert.equal(quieto.cerrar.length, 0);
assert.equal(quieto.abrir.length, 0);

console.log('monitoreo-eventos ok');
