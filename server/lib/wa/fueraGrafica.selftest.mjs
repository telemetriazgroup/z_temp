import assert from 'node:assert/strict';
import { sinceFueraCorregido } from '../historicalTelemetry.js';
import { decisionDeAlerta } from './cobertura.js';

const ahora = new Date('2026-12-01T19:50:00.000Z');

function fila(horaLima, retorno) {
  return {
    codigo: 'TUNEL',
    created_at: `2026-12-01T${horaLima}-05:00`,
    set_point: -20,
    return_air: retorno,
    power_state: 1,
  };
}

const guardado = new Date(ahora.getTime() - 20 * 3600000).toISOString();
const serie = [
  fila('08:00:00', 5),
  fila('12:34:00', -18),
  fila('12:38:00', -8),
  fila('14:40:00', 3),
];

const corregido = sinceFueraCorregido({ guardado, datos: serie, now: ahora, rangoOpts: null });
assert.equal(corregido.enRango, false);
assert.equal(corregido.corregido, true);
assert.equal(new Date(corregido.since).toISOString(), '2026-12-01T17:38:00.000Z');
const horas = (ahora.getTime() - new Date(corregido.since).getTime()) / 3600000;
assert.ok(horas < 3, `horas ${horas}`);

const decision = decisionDeAlerta({
  condicion: 'fuera_rango',
  horas,
  umbral: 3,
  enVentana: true,
  yaEnviado: false,
  suspendida: false,
});
assert.equal(decision.enviar, false);

const soloFuera = [fila('08:00:00', 5), fila('10:00:00', 4), fila('14:40:00', 3)];
const largo = sinceFueraCorregido({ guardado, datos: soloFuera, now: ahora, rangoOpts: null });
assert.equal(largo.since, guardado);
assert.equal(largo.corregido, false);

const volvio = sinceFueraCorregido({
  guardado,
  datos: [fila('08:00:00', 5), fila('14:40:00', -18)],
  now: ahora,
  rangoOpts: null,
});
assert.equal(volvio.enRango, true);
assert.equal(volvio.since, null);
const cerrado = decisionDeAlerta({
  condicion: 'fuera_rango',
  horas: 20,
  umbral: 3,
  enVentana: true,
  yaEnviado: false,
  suspendida: false,
  graficaEnRango: true,
});
assert.equal(cerrado.enviar, false);

console.log('fuera-grafica-ok');
