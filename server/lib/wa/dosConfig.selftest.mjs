import assert from 'node:assert/strict';
import { umbralDeEquipo, usaConfiguracionSegunda } from './gruposAlerta.js';

const cfg = {
  segundaActiva: false,
  umbralFueraRango: 2,
  umbralApagado: 2,
  umbralFueraLinea: 3,
  umbralFueraRango2: 4,
  umbralApagado2: 4,
  umbralFueraLinea2: 6,
  rowKeys: ['A', 'B'],
  rowKeysSegunda: ['A'],
};

assert.equal(usaConfiguracionSegunda(cfg, 'A'), false);
assert.equal(umbralDeEquipo(cfg, 'fuera_rango', 'A'), 2);
assert.equal(umbralDeEquipo(cfg, 'fuera_rango', 'B'), 2);

cfg.segundaActiva = true;
assert.equal(usaConfiguracionSegunda(cfg, 'A'), true);
assert.equal(usaConfiguracionSegunda(cfg, 'B'), false);
assert.equal(umbralDeEquipo(cfg, 'fuera_rango', 'A'), 4);
assert.equal(umbralDeEquipo(cfg, 'fuera_rango', 'B'), 2);
assert.equal(umbralDeEquipo(cfg, 'apagado', 'A'), 4);
assert.equal(umbralDeEquipo(cfg, 'apagado', 'B'), 2);
assert.equal(umbralDeEquipo(cfg, 'fuera_linea', 'A'), 6);
assert.equal(umbralDeEquipo(cfg, 'fuera_linea', 'B'), 3);

console.log('dos-config-ok');
