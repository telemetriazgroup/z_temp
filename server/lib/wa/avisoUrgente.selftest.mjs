import assert from 'node:assert/strict';
import {
  debeAvisarUrgente,
  fueraDeRangoUrgente,
  mensajeUrgenteWebhook,
  numeroParaWebhook,
  rangoUrgente,
} from './avisoUrgente.js';

const banda = rangoUrgente(-25, -15, 3);
assert.equal(banda.min, -28);
assert.equal(banda.max, -12);

assert.equal(fueraDeRangoUrgente(-20, -25, -15, 3), false);
assert.equal(fueraDeRangoUrgente(-14, -25, -15, 3), false); // fuera normal pero dentro extendido
assert.equal(fueraDeRangoUrgente(-11, -25, -15, 3), true); // grave
assert.equal(fueraDeRangoUrgente(-29, -25, -15, 3), true);

assert.equal(numeroParaWebhook('51929467505'), '929467505');
assert.equal(numeroParaWebhook('929467505'), '929467505');

const cfg = {
  avisoUrgente: {
    activo: true,
    webhookUrl: 'https://example.com/hook',
    webhookKey: 'secret',
    telefono: '929467505',
    margenC: 3,
    duracionSeg: 30,
  },
  nombre: 'ASISTENCIAS',
};

const noEspera = debeAvisarUrgente({
  cfg,
  kind: 'fuera_rango',
  decisionAccion: 'grafica',
  esperasHechas: 0,
  caja: { ret: -5, min: -25, max: -15 },
});
assert.equal(noEspera.si, false);

const grave = debeAvisarUrgente({
  cfg,
  kind: 'fuera_rango',
  decisionAccion: 'grafica',
  esperasHechas: 2,
  caja: { ret: -5, min: -25, max: -15 },
});
assert.equal(grave.si, true);

const leve = debeAvisarUrgente({
  cfg,
  kind: 'fuera_rango',
  decisionAccion: 'texto',
  esperasHechas: 2,
  caja: { ret: -14, min: -25, max: -15 },
});
assert.equal(leve.si, false);

const apagado = debeAvisarUrgente({
  cfg,
  kind: 'apagado',
  decisionAccion: 'texto',
  esperasHechas: 0,
});
assert.equal(apagado.si, true);

const msg = mensajeUrgenteWebhook({
  nombre: 'ZGRU TEST',
  kind: 'fuera_rango',
  horas: 6,
  retorno: -5,
  set: -25,
  distancia: 10,
  grupo: 'ASISTENCIAS',
});
assert.match(msg, /urgente/i);
assert.match(msg, /ZGRU TEST/);

console.log('aviso-urgente-ok');
