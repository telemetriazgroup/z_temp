/**
 * Aviso urgente tras primer alerta + esperas:
 * - Webhook (llamada) personalizada por contacto
 * - DM WhatsApp con gráfica 12 h (+ datos si fuera de rango)
 * - Nombre de equipo limpio para audio (sin ZGRU / 9… / 100…)
 * - Ventana horaria propia; fuera de horario se difiere y se revalida
 * - Historial de envíos a la API
 */
import { distanciaAlBorde, horaLimaCorta } from './asistenteLogica.js';
import { normalizarTelefono, jidDeTelefono } from './telefono.js';
import { encolarTexto } from './outbox.js';
import { graficaHoras, imagenDatosRelevantes } from './consultaEquipo.js';
import { readJson, writeJson, uid } from '../store.js';

export const MARGEN_URGENTE_DEFAULT_C = 3;
export const DURACION_LLAMADA_DEFAULT_SEG = 30;
export const HORA_DESDE_URGENTE_DEFAULT = 6;
export const HORA_HASTA_URGENTE_DEFAULT = 23;
const HIST_FILE = 'aviso_urgente_historial.json';
const HIST_MAX = 200;

function horaLimaNum(now = new Date()) {
  const texto = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Lima',
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(now);
  return Number(texto);
}

/**
 * Quita ZGRU*, tokens 4G, números que empiezan con 9 o con 100.
 * Ej: "ZGRU3130911 4G DONOFRIO HELADOS S.A. METRO SAN MIGUEL 10020263499 919866364"
 *  → "DONOFRIO HELADOS S.A. METRO SAN MIGUEL"
 */
export function nombreParaAudio(value) {
  const limpio = String(value || '')
    .replace(/\bZGRU\w*/gi, ' ')
    .replace(/\b4G\b/gi, ' ')
    .replace(/\b9\d+\b/g, ' ')
    .replace(/\b100\d*\b/g, ' ')
    .replace(/[|/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return limpio || 'el equipo';
}

export function etiquetaKindMayus(kind) {
  if (kind === 'apagado') return 'APAGADO';
  if (kind === 'fuera_linea') return 'SIN COBERTURA';
  if (kind === 'fuera_rango') return 'FUERA DE RANGO';
  return String(kind || 'ALERTA').replace(/_/g, ' ').toUpperCase();
}

export function etiquetaKind(kind) {
  if (kind === 'apagado') return 'APAGADO';
  if (kind === 'fuera_linea') return 'sin cobertura';
  if (kind === 'fuera_rango') return 'fuera de rango';
  return kind || 'alerta';
}

/** Mensaje corto para TTS / API. Con persona: "Hola Luis. Evento (APAGADO) …" */
export function mensajeUrgenteWebhook({
  nombre,
  kind,
  persona = '',
} = {}) {
  const equipo = nombreParaAudio(nombre);
  const tipo = etiquetaKindMayus(kind);
  const saludo = String(persona || '').trim() ? `Hola ${String(persona).trim()}. ` : '';
  return `${saludo}Evento (${tipo}) ${equipo}. Revisar de inmediato.`;
}

function parseContactoLinea(linea) {
  const raw = String(linea || '').trim();
  if (!raw) return null;
  // "Luis 929467505" | "Luis:929…" | "Luis,929…" | "929467505"
  const m = raw.match(/^(?:([^0-9+]+?)[\s,:;\-]+)?([+0-9][0-9\s\-.]{6,})$/);
  if (m) {
    const nombre = String(m[1] || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40);
    const telefono = normalizarTelefono(m[2]);
    if (telefono && telefono.length >= 8) return { nombre, telefono };
  }
  const soloTel = normalizarTelefono(raw);
  if (soloTel && soloTel.length >= 8) return { nombre: '', telefono: soloTel };
  return null;
}

function listaContactos(valor, fallback = []) {
  const crudo = Array.isArray(valor)
    ? valor
    : valor != null && valor !== ''
      ? [valor]
      : fallback;
  const out = [];
  const vistos = new Set();
  for (const item of crudo) {
    let c = null;
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      const telefono = normalizarTelefono(item.telefono ?? item.numero ?? item.tel ?? '');
      const nombre = String(item.nombre || item.name || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 40);
      if (telefono && telefono.length >= 8) c = { nombre, telefono };
    } else {
      c = parseContactoLinea(item);
    }
    if (!c || vistos.has(c.telefono)) continue;
    vistos.add(c.telefono);
    out.push(c);
  }
  return out;
}

function listaTelefonos(valor, fallback = []) {
  return listaContactos(valor, fallback).map((c) => c.telefono);
}

function contactosDesdeLegacy(src, base, keyContactos, keyTels, legacyTel) {
  if (Array.isArray(src[keyContactos]) || Array.isArray(base[keyContactos])) {
    return listaContactos(src[keyContactos] ?? base[keyContactos]);
  }
  const tels = listaContactos(src[keyTels] ?? base[keyTels], legacyTel ? [legacyTel] : []);
  return tels;
}

export function normalizarAvisoUrgente(raw = {}, previo = {}) {
  const base = previo && typeof previo === 'object' ? previo : {};
  const src = raw && typeof raw === 'object' ? raw : {};
  const margen = Number(src.margenC ?? base.margenC ?? MARGEN_URGENTE_DEFAULT_C);
  const duracion = Number(src.duracionSeg ?? base.duracionSeg ?? DURACION_LLAMADA_DEFAULT_SEG);
  const url = String(src.webhookUrl ?? base.webhookUrl ?? '').trim();
  const key = String(src.webhookKey ?? base.webhookKey ?? '').trim();
  const legacyTel = normalizarTelefono(src.telefono ?? base.telefono ?? '');
  const contactosLlamada = contactosDesdeLegacy(
    src,
    base,
    'contactosLlamada',
    'telefonosLlamada',
    legacyTel
  );
  let contactosDm = contactosDesdeLegacy(src, base, 'contactosDm', 'telefonosDm', null);
  if (!contactosDm.length) {
    contactosDm = contactosLlamada.length
      ? contactosLlamada.map((c) => ({ ...c }))
      : legacyTel
        ? [{ nombre: '', telefono: legacyTel }]
        : [];
  }
  const horaDesde = Number(src.horaDesde ?? base.horaDesde ?? HORA_DESDE_URGENTE_DEFAULT);
  const horaHasta = Number(src.horaHasta ?? base.horaHasta ?? HORA_HASTA_URGENTE_DEFAULT);
  return {
    activo: src.activo === true || (src.activo == null && base.activo === true),
    webhookUrl: url,
    webhookKey: key,
    /** @deprecated */
    telefono: contactosLlamada[0]?.telefono || contactosDm[0]?.telefono || '',
    telefonosLlamada: contactosLlamada.map((c) => c.telefono),
    telefonosDm: contactosDm.map((c) => c.telefono),
    contactosLlamada,
    contactosDm,
    margenC: Number.isFinite(margen) ? Math.min(20, Math.max(0, margen)) : MARGEN_URGENTE_DEFAULT_C,
    duracionSeg: Number.isFinite(duracion)
      ? Math.min(120, Math.max(10, Math.round(duracion)))
      : DURACION_LLAMADA_DEFAULT_SEG,
    horaDesde:
      Number.isInteger(horaDesde) && horaDesde >= 0 && horaDesde <= 23
        ? horaDesde
        : HORA_DESDE_URGENTE_DEFAULT,
    horaHasta:
      Number.isInteger(horaHasta) && horaHasta >= 1 && horaHasta <= 24
        ? horaHasta
        : HORA_HASTA_URGENTE_DEFAULT,
  };
}

/** Ventana exclusiva de llamadas urgentes (America/Lima). Por defecto 06:00–23:00. */
export function enVentanaAvisoUrgente(au, now = new Date()) {
  const cfg = normalizarAvisoUrgente(au);
  const hora = horaLimaNum(now);
  if (cfg.horaDesde >= cfg.horaHasta) return hora >= cfg.horaDesde || hora < cfg.horaHasta;
  return hora >= cfg.horaDesde && hora < cfg.horaHasta;
}

export function rangoUrgente(min, max, margenC = MARGEN_URGENTE_DEFAULT_C) {
  const bajo = Number(min);
  const alto = Number(max);
  const m = Number(margenC);
  if (!Number.isFinite(bajo) || !Number.isFinite(alto)) return null;
  const extra = Number.isFinite(m) ? Math.max(0, m) : MARGEN_URGENTE_DEFAULT_C;
  return {
    min: bajo - extra,
    max: alto + extra,
    margenC: extra,
    minNormal: bajo,
    maxNormal: alto,
  };
}

export function fueraDeRangoUrgente(retorno, min, max, margenC) {
  const banda = rangoUrgente(min, max, margenC);
  if (!banda) return false;
  const ret = Number(retorno);
  if (!Number.isFinite(ret)) return false;
  return ret < banda.min || ret > banda.max;
}

export function numeroParaWebhook(telefono) {
  const n = normalizarTelefono(telefono);
  if (!n) return null;
  if (n.startsWith('51') && n.length === 11) return n.slice(2);
  return n;
}

export function numerosParaWebhook(lista) {
  return listaContactos(lista)
    .map((c) => numeroParaWebhook(c.telefono))
    .filter(Boolean);
}

export function debeAvisarUrgente({
  cfg,
  kind,
  decisionAccion,
  esperasHechas = 0,
  caja = null,
  yaEnviadoUrgente = false,
  now = new Date(),
  /** Si ya quedó pendiente fuera de horario, no exige acción texto/gráfica */
  soloRevalidarPendiente = false,
} = {}) {
  const au = normalizarAvisoUrgente(cfg?.avisoUrgente);
  if (!au.activo) return { si: false, motivo: 'aviso urgente desactivado', au };
  if (yaEnviadoUrgente) return { si: false, motivo: 'ya se envió urgente en este episodio', au };
  if (
    !soloRevalidarPendiente &&
    decisionAccion !== 'texto' &&
    decisionAccion !== 'grafica'
  ) {
    return { si: false, motivo: 'no es un seguimiento de envío', au };
  }
  if (!au.webhookUrl && !au.contactosDm.length && !au.contactosLlamada.length) {
    return { si: false, motivo: 'falta webhook o contactos', au };
  }

  let grave = false;
  let motivoGrave = '';
  let banda = null;
  let distanciaUrgente = null;

  if (kind === 'apagado' || kind === 'fuera_linea') {
    grave = true;
    motivoGrave = `${kind} persiste en seguimiento`;
  } else if (kind === 'fuera_rango') {
    if (!soloRevalidarPendiente && Number(esperasHechas) < 1) {
      return { si: false, motivo: 'aún no hubo esperas de 30 min en este episodio', au };
    }
    if (!caja || caja.min == null || caja.max == null) {
      return { si: false, motivo: 'sin banda de temperatura', au };
    }
    banda = rangoUrgente(caja.min, caja.max, au.margenC);
    grave = fueraDeRangoUrgente(caja.ret, caja.min, caja.max, au.margenC);
    if (!grave) {
      return {
        si: false,
        motivo: `dentro del rango extendido ${banda.min}…${banda.max} °C (no grave)`,
        au,
        banda,
      };
    }
    distanciaUrgente = distanciaAlBorde(caja.ret, banda.min, banda.max);
    motivoGrave = `fuera del rango extendido ${banda.min}…${banda.max} °C (distancia ${distanciaUrgente} °C)`;
  } else {
    return { si: false, motivo: 'tipo no aplica', au };
  }

  if (!enVentanaAvisoUrgente(au, now)) {
    return {
      si: false,
      diferir: true,
      motivo: `fuera de horario de llamadas (${String(au.horaDesde).padStart(2, '0')}:00–${String(au.horaHasta).padStart(2, '0')}:00 Lima); se revalidará al abrir ventana`,
      au,
      banda,
      distanciaUrgente,
    };
  }

  return {
    si: true,
    motivo: motivoGrave,
    au,
    banda,
    distanciaUrgente,
  };
}

export async function postWebhook(au, body) {
  const url = String(au.webhookUrl || '').trim();
  if (!url) return { ok: false, error: 'sin url' };
  const headers = { 'Content-Type': 'application/json' };
  if (au.webhookKey) headers.Authorization = `Bearer ${au.webhookKey}`;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const texto = await res.text().catch(() => '');
    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status} ${texto.slice(0, 200)}` };
    }
    return { ok: true, status: res.status, body: texto.slice(0, 300) };
  } catch (e) {
    return { ok: false, error: e.message || String(e) };
  } finally {
    clearTimeout(t);
  }
}

/** Una llamada por contacto, con saludo personalizado. */
export async function postWebhookContactos(au, { mensajeBase, kind, nombreEquipo, meta = {} } = {}) {
  const contactos = au.contactosLlamada?.length
    ? au.contactosLlamada
    : listaContactos(au.telefonosLlamada);
  if (!contactos.length) return { ok: false, error: 'sin números de llamada', detalle: [] };
  const detalle = [];
  let okAlguno = false;
  let ultimoError = null;
  for (const c of contactos) {
    const num = numeroParaWebhook(c.telefono);
    if (!num) continue;
    const mensaje =
      String(mensajeBase || '').trim() ||
      mensajeUrgenteWebhook({ nombre: nombreEquipo, kind, persona: c.nombre });
    // Si el mensaje base no trae saludo y hay nombre, anteponer Hola X.
    let mensajeFinal = mensaje;
    if (c.nombre && !/^hola\s/i.test(mensajeFinal)) {
      mensajeFinal = `Hola ${c.nombre}. ${mensajeFinal}`;
    }
    const payload = {
      mensaje: mensajeFinal,
      numeros: [num],
      duracion_seg: au.duracionSeg,
      meta: { ...meta, contacto: c.nombre || null, telefono: c.telefono },
    };
    const r = await postWebhook(au, payload);
    detalle.push({ nombre: c.nombre || null, telefono: c.telefono, numero: num, mensaje: mensajeFinal, ...r });
    if (r.ok) okAlguno = true;
    else ultimoError = r.error;
  }
  return {
    ok: okAlguno,
    error: okAlguno ? null : ultimoError || 'webhook falló',
    detalle,
    numeros: detalle.map((d) => d.numero).filter(Boolean),
    mensajes: detalle.map((d) => d.mensaje),
  };
}

export function listarHistorialAvisoUrgente({ limit = 80 } = {}) {
  const raw = readJson(HIST_FILE, { items: [] });
  const items = Array.isArray(raw.items) ? raw.items : [];
  return items.slice(0, Math.min(Math.max(Number(limit) || 80, 10), HIST_MAX));
}

export function registrarHistorialAvisoUrgente(entrada) {
  const raw = readJson(HIST_FILE, { items: [] });
  const items = Array.isArray(raw.items) ? raw.items : [];
  const fila = {
    id: uid('urg'),
    at: new Date().toISOString(),
    ...entrada,
  };
  items.unshift(fila);
  writeJson(HIST_FILE, { items: items.slice(0, HIST_MAX) });
  return fila;
}

async function enviarDmANumeros({ telefonos, contactos, equipo, kind, nombre, relato }) {
  const lista = contactos?.length ? contactos : listaContactos(telefonos);
  if (!lista.length) return { ok: false, error: 'sin teléfonos DM', enviados: [] };
  const nombreAudio = nombreParaAudio(nombre);
  const grafica = await graficaHoras(equipo, 12, {
    titulo: '12 h urgentes',
    episodio: null,
  }).catch(() => null);
  if (!grafica?.media) return { ok: false, error: 'sin gráfica', enviados: [] };
  const cabeza = `*AVISO URGENTE*\n*${nombreAudio}*\n${relato}`;
  const enviados = [];
  let tabla = null;
  if (kind === 'fuera_rango') {
    tabla = await imagenDatosRelevantes(equipo).catch(() => null);
  }
  for (const c of lista) {
    const tel = c.telefono || c;
    const jid = jidDeTelefono(tel);
    if (!jid) continue;
    const trato = c.nombre ? `${c.nombre}, ` : '';
    const textoCabeza = c.nombre
      ? `*AVISO URGENTE*\nHola ${c.nombre}.\n*${nombreAudio}*\n${relato}`
      : cabeza;
    encolarTexto(jid, textoCabeza, {
      esAlerta: true,
      telefono: jid,
      tipo: 'aviso_urgente_dm',
      media: grafica.media,
      clave: `urgente|${equipo.imei || nombre}|grafica|${tel}|${Date.now()}`,
    });
    if (tabla?.media) {
      encolarTexto(jid, tabla.texto || `${trato}Datos del equipo *${nombreAudio}*.`, {
        esAlerta: true,
        telefono: jid,
        tipo: 'aviso_urgente_dm',
        media: tabla.media,
        clave: `urgente|${equipo.imei || nombre}|tabla|${tel}|${Date.now()}`,
      });
    }
    enviados.push(tel);
  }
  return { ok: enviados.length > 0, enviados, error: enviados.length ? null : 'ningún DM encolado' };
}

/**
 * Dispara webhook + DM. Idempotente por episodio vía marca en envio abierto.
 */
export async function dispararAvisoUrgente({
  cfg,
  dispositivo,
  equipo,
  nombre,
  kind,
  horas,
  caja,
  evalUrgente,
  anotarDecision,
  origen = 'automatico',
} = {}) {
  const au = evalUrgente?.au || normalizarAvisoUrgente(cfg?.avisoUrgente);
  const nombreAudio = nombreParaAudio(nombre);
  const mensajeBase = mensajeUrgenteWebhook({ nombre, kind });
  const webhook = await postWebhookContactos(au, {
    mensajeBase,
    kind,
    nombreEquipo: nombre,
    meta: {
      imei: dispositivo?.imei || null,
      nombre: nombreAudio,
      kind,
      grupo: cfg?.nombre || null,
      margen_c: au.margenC,
      banda_urgente: evalUrgente?.banda || null,
      origen,
      at: new Date().toISOString(),
    },
  });
  const relatoDm = [
    `Hay un problema de *${etiquetaKind(kind)}* en el equipo *${nombreAudio}*.`,
    kind === 'fuera_rango'
      ? 'Sigue fuera de rango tras esperas; desviación grave respecto al rango extendido.'
      : kind === 'apagado'
        ? 'Sigue *APAGADO* tras el seguimiento.'
        : 'Sigue sin cobertura tras el seguimiento.',
    Number.isFinite(Number(horas)) ? `Duración aprox. ${Math.round(Number(horas) * 10) / 10} h.` : '',
    caja?.ret != null ? `Retorno ${caja.ret.toFixed(1)} °C.` : '',
    evalUrgente?.banda
      ? `Umbral grave ${evalUrgente.banda.min}…${evalUrgente.banda.max} °C (margen ${au.margenC} °C).`
      : '',
    `Grupo: ${cfg?.nombre || '—'}.`,
  ]
    .filter(Boolean)
    .join(' ');
  const dm = await enviarDmANumeros({
    contactos: au.contactosDm,
    equipo,
    kind,
    nombre,
    relato: relatoDm,
  });

  const mensajeHist =
    (webhook.mensajes && webhook.mensajes[0]) || mensajeBase;

  const hist = registrarHistorialAvisoUrgente({
    origen,
    jid: cfg?.jid || null,
    grupo: cfg?.nombre || null,
    rowKey: null,
    imei: dispositivo?.imei || null,
    nombre: nombreAudio,
    kind,
    mensaje: mensajeHist,
    mensajes: webhook.mensajes || [mensajeHist],
    numerosLlamada: webhook.numeros || [],
    contactosLlamada: (webhook.detalle || []).map((d) => ({
      nombre: d.nombre,
      telefono: d.telefono,
    })),
    numerosDm: dm.enviados || [],
    duracionSeg: au.duracionSeg,
    webhookOk: webhook.ok === true,
    webhookError: webhook.ok ? null : webhook.error || null,
    dmOk: dm.ok === true,
    dmError: dm.ok ? null : dm.error || null,
  });

  if (typeof anotarDecision === 'function') {
    void anotarDecision({
      dispositivo,
      nombre: nombreAudio,
      texto: [
        `${horaLimaCorta()} aviso_urgente.`,
        evalUrgente?.motivo || 'situacion grave',
        webhook.ok
          ? `Webhook OK → ${(webhook.numeros || []).join(', ') || '—'}.`
          : `Webhook falló: ${webhook.error}.`,
        dm.ok ? `DM a ${(dm.enviados || []).join(', ')}.` : `DM: ${dm.error}.`,
        mensajeHist.slice(0, 160),
      ]
        .filter(Boolean)
        .join(' '),
    });
  }
  return {
    webhook,
    dm,
    mensaje: mensajeHist,
    historialId: hist.id,
  };
}

/**
 * Demo / prueba manual con equipo, mensaje de audio y DMs de telemetría.
 */
export async function probarAvisoUrgenteCompleto({
  au: auRaw,
  mensaje = null,
  telefonosLlamada = null,
  telefonosDm = null,
  contactosLlamada = null,
  contactosDm = null,
  duracionSeg = null,
  equipo,
  nombre,
  kind,
  horas = null,
  caja = null,
  grupoNombre = '',
  jid = null,
  imei = null,
  rowKey = null,
  codigo = null,
} = {}) {
  const au = normalizarAvisoUrgente({
    ...auRaw,
    contactosLlamada: contactosLlamada ?? auRaw?.contactosLlamada,
    contactosDm: contactosDm ?? auRaw?.contactosDm,
    telefonosLlamada: telefonosLlamada ?? auRaw?.telefonosLlamada,
    telefonosDm: telefonosDm ?? auRaw?.telefonosDm,
    duracionSeg: duracionSeg ?? auRaw?.duracionSeg,
  });
  if (!au.webhookUrl) {
    const error = new Error('Indique la URL del webhook.');
    error.status = 400;
    throw error;
  }
  const kindOk = kind || 'fuera_rango';
  const nombreAudio = nombreParaAudio(nombre);
  const mensajeBase =
    String(mensaje || '').trim() || mensajeUrgenteWebhook({ nombre, kind: kindOk });
  if (mensajeBase.length < 3) {
    const error = new Error('Escriba un mensaje para la llamada.');
    error.status = 400;
    throw error;
  }
  if (!au.contactosLlamada.length) {
    const error = new Error('Indique al menos un contacto/número para la API de llamadas.');
    error.status = 400;
    throw error;
  }
  const webhook = await postWebhookContactos(au, {
    mensajeBase,
    kind: kindOk,
    nombreEquipo: nombre,
    meta: {
      demo: true,
      imei,
      rowKey,
      codigo,
      nombre: nombreAudio,
      kind: kindOk,
      grupo: grupoNombre,
      at: new Date().toISOString(),
    },
  });
  const relatoDm = [
    `Hay un problema de *${etiquetaKind(kindOk)}* en el equipo *${nombreAudio}*.`,
    'Le enviamos la telemetría de las últimas 12 horas por este chat.',
    caja?.ret != null ? `Retorno ${caja.ret.toFixed(1)} °C.` : '',
    caja?.set != null ? `Set ${caja.set.toFixed(1)} °C.` : '',
    `Grupo: ${grupoNombre || '—'}.`,
  ]
    .filter(Boolean)
    .join(' ');
  const dm = await enviarDmANumeros({
    contactos: au.contactosDm.length ? au.contactosDm : au.contactosLlamada,
    equipo,
    kind: kindOk,
    nombre,
    relato: relatoDm,
  });
  const mensajeHist = (webhook.mensajes && webhook.mensajes[0]) || mensajeBase;
  const hist = registrarHistorialAvisoUrgente({
    origen: 'demo',
    jid,
    grupo: grupoNombre,
    rowKey,
    imei,
    codigo,
    nombre: nombreAudio,
    kind: kindOk,
    mensaje: mensajeHist,
    mensajes: webhook.mensajes || [mensajeHist],
    numerosLlamada: webhook.numeros || [],
    contactosLlamada: (webhook.detalle || []).map((d) => ({
      nombre: d.nombre,
      telefono: d.telefono,
    })),
    numerosDm: dm.enviados || [],
    duracionSeg: au.duracionSeg,
    webhookOk: webhook.ok === true,
    webhookError: webhook.ok ? null : webhook.error || null,
    dmOk: dm.ok === true,
    dmError: dm.ok ? null : dm.error || null,
  });
  return {
    webhook,
    dm,
    mensaje: mensajeHist,
    historialId: hist.id,
    historial: hist,
  };
}

/** @deprecated usar probarAvisoUrgenteCompleto */
export async function probarWebhookUrgente(opts = {}) {
  const au = normalizarAvisoUrgente({
    webhookUrl: opts.webhookUrl,
    webhookKey: opts.webhookKey,
    telefonosLlamada: opts.telefono ? [opts.telefono] : opts.telefonosLlamada,
    contactosLlamada: opts.contactosLlamada,
    duracionSeg: opts.duracionSeg,
  });
  return probarAvisoUrgenteCompleto({
    au,
    mensaje: opts.mensaje,
    telefonosLlamada: opts.telefono ? [opts.telefono] : opts.telefonosLlamada,
    contactosLlamada: opts.contactosLlamada,
    telefonosDm: [],
    contactosDm: [],
    duracionSeg: opts.duracionSeg,
    equipo: { imei: 'demo' },
    nombre: 'DEMO',
    kind: 'fuera_rango',
  });
}
