import assert from 'node:assert/strict';
import { temperaturaCajaValida } from '../lecturasValidas.js';
import { rowEnRangoTemperaturaParaAlerta } from '../historicalTelemetry.js';
import { textoRecuperacionGrupo } from './cobertura.js';

assert.equal(temperaturaCajaValida(693.9), null);
assert.equal(temperaturaCajaValida(120.1), null);
assert.equal(temperaturaCajaValida(120), 120);
assert.equal(temperaturaCajaValida(-20.8), -20.8);
assert.equal(temperaturaCajaValida(-46), null);
assert.equal(temperaturaCajaValida('693.9'), null);

assert.equal(
  rowEnRangoTemperaturaParaAlerta(
    { return_air: 693.9, set_point: -20, power_state: 1, codigo: 'TERMOKING' },
    null
  ),
  null
);
assert.equal(
  rowEnRangoTemperaturaParaAlerta(
    { return_air: 12, set_point: -20, power_state: 1, codigo: 'TERMOKING' },
    null
  ),
  false
);

const rango = textoRecuperacionGrupo({
  kind: 'fuera_rango',
  horas: 5.8,
  desde: '30/11 04:12',
  hasta: '30/11 10:00',
  ahora: 'conexión ONLINE · retorno -4.2 °C',
});
assert.match(rango, /Ya volvió a rango/);
assert.match(rango, /5\.8 h/);
assert.match(rango, /30\/11 04:12/);
assert.match(rango, /retorno -4\.2 °C/);

const cobertura = textoRecuperacionGrupo({
  kind: 'fuera_linea',
  horas: 3.2,
  desde: '30/11 08:00',
  hasta: '30/11 11:12',
  ahora: 'conexión ONLINE',
});
assert.match(cobertura, /Ya volvió la cobertura/);
assert.match(cobertura, /3\.2 h/);

console.log('recuperacion-ok');
