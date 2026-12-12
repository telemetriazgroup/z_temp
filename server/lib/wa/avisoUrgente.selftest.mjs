import assert from 'node:assert/strict';
import {
  contactoAplicaAKind,
  debeAvisarUrgente,
  enVentanaAvisoUrgente,
  fueraDeRangoUrgente,
  horasPrimeraLlamada,
  mensajeUrgenteWebhook,
  nombreParaAudio,
  normalizarAvisoUrgente,
  numeroParaWebhook,
  numerosParaWebhook,
  rangoUrgente,
  tocaEvaluarUrgente,
} from './avisoUrgente.js';

assert.equal(horasPrimeraLlamada(2), 4);
assert.equal(horasPrimeraLlamada(3), 6);

const limpio = nombreParaAudio(
  'ZGRU3130911 4G DONOFRIO HELADOS S.A. METRO SAN MIGUEL 10020263499 919866364'
);
assert.equal(limpio, 'DONOFRIO HELADOS S.A. METRO SAN MIGUEL');

const msg = mensajeUrgenteWebhook({
  nombre: limpio,
  kind: 'apagado',
  persona: 'Luis',
  horas: 4,
});
assert.equal(
  msg,
  'Hola Luis. Evento (APAGADO) DONOFRIO HELADOS S.A. METRO SAN MIGUEL. Lleva 4 horas. Revisar de inmediato.'
);

const rec = mensajeUrgenteWebhook({
  nombre: limpio,
  kind: 'apagado',
  persona: 'Mario',
  horas: 6,
  tipo: 'recordatorio',
  numeroRecordatorio: 1,
});
assert.match(rec, /Amable recordatorio 1/);
assert.match(rec, /Hola Mario/);

assert.equal(contactoAplicaAKind({ alcance: 'ambos' }, 'apagado'), true);
assert.equal(contactoAplicaAKind({ alcance: 'apagado' }, 'fuera_linea'), true);
assert.equal(contactoAplicaAKind({ alcance: 'apagado' }, 'fuera_rango'), false);
assert.equal(contactoAplicaAKind({ alcance: 'fuera_rango' }, 'fuera_rango'), true);

const banda = rangoUrgente(-25, -15, 3);
assert.equal(banda.min, -28);
assert.equal(fueraDeRangoUrgente(-5, -25, -15, 3), true);
assert.equal(fueraDeRangoUrgente(-14, -25, -15, 3), false);

assert.equal(numeroParaWebhook('51929467505'), '929467505');
assert.deepEqual(numerosParaWebhook(['51929467505']), ['929467505']);

const au = normalizarAvisoUrgente({
  activo: true,
  webhookUrl: 'https://example.com/hook',
  contactos: [
    { nombre: 'Luis', telefono: '929467505', alcance: 'ambos' },
    { nombre: 'Mario', telefono: '987654321', alcance: 'apagado' },
  ],
  margenC: 3,
  horaDesde: 6,
  horaHasta: 23,
});
assert.equal(au.contactos.length, 2);
assert.equal(au.contactos[1].alcance, 'apagado');

const cfg = { avisoUrgente: au };

const muyTemprano = debeAvisarUrgente({
  cfg,
  kind: 'apagado',
  umbralHoras: 2,
  horas: 2,
  now: new Date('2026-06-12T15:00:00-05:00'),
});
assert.equal(muyTemprano.si, false);

const primera = debeAvisarUrgente({
  cfg,
  kind: 'apagado',
  umbralHoras: 2,
  horas: 4,
  avisosUrgentesCount: 0,
  now: new Date('2026-06-12T15:00:00-05:00'),
});
assert.equal(primera.si, true);
assert.equal(primera.tipo, 'primera');

const esperaRec = debeAvisarUrgente({
  cfg,
  kind: 'apagado',
  umbralHoras: 2,
  horas: 5,
  avisosUrgentesCount: 1,
  avisoUrgenteAt: '2026-06-12T14:00:00-05:00',
  avisoUrgenteUltimoAt: '2026-06-12T14:00:00-05:00',
  now: new Date('2026-06-12T15:30:00-05:00'),
});
assert.equal(esperaRec.si, false);

const rec1 = debeAvisarUrgente({
  cfg,
  kind: 'apagado',
  umbralHoras: 2,
  horas: 6,
  avisosUrgentesCount: 1,
  avisoUrgenteAt: '2026-06-12T12:00:00-05:00',
  avisoUrgenteUltimoAt: '2026-06-12T12:00:00-05:00',
  now: new Date('2026-06-12T14:05:00-05:00'),
});
assert.equal(rec1.si, true);
assert.equal(rec1.tipo, 'recordatorio');
assert.equal(rec1.numeroRecordatorio, 1);

const rec2 = debeAvisarUrgente({
  cfg,
  kind: 'apagado',
  umbralHoras: 2,
  horas: 7.1,
  avisosUrgentesCount: 2,
  avisoUrgenteUltimoAt: '2026-06-12T14:00:00-05:00',
  now: new Date('2026-06-12T15:05:00-05:00'),
});
assert.equal(rec2.si, true);
assert.equal(rec2.numeroRecordatorio, 2);

const fueraMargen = debeAvisarUrgente({
  cfg,
  kind: 'fuera_rango',
  umbralHoras: 2,
  horas: 4,
  caja: { ret: -14, min: -25, max: -15 },
  now: new Date('2026-06-12T15:00:00-05:00'),
});
assert.equal(fueraMargen.si, false);

const rangoGrave = debeAvisarUrgente({
  cfg,
  kind: 'fuera_rango',
  umbralHoras: 2,
  horas: 4,
  caja: { ret: -5, min: -25, max: -15 },
  now: new Date('2026-06-12T15:00:00-05:00'),
});
assert.equal(rangoGrave.si, true);

assert.equal(enVentanaAvisoUrgente(au, new Date('2026-06-12T01:00:00-05:00')), false);
const noche = debeAvisarUrgente({
  cfg,
  kind: 'apagado',
  umbralHoras: 2,
  horas: 5,
  now: new Date('2026-06-12T01:00:00-05:00'),
});
assert.equal(noche.diferir, true);

assert.equal(
  tocaEvaluarUrgente(
    { avisosUrgentesCount: 0 },
    { horas: 4, umbralHoras: 2, now: new Date('2026-06-12T15:00:00-05:00') }
  ),
  true
);

console.log('aviso-urgente-ok');
