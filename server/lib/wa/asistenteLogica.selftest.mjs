import assert from 'node:assert/strict';
import {
  clasificarTendencia,
  decidirPrealertaPrimera,
  decidirSeguimiento,
  distanciaAlBorde,
  esNombre4G,
  fraseMovimiento,
  reconocerAtencion,
  textoContinuacion,
} from './asistenteLogica.js';

const min = -28;
const max = -12;
assert.equal(distanciaAlBorde(5, min, max), 17);
assert.equal(distanciaAlBorde(-2, min, max), 10);
assert.equal(distanciaAlBorde(-11, min, max), 1);
assert.equal(distanciaAlBorde(-11.9, min, max), 0.1);
assert.equal(distanciaAlBorde(-20, min, max), 0);

const t0 = new Date('2026-11-30T15:00:00-05:00');
const hora = 60 * 60 * 1000;
const media = 30 * 60 * 1000;

function puntos(valores, hasta) {
  return valores.map((ret, i) => ({
    ret,
    t: hasta.getTime() - (valores.length - 1 - i) * 10 * 60 * 1000,
  }));
}

function caso(now, retorno, valores, extra) {
  const tendencia = clasificarTendencia({
    muestras: puntos(valores, now),
    retornoActual: retorno,
    min,
    max,
    distanciaAviso: extra.distanciaAviso,
    distanciaEspera: extra.distanciaEspera,
  });
  return decidirSeguimiento({
    now,
    enVentana: true,
    kind: 'fuera_rango',
    ultimoAvisoAt: extra.ultimoAvisoAt,
    ultimaGraficaAt: extra.ultimaGraficaAt,
    esperas: extra.esperas || 0,
    proximaRevision: extra.proximaRevision || null,
    tendencia,
  });
}

const primeraHora = new Date(t0.getTime() + hora);
const baja = caso(primeraHora, -2, [2, 0, -2], {
  distanciaAviso: 17,
  ultimoAvisoAt: t0,
  ultimaGraficaAt: t0,
});
assert.equal(baja.accion, 'espera');
assert.equal(baja.esperas, 1);

const segunda = new Date(primeraHora.getTime() + media);
const cerca = caso(segunda, -11, [-6, -8, -11], {
  distanciaAviso: 17,
  distanciaEspera: 10,
  ultimoAvisoAt: t0,
  ultimaGraficaAt: t0,
  esperas: 1,
  proximaRevision: segunda,
});
assert.equal(cerca.accion, 'espera');
assert.equal(cerca.esperas, 2);

const tercera = new Date(segunda.getTime() + media);
const ultima = caso(tercera, -11.9, [-11.2, -11.5, -11.9], {
  distanciaAviso: 17,
  distanciaEspera: 1,
  ultimoAvisoAt: t0,
  ultimaGraficaAt: t0,
  esperas: 2,
  proximaRevision: tercera,
});
assert.equal(ultima.accion, 'espera');
assert.equal(ultima.esperas, 3);

const agotada = new Date(tercera.getTime() + media);
const avisa = caso(agotada, -11.5, [-11.7, -11.6, -11.5], {
  distanciaAviso: 17,
  distanciaEspera: 0.1,
  ultimoAvisoAt: t0,
  ultimaGraficaAt: t0,
  esperas: 3,
  proximaRevision: agotada,
});
assert.equal(avisa.accion, 'texto');
assert.equal(avisa.critico, false);

const empeora = caso(primeraHora, 8, [5, 7, 8], {
  distanciaAviso: 17,
  ultimoAvisoAt: t0,
  ultimaGraficaAt: t0,
});
assert.equal(empeora.accion, 'texto');
assert.equal(empeora.critico, false);

const critica = caso(new Date(t0.getTime() + 3 * hora), 8, [5, 7, 8], {
  distanciaAviso: 17,
  ultimoAvisoAt: new Date(t0.getTime() + 2 * hora),
  ultimaGraficaAt: t0,
});
assert.equal(critica.accion, 'grafica');
assert.equal(critica.critico, true);

const pocas = caso(primeraHora, -2, [-2], {
  distanciaAviso: 17,
  ultimoAvisoAt: t0,
  ultimaGraficaAt: t0,
});
assert.equal(pocas.accion, 'texto');

const callado = decidirSeguimiento({
  now: primeraHora,
  enVentana: true,
  kind: 'fuera_rango',
  ultimoAvisoAt: t0,
  ultimaGraficaAt: t0,
  silencioHasta: new Date(t0.getTime() + 3 * hora),
  tendencia: { sentido: 'aleja', empeora: true, zonaCercana: false, masCerca: false },
});
assert.equal(callado.accion, 'nada');

const fuera = decidirSeguimiento({
  now: primeraHora,
  enVentana: false,
  kind: 'fuera_rango',
  ultimoAvisoAt: t0,
  ultimaGraficaAt: t0,
  tendencia: { sentido: 'aleja', empeora: true },
});
assert.equal(fuera.accion, 'nada');

const temprano = decidirSeguimiento({
  now: new Date(t0.getTime() + 20 * 60 * 1000),
  enVentana: true,
  kind: 'apagado',
  ultimoAvisoAt: t0,
  ultimaGraficaAt: t0,
});
assert.equal(temprano.accion, 'nada');

const texto = textoContinuacion({ retorno: -11.5, suministro: -14, critico: false, distanciaAntes: 17, distanciaAhora: 10, n: 0 });
assert.equal(texto.includes('El evento continúa.'), true);
assert.equal(texto.includes('Se acercó 7.0 °C al rango.'), true);
assert.match(texto, /\?/);
const texto2 = textoContinuacion({ retorno: -11.5, suministro: -14, distanciaAntes: 17, distanciaAhora: 10, n: 1 });
assert.equal(texto2.includes('El evento continúa.'), false);
assert.notEqual(texto, texto2);
const alejado = textoContinuacion({ retorno: 8, suministro: 6, distanciaAntes: 17, distanciaAhora: 21 });
assert.equal(alejado.includes('Se alejó 4.0 °C del rango.'), true);
assert.equal(alejado.includes('crítica'), false);
assert.equal(fraseMovimiento(17, 17.1), 'Sigue a la misma distancia del rango.');
const grave = textoContinuacion({ retorno: 8, suministro: 6, critico: true, retornoAntes: 5, distanciaAntes: 17, distanciaAhora: 21 });
assert.match(grave, /crítica/);
assert.equal(grave.includes('Se alejó 4.0 °C del rango.'), true);
const apagadoSeg = textoContinuacion({ kind: 'apagado', n: 0, horas: 6 });
assert.match(apagadoSeg, /APAGADO/);
assert.equal(apagadoSeg.includes('Retorno'), false);

const ayacucho = [{ rowKey: 'a', nombre: 'ZGRU102020 PLAZA VEA AYACUCHO' }];
const dos = [
  { rowKey: 'a', nombre: 'ZGRU102020 PLAZA VEA AYACUCHO' },
  { rowKey: 'b', nombre: 'ZGRU102021 PLAZA VEA SURCO' },
];
assert.equal(reconocerAtencion('plaza vea ayacucho cliente no responde', ayacucho).tipo, 'uno');
assert.equal(reconocerAtencion('ayacuchi sin respuesta de tienda', ayacucho).rowKeys[0], 'a');
assert.equal(reconocerAtencion('zgru102020 ya llamamos', dos).rowKeys[0], 'a');
assert.equal(reconocerAtencion('plaza vea revisen', dos).tipo, 'varios');
assert.equal(reconocerAtencion('cliente no responde', ayacucho).tipo, 'ninguno');

assert.equal(esNombre4G('ZGRU7500118 4G TOTTUS 3XL Chosica'), true);
assert.equal(esNombre4G('ZGRU517570 PLAZA VEA VENTANILLA'), false);
assert.equal(esNombre4G('equipo 4 g sur'), true);

// Prealerta: set −25, rango −35…−15; retorno −5.6 → 9.4 °C del borde → espera
const pre1 = decidirPrealertaPrimera({
  now: t0,
  distancia: distanciaAlBorde(-5.6, -35, -15),
  sentido: 'acerca',
  etapa: 0,
});
assert.equal(pre1.accion, 'espera');
assert.equal(pre1.etapa, 1);
assert.equal(distanciaAlBorde(-5.6, -35, -15), 9.4);

// Tras 30 min a −11 → 4 °C del borde → segunda espera
const tPre2 = new Date(t0.getTime() + media);
const pre2 = decidirPrealertaPrimera({
  now: tPre2,
  distancia: distanciaAlBorde(-11, -35, -15),
  sentido: 'igual',
  etapa: 1,
  proximaRevision: tPre2,
});
assert.equal(pre2.accion, 'espera');
assert.equal(pre2.etapa, 2);

// Lejos del borde (>10 °C) → avisar ya
const preLejos = decidirPrealertaPrimera({
  now: t0,
  distancia: 17,
  sentido: 'igual',
  etapa: 0,
});
assert.equal(preLejos.accion, 'avisar');

// Se aleja → avisar aunque esté cerca
const preAleja = decidirPrealertaPrimera({
  now: t0,
  distancia: 8,
  sentido: 'aleja',
  empeora: true,
  etapa: 0,
});
assert.equal(preAleja.accion, 'avisar');

// Agotadas las dos esperas → avisar
const preFin = decidirPrealertaPrimera({
  now: new Date(tPre2.getTime() + media),
  distancia: 3,
  sentido: 'igual',
  etapa: 2,
  proximaRevision: new Date(tPre2.getTime() + media),
});
assert.equal(preFin.accion, 'avisar');

console.log('asistente-ok');
