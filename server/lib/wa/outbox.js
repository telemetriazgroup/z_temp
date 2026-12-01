import { registrarMensaje } from './repository.js';
import { gapChatMs } from './ajustes.js';
import { TIEMPOS_WA, proximoEnvio, proximoEnvioAlertaNumero } from './tiempos.js';
import { clasificarFallo } from './entregaGrupo.js';
import { anotarEntrega, propioReciente, yaEntregada } from './historialGrupo.js';

const cola = [];
let seq = 1;
let sender = null;
let timerChat = null;
let timerAlerta = null;
let enviandoChat = false;
let enviandoAlerta = false;
const programadoJid = new Map();
const programadoAlertaJid = new Map();
const ultimoEnvioJid = new Map();
let omision = null;

export function setWaSender(fn) {
  sender = fn;
}

export function marcarInbound() {
  /* la respuesta ya no depende de una ventana de chat activo */
}

export function chatActivo() {
  return true;
}

export function pendientePorJid(jid) {
  return cola.some((j) => j.jid === jid && !j.esAlerta);
}

export function ultimaOmision() {
  return omision;
}

export function encolarTexto(jid, text, { esAlerta = false, contactoId = null, telefono = null, tipo = null, media = null, mentions = null, quotedMessageId = null, alEnviar = null, alDuplicado = null, clave = null } = {}) {
  if (!jid || !text) return null;
  omision = null;
  if (clave && (yaEntregada(clave) || cola.some((j) => j.clave === clave))) {
    omision = { clave, motivo: 'ya estaba en el chat' };
    return null;
  }
  const ahora = Date.now();
  const gap = gapChatMs();
  const enviarEn = esAlerta
    ? proximoEnvioAlertaNumero({ ahora, ultimoDeEsteNumero: programadoAlertaJid.get(jid) || 0 })
    : proximoEnvio({
        ahora,
        esAlerta: false,
        ultimoJid: programadoJid.get(jid) || 0,
        gapMs: gap,
      });
  if (esAlerta) programadoAlertaJid.set(jid, enviarEn);
  else programadoJid.set(jid, enviarEn);
  const job = {
    id: seq++,
    jid,
    text,
    enviarEn,
    esAlerta,
    contactoId,
    telefono,
    tipo,
    media,
    mentions: Array.isArray(mentions) ? mentions : null,
    quotedMessageId: quotedMessageId || null,
    alEnviar: typeof alEnviar === 'function' ? alEnviar : null,
    alDuplicado: typeof alDuplicado === 'function' ? alDuplicado : null,
    clave: clave || null,
    intentos: 0,
  };
  cola.push(job);
  return job;
}

function idDeMensaje(enviado) {
  const id = enviado?.id;
  if (!id) return null;
  if (typeof id === 'string') return id;
  return id._serialized || null;
}

async function despachar(job) {
  const mentions = Array.isArray(job.mentions) && job.mentions.length ? job.mentions : undefined;
  const conCita = Boolean(job.quotedMessageId);
  const body = job.media || mentions || conCita
    ? { text: job.text, media: job.media, mentions, quotedMessageId: job.quotedMessageId || null }
    : job.text;
  const enviado = await sender(job.jid, body);
  const id = idDeMensaje(enviado);
  anotarEntrega({
    clave: job.clave,
    jid: job.jid,
    id,
    texto: job.text,
    tipo: job.tipo,
    tieneMedia: Boolean(job.media),
    intentos: job.intentos || 0,
    citado: job.quotedMessageId,
  });
  if (job.alEnviar) {
    await job.alEnviar(id).catch(() => {});
  }
  if (!job.esAlerta) {
    const enviado = Date.now();
    ultimoEnvioJid.set(job.jid, enviado);
    programadoJid.set(job.jid, Math.max(programadoJid.get(job.jid) || 0, enviado));
  }
  if (process.env.WA_VIRTUAL === '1') return;
  await registrarMensaje({
    contactoId: job.contactoId,
    telefono: job.telefono || job.jid.split('@')[0],
    direccion: 'out',
    texto: job.text,
    tipo: job.tipo || (job.esAlerta ? 'alerta' : 'chat'),
  }).catch(() => {});
}

function tomar(esAlerta, ahora) {
  const idx = cola.findIndex((j) => j.esAlerta === esAlerta && j.enviarEn <= ahora);
  if (idx < 0) return null;
  return cola.splice(idx, 1)[0];
}

async function drenarChat() {
  if (enviandoChat || enviandoAlerta || !sender) return;
  const ahora = Date.now();
  const idx = cola.findIndex((j) => !j.esAlerta && j.enviarEn <= ahora);
  if (idx < 0) return;
  const candidato = cola[idx];
  const ultimo = ultimoEnvioJid.get(candidato.jid) || 0;
  const gap = gapChatMs();
  if (ultimo && ahora - ultimo < gap) {
    candidato.enviarEn = ultimo + gap;
    return;
  }
  const job = cola.splice(idx, 1)[0];
  enviandoChat = true;
  try {
    await despachar(job);
  } catch (e) {
    if (!(await cerrarFallo(job, e))) {
      console.warn('[wa] no se pudo responder', job.jid, e.message);
    }
  } finally {
    enviandoChat = false;
  }
}

async function drenarAlerta() {
  if (enviandoChat || enviandoAlerta || !sender) return;
  if (cola.some((j) => !j.esAlerta && j.enviarEn <= Date.now())) return;
  const job = tomar(true, Date.now());
  if (!job) return;
  enviandoAlerta = true;
  try {
    await despachar(job);
  } catch (e) {
    if (!(await cerrarFallo(job, e))) {
      console.warn('[wa] no se pudo enviar alerta', job.jid, e.message);
    }
  } finally {
    enviandoAlerta = false;
  }
}

export function iniciarOutbox() {
  if (!timerChat) {
    timerChat = setInterval(() => {
      drenarChat().catch((e) => console.warn('[wa] chat', e.message));
    }, TIEMPOS_WA.tickChatMs);
    timerChat.unref?.();
  }
  if (!timerAlerta) {
    timerAlerta = setInterval(() => {
      drenarAlerta().catch((e) => console.warn('[wa] alerta', e.message));
    }, TIEMPOS_WA.tickAlertaMs);
    timerAlerta.unref?.();
  }
}

async function cerrarFallo(job, error) {
  job.intentos = (job.intentos || 0) + 1;
  const propio = propioReciente({ jid: job.jid, texto: job.text });
  const decision = clasificarFallo({
    tieneMedia: Boolean(job.media),
    intentos: job.intentos,
    aparecioEnChat: Boolean(propio?.id),
    esCita: Boolean(job.quotedMessageId),
  });
  if (decision.accion === 'entregado') {
    anotarEntrega({
      clave: job.clave,
      jid: job.jid,
      id: propio.id,
      texto: job.text,
      tipo: job.tipo,
      tieneMedia: Boolean(job.media),
      intentos: job.intentos,
      evitado: true,
      citado: job.quotedMessageId,
    });
    if (job.alEnviar) await job.alEnviar(propio.id).catch(() => {});
    if (job.alDuplicado) {
      await job.alDuplicado({ intentos: job.intentos, id: propio.id, motivo: decision.motivo }).catch(() => {});
    }
    return true;
  }
  if (decision.accion === 'reintentar') {
    if (decision.sinCita) job.quotedMessageId = null;
    job.mentions = null;
    job.enviarEn = Date.now() + gapChatMs();
    cola.push(job);
    return true;
  }
  if (job.alDuplicado) {
    await job.alDuplicado({ intentos: job.intentos, id: null, motivo: decision.motivo || error?.message }).catch(() => {});
  }
  if (!job.esAlerta && job.media) {
    encolarTexto(job.jid, `No pude adjuntar el archivo (${error?.message || 'error'}). Vuelve a pedir la opción 5.`, {
      contactoId: job.contactoId,
      telefono: job.telefono,
      tipo: 'estado',
    });
  }
  return false;
}

export function adelantarCola() {
  for (const job of cola) job.enviarEn = 0;
  programadoAlertaJid.clear();
  programadoJid.clear();
}

export async function drenarTodo() {
  for (let i = 0; i < 30; i += 1) {
    const antes = cola.length;
    await drenarAlerta();
    await drenarChat();
    if (cola.length === 0 || cola.length === antes) break;
  }
}

export function vaciarCola() {
  cola.length = 0;
  programadoAlertaJid.clear();
  programadoJid.clear();
  ultimoEnvioJid.clear();
  omision = null;
}

export function colaPendiente() {
  return cola.length;
}
