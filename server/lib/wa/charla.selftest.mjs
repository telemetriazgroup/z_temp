import assert from 'node:assert/strict';
import { dentroDeVentana, leerAjustesWa } from './ajustes.js';

const minuto = 60_000;
assert.equal(dentroDeVentana(1_000, 1_000 + minuto, minuto), true);
assert.equal(dentroDeVentana(1_000, 1_000 + minuto + 1, minuto), false);
assert.equal(dentroDeVentana(1_000, 1_500, minuto), true);
assert.equal(leerAjustesWa().charlaMin >= 1, true);
assert.equal(leerAjustesWa().charlaMin <= 30, true);

console.log('charla-ok');
