import assert from 'node:assert/strict';
import {
  debeAvisarUrgente,
  enVentanaAvisoUrgente,
  fueraDeRangoUrgente,
  mensajeUrgenteWebhook,
  nombreParaAudio,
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

const limpio = nombreParaAudio(
  'ZGRU3130911 4G DONOFRIO HELADOS S.A. METRO SAN MIGUEL 10020263499 919866364'
);
assert.equal(limpio, 'DONOFRIO HELADOS S.A. METRO SAN MIGUEL');
assert.doesNotMatch(limpio, /ZGRU/i);
assert.doesNotMatch(limpio, /\b9\d+/);
assert.doesNotMatch(limpio, /\b100/);

const msg = mensajeUrgenteWebhook({
  nombre: 'ZGRU3130911 4G DONOFRIO HELADOS S.A. METRO SAN MIGUEL 10020263499 919866364',
  kind: 'apagado',
  persona: 'Luis',
});
assert.equal(
  msg,
  'Hola Luis. Evento (APAGADO) DONOFRIO HELADOS S.A. METRO SAN MIGUEL. Revisar de inmediato.'
);

const msgFr = mensajeUrgenteWebhook({
  nombre: 'ZGRU TEST PLAZA',
  kind: 'fuera_rango',
});
assert.match(msgFr, /Evento \(FUERA DE RANGO\)/);
assert.doesNotMatch(msgFr, /ZGRU/);

const au = normalizarAvisoUrgente({
  activo: true,
  webhookUrl: 'https://example.com/hook',
  webhookKey: 'secret',
  contactosLlamada: [
    { nombre: 'Luis', telefono: '929467505' },
    'Mario 51 987 654 321',
  ],
  contactosDm: [{ nombre: 'Luis', telefono: '929467505' }],
  margenC: 3,
  duracionSeg: 30,
  horaDesde: 6,
  horaHasta: 23,
});
assert.equal(au.contactosLlamada.length, 2);
assert.equal(au.contactosLlamada[0].nombre, 'Luis');
assert.equal(au.contactosLlamada[1].nombre, 'Mario');
assert.equal(au.telefonosDm[0], '51929467505');
assert.equal(au.horaDesde, 6);
assert.equal(au.horaHasta, 23);

assert.equal(enVentanaAvisoUrgente(au, new Date('2026-06-12T15:00:00-05:00')), true);
assert.equal(enVentanaAvisoUrgente(au, new Date('2026-06-12T01:00:00-05:00')), false);
assert.equal(enVentanaAvisoUrgente(au, new Date('2026-06-12T23:30:00-05:00')), false);

const cfg = { avisoUrgente: au, nombre: 'ASISTENCIAS' };

assert.equal(
  debeAvisarUrgente({
    cfg,
    kind: 'fuera_rango',
    decisionAccion: 'grafica',
    esperasHechas: 0,
    caja: { ret: -5, min: -25, max: -15 },
    now: new Date('2026-06-12T15:00:00-05:00'),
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
    now: new Date('2026-06-12T15:00:00-05:00'),
  }).si,
  true
);

const diferido = debeAvisarUrgente({
  cfg,
  kind: 'apagado',
  decisionAccion: 'grafica',
  esperasHechas: 2,
  now: new Date('2026-06-12T01:00:00-05:00'),
});
assert.equal(diferido.si, false);
assert.equal(diferido.diferir, true);

const revalOk = debeAvisarUrgente({
  cfg,
  kind: 'apagado',
  decisionAccion: 'espera',
  esperasHechas: 2,
  ahora: undefined,
  now: new Date('2026-06-12T07:00:00-05:00'),
  soloRevalidarPendiente: true,
});
assert.equal(revalOk.si, true);

console.log('aviso-urgente-ok');
