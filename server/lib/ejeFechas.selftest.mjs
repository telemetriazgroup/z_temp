import assert from 'node:assert/strict';
import { marcasEjeFechas, tramosCondicion } from './ejeFechas.js';

const lima = (iso) => new Date(`${iso}-05:00`).getTime();

const doce = marcasEjeFechas(lima('2026-11-21T13:13:00'), lima('2026-11-22T01:13:00'), 16);
assert.equal(doce[0].texto, '21 nov');
assert.equal(doce[0].fecha, true);
assert.equal(doce.some((m) => m.texto === '22 nov'), true);
assert.equal(doce.filter((m) => m.fecha).every((m) => /^\d{1,2} [a-z]{3}$/.test(m.texto)), true);
assert.equal(doce.filter((m) => !m.fecha).every((m) => /^\d{2}:\d{2}$/.test(m.texto)), true);

const mismoDia = marcasEjeFechas(lima('2026-11-21T08:00:00'), lima('2026-11-21T14:00:00'), 16);
assert.equal(mismoDia.filter((m) => m.fecha).length, 1);
assert.equal(mismoDia[0].texto, '21 nov');
assert.equal(mismoDia.some((m) => m.texto === '10:00' || m.texto === '12:00'), true);

const exacto = marcasEjeFechas(lima('2026-11-21T00:00:00'), lima('2026-11-21T08:00:00'), 16);
assert.equal(exacto[0].texto, '21 nov');
assert.equal(exacto.some((m) => m.texto === '02:00'), true);
assert.equal(exacto.some((m) => m.texto === '04:00'), true);
assert.equal(exacto.some((m) => m.texto === '06:00'), true);

const largo = marcasEjeFechas(lima('2026-11-25T23:56:00'), lima('2026-11-28T11:56:00'), 32);
assert.equal(largo.some((m) => m.texto === '04:00'), true);
assert.equal(largo.some((m) => m.texto === '06:00'), true);
assert.equal(largo.some((m) => m.texto === '08:00'), true);

const t0 = lima('2026-11-21T08:00:00');
const tramos = tramosCondicion(
  [
    { t: t0, apagado: false, fuera: true },
    { t: t0 + 3600000, apagado: false, fuera: true },
    { t: t0 + 2 * 3600000, apagado: false, fuera: false },
    { t: t0 + 3 * 3600000, apagado: true, fuera: false },
  ],
  t0 + 4 * 3600000
);
assert.equal(tramos.length, 2);
assert.equal(tramos[0].tipo, 'fuera');
assert.equal(tramos[0].hasta, t0 + 2 * 3600000);
assert.equal(tramos[1].tipo, 'apagado');
assert.equal(tramos[1].hasta, t0 + 4 * 3600000);

const min90 = 90 * 60 * 1000;
const largos = tramosCondicion(
  [
    { t: t0, apagado: false, fuera: true },
    { t: t0 + 60 * 60 * 1000, apagado: false, fuera: false },
    { t: t0 + 2 * 3600000, apagado: false, fuera: true },
    { t: t0 + 2 * 3600000 + min90, apagado: false, fuera: false },
    { t: t0 + 5 * 3600000, apagado: true, fuera: false },
    { t: t0 + 5 * 3600000 + min90 + 60 * 1000, apagado: false, fuera: false },
  ],
  t0 + 8 * 3600000,
  min90
);
assert.equal(largos.length, 1);
assert.equal(largos[0].tipo, 'apagado');
assert.ok(largos[0].hasta - largos[0].desde > min90);

console.log('eje-fechas ok');
