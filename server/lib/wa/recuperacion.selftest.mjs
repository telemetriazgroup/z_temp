import assert from 'node:assert/strict';
import { temperaturaCajaValida } from '../lecturasValidas.js';
import {
  effectiveEnRangoAlertaFromDispositivo,
  enRangoTemperaturaAlertaFromDispositivo,
  rowEnRangoTemperaturaParaAlerta,
} from '../historicalTelemetry.js';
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

// Caso ZGRU5192027: set -20, retorno 10.7, rango correo 8 bajo / 10 sobre → borde -10.
// NO está en rango; el cierre de WhatsApp no debe tratarlo como recuperación.
const casoChincha = {
  codigo: 'TERMOKING',
  en_defrost: true,
  ultimo_dato: {
    return_air: 10.7,
    temp_supply_1: 6.6,
    set_point: -20,
    power_state: 1,
    codigo: 'TERMOKING',
  },
};
const rangoCustom = { useRangoPersonalizado: true, margenInferior: 8, margenSuperior: 10 };
assert.equal(
  enRangoTemperaturaAlertaFromDispositivo(casoChincha, rangoCustom),
  false
);
assert.equal(
  rowEnRangoTemperaturaParaAlerta(
    { return_air: 10.7, set_point: -20, power_state: 1, codigo: 'TERMOKING' },
    rangoCustom
  ),
  false
);
// Trampa histórica: effective + defrost devolvía true y disparaba «Ya volvió a rango».
assert.equal(
  effectiveEnRangoAlertaFromDispositivo(casoChincha, rangoCustom),
  true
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
