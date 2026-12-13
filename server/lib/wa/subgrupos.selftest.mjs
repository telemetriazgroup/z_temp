/**
 * Subgrupos lógicos: partición sin solapes, etiqueta en mensaje, cadena urgente.
 */
import assert from 'node:assert/strict';
import {
  expandirCadenaLlamada,
  listaNumerosRespaldo,
  normalizarAvisoUrgente,
  payloadLlamadaApi,
} from './avisoUrgente.js';
import {
  avisoUrgenteParaEquipo,
  normalizarSubgrupos,
  subgrupoDeEquipo,
  textoEtiquetaSubgrupo,
} from './gruposAlerta.js';

const rowKeys = ['TERMOKING-a', 'TERMOKING-b', 'TERMOKING-c', 'TERMOKING-d'];

const subs = normalizarSubgrupos(
  [
    {
      id: 'sg_norte',
      nombre: 'Zona Norte',
      etiqueta: 'Zona Norte',
      rowKeys: ['TERMOKING-a', 'TERMOKING-b', 'TERMOKING-a'],
      avisoUrgente: {
        contactos: [
          {
            nombre: 'Luis',
            telefono: '51911111111',
            alcance: 'ambos',
            numerosRespaldo: [
              '51922222222',
              '51933333333',
              '51944444444',
              '51955555555',
              '51966666666',
            ],
          },
        ],
      },
    },
    {
      nombre: 'Zona Sur',
      rowKeys: ['TERMOKING-b', 'TERMOKING-c'], // b ya tomado → solo c
    },
  ],
  rowKeys
);

assert.equal(subs.length, 2);
assert.deepEqual(subs[0].rowKeys, ['TERMOKING-a', 'TERMOKING-b']);
assert.deepEqual(subs[1].rowKeys, ['TERMOKING-c']);
assert.equal(subs[0].etiqueta, 'Zona Norte');
assert.ok(subs[1].id);
assert.equal(subs[0].avisoUrgente.contactos[0].numerosRespaldo.length, 4);

const cfg = {
  avisoUrgente: normalizarAvisoUrgente({
    activo: true,
    webhookUrl: 'https://example.test/hook',
    contactos: [{ telefono: '51999999999', alcance: 'ambos' }],
  }),
  subgrupos: subs,
};

assert.equal(subgrupoDeEquipo(cfg, 'TERMOKING-a')?.id, 'sg_norte');
assert.equal(subgrupoDeEquipo(cfg, 'TERMOKING-d'), null);
assert.equal(textoEtiquetaSubgrupo(subs[0]), '*[Zona Norte]*');

const auA = avisoUrgenteParaEquipo(cfg, 'TERMOKING-a');
assert.equal(auA.contactos[0].telefono, '51911111111');
assert.equal(auA.webhookUrl, 'https://example.test/hook');

const auD = avisoUrgenteParaEquipo(cfg, 'TERMOKING-d');
assert.equal(auD.contactos[0].telefono, '51999999999');

const resp = listaNumerosRespaldo(
  ['51922222222', '51911111111', '51933333333', 'x', '51944444444', '51955555555'],
  '51911111111'
);
assert.deepEqual(resp, ['51922222222', '51933333333', '51944444444', '51955555555']);

const cadena = expandirCadenaLlamada({
  nombre: 'Luis',
  telefono: '51911111111',
  alcance: 'ambos',
  numerosRespaldo: ['51922222222', '51933333333', '51944444444', '51955555555'],
});
assert.equal(cadena.length, 1);
assert.equal(cadena[0].telefono, '51911111111');
assert.deepEqual(cadena[0].numerosRespaldo, [
  '51922222222',
  '51933333333',
  '51944444444',
  '51955555555',
]);

const payload = payloadLlamadaApi(
  { duracionSeg: 30, timbreSeg: 30, enviarMensaje: true },
  {
    mensaje:
      'Hola comercial. Evento (APAGADO) CENCOSUD 2 DE MAYO. Validar operaciones del cliente por favor.',
    numero: '51924242134',
    numerosRespaldo: ['51922464680', '51945017708', '51929105967', '51929467505'],
  }
);
assert.equal(payload.numero, '51924242134');
assert.ok(!('numeros' in payload));
assert.ok(!('numero_respaldo' in payload));
assert.deepEqual(payload.numeros_respaldo, [
  '51922464680',
  '51945017708',
  '51929105967',
  '51929467505',
]);
assert.equal(payload.duracion_seg, 30);
assert.equal(payload.timbre_seg, 30);
assert.equal(payload.enviar_mensaje, true);

console.log('subgrupos-ok', {
  norte: subs[0].rowKeys.length,
  sur: subs[1].rowKeys.length,
  payload,
});
