import assert from 'node:assert/strict';
import { puntosCada10Min } from './consultaEquipo.js';

const base = new Date('2026-11-28T12:00:00-05:00').getTime();
const finos = [];
for (let i = 0; i < 220; i += 1) {
  finos.push({ at: new Date(base - i * 60 * 1000).toISOString(), ret: i });
}
const veinte = puntosCada10Min(finos, 20);
assert.equal(veinte.length, 20);
const separados = veinte.slice(1).every((p, i) => {
  const delta = new Date(veinte[i].at).getTime() - new Date(p.at).getTime();
  return delta >= 9 * 60 * 1000 && delta <= 11 * 60 * 1000;
});
assert.equal(separados, true);
assert.equal(new Date(veinte[0].at).getTime() > new Date(veinte[19].at).getTime(), true);

console.log('muestra-10 ok');
