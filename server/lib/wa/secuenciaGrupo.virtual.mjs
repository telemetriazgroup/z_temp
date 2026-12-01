/**
 * Grupo virtual. No abre WhatsApp.
 * Recorre las secuencias del reloj y comprueba que cada paso deje
 * en el chat solo lo que tocaba, citando la gráfica que ya está.
 */
process.env.WA_VIRTUAL = '1';
import assert from 'node:assert/strict';
import { decidirSeguimiento, horaLimaCorta, textoContinuacion } from './asistenteLogica.js';
import { clasificarFallo, enviosDeApertura, enviosDeSeguimiento, envioDeVuelta } from './entregaGrupo.js';
import {
  entregaDe,
  graficaReciente,
  mensajesDe,
  propioReciente,
  registrarPropio,
  usarHistorialEnMemoria,
  yaEntregada,
} from './historialGrupo.js';
import { adelantarCola, colaPendiente, drenarTodo, encolarTexto, setWaSender, ultimaOmision, vaciarCola } from './outbox.js';

const JID = '1203630virtual@g.us';
const JID_B = '1203630otro@g.us';
const ROW = 'STARCOOL2-866782043513650';
const KIND = 'fuera_rango';
const chat = [];
let seq = 1;
let modoFallo = null;

function imagen(nombre) {
  return { base64: nombre, mimetype: 'image/png', filename: `${nombre}.png` };
}

setWaSender(async (jid, body) => {
  const texto = typeof body === 'string' ? body : body.text;
  const tieneMedia = Boolean(body && typeof body === 'object' && body.media);
  const id = `virtual-${seq++}`;
  const citado = body && typeof body === 'object' ? body.quotedMessageId || null : null;
  if (modoFallo === 'antes') {
    modoFallo = null;
    throw new Error('no salió');
  }
  if (modoFallo === 'cita' && citado) {
    modoFallo = null;
    throw new Error('cita');
  }
  chat.push({ id, jid, texto, tieneMedia, citado });
  registrarPropio({ jid, id, texto, tieneMedia, at: new Date().toISOString() });
  if (modoFallo === 'despues') {
    modoFallo = null;
    throw new Error('sendSeen');
  }
  return { id };
});

function imagenesDe(jid = JID) {
  return chat.filter((m) => m.jid === jid && m.tieneMedia);
}

async function publicar(envios, { fila, nombre }) {
  for (const envio of envios) {
    const job = encolarTexto(JID, envio.texto, {
      esAlerta: true,
      telefono: JID,
      tipo: envio.pieza,
      media: envio.conImagen ? imagen(envio.pieza) : null,
      quotedMessageId: envio.cita ? envio.citar : null,
      clave: envio.clave,
    });
    assert.ok(job, `se perdió el envío ${envio.pieza} de ${nombre}`);
  }
  for (let i = 0; i < 4 && colaPendiente() > 0; i += 1) {
    adelantarCola();
    await drenarTodo();
  }
  assert.equal(colaPendiente(), 0, `quedó un envío sin salir en ${nombre}`);
  fila.push(nombre);
}

function tendencia(sentido, extra = {}) {
  return { sentido, empeora: sentido === 'aleja', zonaCercana: false, masCerca: false, muestras: 3, ...extra };
}

async function main() {
  usarHistorialEnMemoria();
  vaciarCola();
  chat.length = 0;

  assert.equal(clasificarFallo({ tieneMedia: true, intentos: 1, aparecioEnChat: true }).accion, 'entregado');
  assert.equal(clasificarFallo({ tieneMedia: true, intentos: 1, aparecioEnChat: false }).accion, 'reintentar');
  assert.equal(clasificarFallo({ tieneMedia: true, intentos: 2, aparecioEnChat: false }).accion, 'soltar');
  assert.equal(clasificarFallo({ tieneMedia: false, intentos: 1, esCita: true }).sinCita, true);
  assert.equal(clasificarFallo({ tieneMedia: false, intentos: 1 }).accion, 'reintentar');

  const since = '2026-12-01T08:00:00-05:00';
  const t0 = new Date('2026-12-01T10:00:00-05:00');
  const pasos = [];
  const apertura = enviosDeApertura({
    jid: JID,
    rowKey: ROW,
    kind: KIND,
    since,
    texto: 'Primera gráfica ZGRU1026074 retorno 5.0 °C',
    tablaTexto: 'Tabla ZGRU1026074',
  });
  assert.equal(apertura.length, 2);
  await publicar(apertura.map((e) => ({ ...e, citar: null })), { fila: pasos, nombre: 'apertura' });
  assert.equal(imagenesDe().length, 2);
  assert.equal(yaEntregada(apertura[0].clave), true);
  const repetida = encolarTexto(JID, apertura[0].texto, {
    esAlerta: true,
    media: imagen('grafica'),
    clave: apertura[0].clave,
  });
  assert.equal(repetida, null);
  assert.equal(ultimaOmision().motivo, 'ya estaba en el chat');
  assert.equal(imagenesDe().length, 2);

  modoFallo = 'despues';
  const claveFantasma = `${JID}|${ROW}|${KIND}|grafica|fantasma`;
  encolarTexto(JID, 'Primera gráfica ZGRU1026074 retorno 5.0 °C', {
    esAlerta: true,
    media: imagen('grafica'),
    clave: claveFantasma,
  });
  adelantarCola();
  await drenarTodo();
  adelantarCola();
  await drenarTodo();
  assert.equal(chat.filter((m) => m.clave == null && m.texto.startsWith('Primera gráfica')).length, 2);
  assert.equal(entregaDe(claveFantasma).evitado, true);
  assert.equal(imagenesDe().filter((m) => m.texto.startsWith('Primera gráfica')).length, 2);

  const base = {
    kind: KIND,
    enVentana: true,
    ultimoAvisoAt: t0.toISOString(),
    ultimaGraficaAt: t0.toISOString(),
    silencioHasta: null,
    esperas: 0,
    proximaRevision: null,
  };
  const hora = new Date(t0.getTime() + 60 * 60 * 1000);
  const acerca = decidirSeguimiento({
    ...base,
    now: hora,
    tendencia: tendencia('acerca', { distancia: 10 }),
  });
  assert.equal(acerca.accion, 'espera');
  pasos.push('espera');

  const cerca = decidirSeguimiento({
    ...base,
    now: new Date(hora.getTime() + 30 * 60 * 1000),
    esperas: 1,
    proximaRevision: new Date(hora.getTime() + 30 * 60 * 1000).toISOString(),
    tendencia: tendencia('acerca', { zonaCercana: true, masCerca: true, distancia: 1 }),
  });
  assert.equal(cerca.accion, 'espera');
  pasos.push('espera');

  const ultimaEspera = decidirSeguimiento({
    ...base,
    now: new Date(hora.getTime() + 60 * 60 * 1000),
    esperas: 2,
    proximaRevision: new Date(hora.getTime() + 60 * 60 * 1000).toISOString(),
    tendencia: tendencia('acerca', { zonaCercana: true, masCerca: true, distancia: 0.1 }),
  });
  assert.equal(ultimaEspera.accion, 'espera');
  pasos.push('espera');

  const textoHora = decidirSeguimiento({
    ...base,
    now: new Date(hora.getTime() + 90 * 60 * 1000),
    esperas: 3,
    proximaRevision: new Date(hora.getTime() + 90 * 60 * 1000).toISOString(),
    tendencia: tendencia('acerca', { zonaCercana: true, masCerca: false, distancia: 0.2 }),
  });
  assert.equal(textoHora.accion, 'texto');
  const graficaId = entregaDe(apertura[0].clave).id;
  const enviosTexto = enviosDeSeguimiento({
    jid: JID,
    rowKey: ROW,
    kind: KIND,
    marca: horaLimaCorta(new Date(hora.getTime() + 90 * 60 * 1000)),
    modo: 'texto',
    texto: textoContinuacion({ retorno: -11.9, suministro: -14, distanciaAntes: 17, distanciaAhora: 0.2 }),
  });
  assert.equal(enviosTexto[0].conImagen, false);
  assert.equal(enviosTexto[0].cita, true);
  modoFallo = 'cita';
  await publicar(enviosTexto.map((e) => ({ ...e, citar: graficaId })), { fila: pasos, nombre: 'texto' });
  const textos = chat.filter((m) => m.jid === JID && !m.tieneMedia);
  assert.equal(textos.length, 1);
  assert.equal(textos[0].citado, null);
  assert.equal(imagenesDe().length, 3);
  assert.ok(propioReciente({ jid: JID, texto: textos[0].texto }));

  const empeoraHora = decidirSeguimiento({
    ...base,
    now: hora,
    tendencia: tendencia('aleja', { distancia: 21 }),
  });
  assert.equal(empeoraHora.accion, 'texto');
  assert.equal(empeoraHora.critico, false);
  pasos.push('texto-aleja');

  const tresHoras = new Date(t0.getTime() + 3 * 60 * 60 * 1000);
  const critica = decidirSeguimiento({
    ...base,
    now: tresHoras,
    ultimoAvisoAt: hora.toISOString(),
    tendencia: tendencia('aleja', { distancia: 25 }),
  });
  assert.equal(critica.accion, 'grafica');
  assert.equal(critica.critico, true);
  const renovada = enviosDeSeguimiento({
    jid: JID,
    rowKey: ROW,
    kind: KIND,
    marca: horaLimaCorta(tresHoras),
    modo: 'grafica',
    texto: 'La situación es crítica.',
    tablaTexto: 'Tabla renovada',
  });
  assert.equal(renovada.length, 2);
  await publicar(renovada.map((e) => ({ ...e, citar: null })), { fila: pasos, nombre: 'grafica-critica' });
  assert.equal(imagenesDe().length, 5);

  const vuelta = envioDeVuelta({
    jid: JID,
    rowKey: ROW,
    since,
    texto: 'Ya volvió a rango.',
  });
  await publicar([{ ...vuelta, citar: null }], { fila: pasos, nombre: 'vuelta' });
  assert.equal(chat.filter((m) => m.texto === 'Ya volvió a rango.').length, 1);
  const otraVuelta = encolarTexto(JID, vuelta.texto, { esAlerta: true, media: imagen('vuelta'), clave: vuelta.clave });
  assert.equal(otraVuelta, null);

  const fuera = decidirSeguimiento({ ...base, now: hora, enVentana: false, tendencia: tendencia('aleja') });
  assert.equal(fuera.accion, 'nada');
  pasos.push('nada');

  encolarTexto(JID_B, 'Gráfica del otro grupo', {
    esAlerta: true,
    media: imagen('grafica'),
    clave: apertura[0].clave.replace(JID, JID_B),
  });
  adelantarCola();
  await drenarTodo();
  assert.equal(imagenesDe(JID_B).length, 1);
  assert.equal(imagenesDe(JID).length, 6);
  pasos.push('otro-grupo');

  const citado = graficaReciente({ jid: JID, rowKey: ROW, ahora: tresHoras.getTime() + 10 * 60 * 1000 });
  assert.ok(citado?.id);
  assert.equal(mensajesDe(JID).some((m) => m.direccion === 'out' && m.tieneMedia), true);

  const silenciado = decidirSeguimiento({
    ...base,
    now: hora,
    silencioHasta: new Date(hora.getTime() + 60 * 60 * 1000).toISOString(),
    tendencia: tendencia('aleja'),
  });
  assert.equal(silenciado.accion, 'nada');
  pasos.push('silencio');

  const sinDatos = decidirSeguimiento({
    ...base,
    now: hora,
    tendencia: { sentido: 'sin_datos', empeora: false, muestras: 1, distancia: null },
  });
  assert.equal(sinDatos.accion, 'texto');
  pasos.push('sin-datos');

  const antesNuevo = chat.length;
  const nuevo = enviosDeApertura({
    jid: JID,
    rowKey: 'STARCOOL2-869387065276025',
    kind: KIND,
    since,
    texto: 'Caso nuevo ZGRU2015240',
    tablaTexto: 'Tabla ZGRU2015240',
  });
  const viejo = enviosDeSeguimiento({
    jid: JID,
    rowKey: ROW,
    kind: KIND,
    marca: '2026-12-01 16:00',
    modo: 'texto',
    texto: 'El evento continúa del primero. Retorno -11.9 °C.',
  });
  for (const envio of [...nuevo, ...viejo]) {
    const job = encolarTexto(JID, envio.texto, {
      esAlerta: true,
      media: envio.conImagen ? imagen(envio.pieza) : null,
      quotedMessageId: envio.cita ? graficaId : null,
      clave: envio.clave,
    });
    assert.ok(job, envio.pieza);
  }
  for (let i = 0; i < 4 && colaPendiente() > 0; i += 1) {
    adelantarCola();
    await drenarTodo();
  }
  const agregados = chat.slice(antesNuevo);
  assert.equal(agregados.length, 3);
  assert.equal(agregados[0].tieneMedia, true);
  assert.equal(agregados[0].texto, 'Caso nuevo ZGRU2015240');
  assert.equal(agregados[2].tieneMedia, false);
  assert.equal(agregados[2].citado, graficaId);
  pasos.push('caso-nuevo');

  modoFallo = 'antes';
  const claveFallo = `${JID}|${ROW}|${KIND}|grafica|fallo-real`;
  encolarTexto(JID, 'Gráfica que no salió a la primera', {
    esAlerta: true,
    media: imagen('grafica'),
    clave: claveFallo,
  });
  for (let i = 0; i < 4 && colaPendiente() > 0; i += 1) {
    adelantarCola();
    await drenarTodo();
  }
  assert.equal(chat.filter((m) => m.texto === 'Gráfica que no salió a la primera').length, 1);
  assert.equal(yaEntregada(claveFallo), true);
  assert.equal(colaPendiente(), 0);
  pasos.push('reintento');

  assert.deepEqual(pasos, [
    'apertura',
    'espera',
    'espera',
    'espera',
    'texto',
    'texto-aleja',
    'grafica-critica',
    'vuelta',
    'nada',
    'otro-grupo',
    'silencio',
    'sin-datos',
    'caso-nuevo',
    'reintento',
  ]);

  console.log('secuencia-grupo-ok');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
