import assert from 'node:assert/strict';
import { cubreVentanaAlerta } from './recientes.js';

const H = 60 * 60 * 1000;
assert.equal(cubreVentanaAlerta(11 * H, 12 * H), true);
assert.equal(cubreVentanaAlerta(4 * H, 12 * H), false);
assert.equal(cubreVentanaAlerta(2 * H, 3 * H), true);
assert.equal(cubreVentanaAlerta(20 * 60 * 1000, 3 * H), false);
assert.equal(cubreVentanaAlerta(0, 12 * H), false);

console.log('ventana-alerta ok');
