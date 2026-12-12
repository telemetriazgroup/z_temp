import assert from 'node:assert/strict';
import {
  debeAvisarUrgente,
  fueraDeRangoUrgente,
  mensajeUrgenteWebhook,
  normalizarAvisoUrgente,
  numeroParaWebhook,
  numerosParaWebhook,
  rangoUrgente,
} from './avisoUrgente.js';

const banda = rangoUrgente(-25, -15, 3);
assert.equal(banda.min, -28);
assert.equal(banda.max, -12);

assert.equal(fueraDeRangoUrgente(-20, -25, -15, 3), false);
assert.equal(fueraDeRangoUrgente(-14, -25, -15, 3), false);
assert.equal(fueraDeRangoUrgente(-11, -25, -15, 3), true);
assert.equal(fueraDeRangoUrgente(-29, -25, -15, 3), true);

assert.equal(numeroParaWebhook('51929467505'), '929467505');
assert.deepEqual(numerosParaWebhook(['51929467505', '987654321']), ['929467505', '987654321']);

const au = normalizarAvisoUrgente({
  activo: true,
  webhookUrl: 'https://example.com/hook',
  webhookKey: 'secret',
  telefonosLlamada: ['929467505', '51 987 654 321'],
  telefonosDm: ['929467505'],
  margenC: 3,
  duracionSeg: 30,
});
assert.equal(au.telefonosLlamada.length, 2);
assert.equal(au.telefonosDm[0], '51929467505');

const cfg = { avisoUrgente: au, nombre: 'ASISTENCIAS' };

assert.equal(
  debeAvisarUrgente({
    cfg,
    kind: 'fuera_rango',
    decisionAccion: 'grafica',
    esperasHechas: 0,
    caja: { ret: -5, min: -25, max: -15 },
  }).si,
  false
);

assert.equal(
  debeAvisarUrgente({
    cfg,
    kind: 'fuera_rango',
    decisionAccion: 'grafica',
    esperasHechas: 2,
    caja: { ret: -5, min: -25, max: -15 },
  }).si,
  true
);

const msg = mensajeUrgenteWebhook({
  nombre: 'ZGRU TEST PLAZA',
  kind: 'apagado',
  horas: 6,
  grupo: 'ASISTENCIAS',
});
assert.match(msg, /apagado/i);
assert.match(msg, /ZGRU TEST PLAZA/);

console.log('aviso-urgente-ok');
