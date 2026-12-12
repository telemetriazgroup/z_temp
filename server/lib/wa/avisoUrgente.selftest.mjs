import assert from 'node:assert/strict';
import {
  contactoAplicaAKind,
  debeAvisarUrgente,
  enVentanaAvisoUrgente,
  fueraDeRangoUrgente,
  horasTrasPrimerAvisoGrupo,
  mensajeUrgenteWebhook,
  nombreParaAudio,
  normalizarAvisoUrgente,
  tocaEvaluarUrgente,
} from './avisoUrgente.js';

assert.equal(horasTrasPrimerAvisoGrupo(2), 2);
assert.equal(horasTrasPrimerAvisoGrupo(3), 3);

const limpio = nombreParaAudio(
  'ZGRU3130911 4G DONOFRIO HELADOS S.A. METRO SAN MIGUEL 10020263499 919866364'
);
assert.equal(limpio, 'DONOFRIO HELADOS METRO SAN MIGUEL');
assert.doesNotMatch(limpio, /\bS\.A\b/i);

const limpioMmau = nombreParaAudio('MMAU12345 PLAZA VEA SURCO.');
assert.equal(limpioMmau, 'PLAZA VEA SURCO');
assert.doesNotMatch(limpioMmau, /MMAU/i);

assert.equal(contactoAplicaAKind({ alcance: 'apagado' }, 'fuera_linea'), true);
assert.equal(contactoAplicaAKind({ alcance: 'apagado' }, 'fuera_rango'), false);

assert.equal(fueraDeRangoUrgente(-5, -25, -15, 3), true);

const au = normalizarAvisoUrgente({
  activo: true,
  webhookUrl: 'https://example.com/hook',
  contactos: [{ nombre: 'Luis', telefono: '929467505', alcance: 'ambos' }],
  horaDesde: 6,
  horaHasta: 23,
});
const cfg = { avisoUrgente: au };

// Sin primer aviso al grupo → no llama, aunque el evento lleve 10 h.
const sinGrupo = debeAvisarUrgente({
  cfg,
  kind: 'apagado',
  umbralHoras: 2,
  horas: 10,
  avisosUrgentesCount: 0,
  primerAvisoGrupoAt: null,
  now: new Date('2026-06-12T15:00:00-05:00'),
});
assert.equal(sinGrupo.si, false);
assert.match(sinGrupo.motivo, /primer aviso al grupo/i);

// Aviso al grupo hace 30 min → aún no.
const temprano = debeAvisarUrgente({
  cfg,
  kind: 'apagado',
  umbralHoras: 2,
  horas: 5,
  avisosUrgentesCount: 0,
  primerAvisoGrupoAt: '2026-06-12T14:30:00-05:00',
  now: new Date('2026-06-12T15:00:00-05:00'),
});
assert.equal(temprano.si, false);
assert.match(temprano.motivo, /faltan/i);

// Aviso al grupo hace 2 h → sí primera llamada (aunque horas evento = 2.1).
const primera = debeAvisarUrgente({
  cfg,
  kind: 'apagado',
  umbralHoras: 2,
  horas: 2.1,
  avisosUrgentesCount: 0,
  primerAvisoGrupoAt: '2026-06-12T13:00:00-05:00',
  now: new Date('2026-06-12T15:00:00-05:00'),
});
assert.equal(primera.si, true);
assert.equal(primera.tipo, 'primera');

// Caso bug: evento lleva 6 h pero el aviso al grupo fue hace 10 min → NO urgente.
const bugEvitar = debeAvisarUrgente({
  cfg,
  kind: 'apagado',
  umbralHoras: 2,
  horas: 6,
  avisosUrgentesCount: 0,
  primerAvisoGrupoAt: '2026-06-12T14:50:00-05:00',
  now: new Date('2026-06-12T15:00:00-05:00'),
});
assert.equal(bugEvitar.si, false);

const rec1 = debeAvisarUrgente({
  cfg,
  kind: 'apagado',
  umbralHoras: 2,
  horas: 6,
  avisosUrgentesCount: 1,
  avisoUrgenteAt: '2026-06-12T12:00:00-05:00',
  avisoUrgenteUltimoAt: '2026-06-12T12:00:00-05:00',
  primerAvisoGrupoAt: '2026-06-12T10:00:00-05:00',
  now: new Date('2026-06-12T14:05:00-05:00'),
});
assert.equal(rec1.si, true);
assert.equal(rec1.numeroRecordatorio, 1);

assert.equal(
  tocaEvaluarUrgente(
    { abierto: true, at: '2026-06-12T13:00:00-05:00', primerAvisoAt: '2026-06-12T13:00:00-05:00', avisosUrgentesCount: 0 },
    { umbralHoras: 2, now: new Date('2026-06-12T15:00:00-05:00') }
  ),
  true
);
assert.equal(
  tocaEvaluarUrgente(
    { abierto: true, at: '2026-06-12T14:50:00-05:00', avisosUrgentesCount: 0 },
    { umbralHoras: 2, now: new Date('2026-06-12T15:00:00-05:00') }
  ),
  false
);

const rangoOk = debeAvisarUrgente({
  cfg,
  kind: 'fuera_rango',
  umbralHoras: 2,
  horas: 4,
  caja: { ret: -5, min: -25, max: -15 },
  primerAvisoGrupoAt: '2026-06-12T13:00:00-05:00',
  now: new Date('2026-06-12T15:00:00-05:00'),
});
assert.equal(rangoOk.si, true);

assert.equal(enVentanaAvisoUrgente(au, new Date('2026-06-12T01:00:00-05:00')), false);

const msg = mensajeUrgenteWebhook({
  nombre: limpio,
  kind: 'apagado',
  persona: 'Luis',
  horas: 4,
});
assert.match(msg, /Hola Luis/);
assert.match(msg, /APAGADO/);
assert.match(msg, /Validar operaciones del cliente por favor/i);
assert.doesNotMatch(msg, /Revisar de inmediato/i);

const msgRango = mensajeUrgenteWebhook({
  nombre: limpio,
  kind: 'fuera_rango',
  horas: 4,
});
assert.match(msgRango, /Revisar de inmediato por favor/i);
assert.doesNotMatch(msgRango, /Validar operaciones/i);

const msgCob = mensajeUrgenteWebhook({
  nombre: limpio,
  kind: 'fuera_linea',
});
assert.match(msgCob, /Validar operaciones del cliente por favor/i);

console.log('aviso-urgente-ok');
