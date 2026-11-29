import assert from 'node:assert/strict';
import { listTelemetrySources, resumenFlota, urlDeFlota } from './telemetry.js';

const tunel = urlDeFlota('http://161.132.53.51:9051', '/Tunel/ultimo_estado_dispositivos/');
const termo = urlDeFlota('http://161.132.53.51:9051', '/TermoKing/ultimo_estado_dispositivos/');
const star2 = urlDeFlota('http://161.132.53.51:9051', '/Starcool/dispositivos/');
const legado = urlDeFlota('http://161.132.206.104:9112', '/Starcool/ultimo_estado_dispositivos/');

for (const url of [tunel, termo, star2]) {
  const u = new URL(url);
  assert.equal(u.port, '9051');
  assert.equal(u.searchParams.get('view'), 'full');
}
assert.equal(new URL(legado).searchParams.get('view'), null);
assert.equal(new URL(legado).port, '9112');

const sources = listTelemetrySources();
assert.equal(sources.length, 4);
for (const source of sources) {
  const u = new URL(source.url);
  if (source.codigo === 'STARCOOL') assert.equal(u.searchParams.get('view'), null);
  else assert.equal(u.searchParams.get('view'), 'full', source.codigo);
}

const resumen = resumenFlota({
  total_dispositivos: 80,
  online: 40,
  wait: 10,
  offline: 30,
  en_defrost: 2,
  power_on: 50,
  power_off: 20,
});
assert.deepEqual(resumen, {
  total: 80,
  online: 40,
  wait: 10,
  offline: 30,
  enDefrost: 2,
  powerOn: 50,
  powerOff: 20,
});
assert.equal(resumenFlota(null), null);

console.log('telemetry-view ok');
