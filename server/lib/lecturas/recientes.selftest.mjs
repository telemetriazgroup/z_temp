import assert from 'node:assert/strict';
import { debeRellenar } from './recientes.js';

const H11 = 11 * 60 * 60 * 1000;
assert.equal(debeRellenar(H11, false), false);
assert.equal(debeRellenar(H11 - 1, false), true);
assert.equal(debeRellenar(0, false), true);
assert.equal(debeRellenar(0, true), false);
console.log('lecturas-recientes ok');
