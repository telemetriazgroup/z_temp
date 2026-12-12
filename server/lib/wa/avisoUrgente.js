/**
 * Aviso urgente tras primer alerta + esperas:
 * - Webhook (llamada) a uno o varios números
 * - DM WhatsApp con gráfica 12 h (+ datos si fuera de rango)
 * - Historial de envíos a la API
 */
import { distanciaAlBorde, horaLimaCorta } from './asistenteLogica.js';
import { normalizarTelefono, jidDeTelefono } from './telefono.js';
import { encolarTexto } from './outbox.js';
import { graficaHoras, imagenDatosRelevantes } from './consultaEquipo.js';
import { readJson, writeJson, uid } from '../store.js';

export const MARGEN_URGENTE_DEFAULT_C = 3;
export const DURACION_LLAMADA_DEFAULT_SEG = 30;
const HIST_FILE = 'aviso_urgente_historial.json';
const HIST_MAX = 200;

function listaTelefonos(valor, fallback = []) {
  const crudo = Array.isArray(valor) ? valor : valor != null && valor !== '' ? [valor] : fallback;
  const out = [];
  for (const item of crudo) {
    const n = normalizarTelefono(item);
    if (n && n.length >= 8 && !out.includes(n)) out.push(n);
  }
  return out;
}

export function normalizarAvisoUrgente(raw = {}, previo = {}) {
  const base = previo && typeof previo === 'object' ? previo : {};
  const src = raw && typeof raw === 'object' ? raw : {};
  const margen = Number(src.margenC ?? base.margenC ?? MARGEN_URGENTE_DEFAULT_C);
  const duracion = Number(src.duracionSeg ?? base.duracionSeg ?? DURACION_LLAMADA_DEFAULT_SEG);
  const url = String(src.webhookUrl ?? base.webhookUrl ?? '').trim();
  const key = String(src.webhookKey ?? base.webhookKey ?? '').trim();
  const legacyTel = normalizarTelefono(src.telefono ?? base.telefono ?? '');
  const telefonosLlamada = listaTelefonos(
    src.telefonosLlamada ?? base.telefonosLlamada,
    legacyTel ? [legacyTel] : []
  );
  const telefonosDm = listaTelefonos(
    src.telefonosDm ?? base.telefonosDm,
    legacyTel ? [legacyTel] : telefonosLlamada
  );
  return {
    activo: src.activo === true || (src.activo == null && base.activo === true),
    webhookUrl: url,
    webhookKey: key,
    /** @deprecated usar telefonosLlamada / telefonosDm */
    telefono: telefonosLlamada[0] || telefonosDm[0] || '',
    telefonosLlamada,
    telefonosDm,
    margenC: Number.isFinite(margen) ? Math.min(20, Math.max(0, margen)) : MARGEN_URGENTE_DEFAULT_C,
    duracionSeg: Number.isFinite(duracion)
      ? Math.min(120, Math.max(10, Math.round(duracion)))
      : DURACION_LLAMADA_DEFAULT_SEG,
  };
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
  return listaTelefonos(lista)
    .map(numeroParaWebhook)
    .filter(Boolean);
}

export function mensajeUrgenteWebhook({
  nombre,
  kind,
  horas = null,
  retorno = null,
  suministro = null,
  set = null,
  distancia = null,
  grupo = '',
} = {}) {
  const horasTxt =
    Number.isFinite(Number(horas)) ? `${Math.round(Number(horas) * 10) / 10} horas` : 'varias horas';
  const equipo = String(nombre || 'equipo').trim();
  if (kind === 'apagado') {
    return `Alerta urgente ZTRACK. Hay un problema de apagado en el equipo ${equipo}. Sigue APAGADO. Lleva ${horasTxt}. Revisar de inmediato. Grupo ${grupo || 'WhatsApp'}.`;
  }
  if (kind === 'fuera_linea') {
    return `Alerta urgente ZTRACK. Hay un problema de cobertura en el equipo ${equipo}. Sigue sin cobertura. Lleva ${horasTxt}. Revisar de inmediato. Grupo ${grupo || 'WhatsApp'}.`;
  }
  const ret = Number.isFinite(Number(retorno)) ? `${Number(retorno).toFixed(1)} grados` : 'sin dato';
  const dist = Number.isFinite(Number(distancia)) ? `${Number(distancia).toFixed(1)} grados del borde` : 'lejos del rango';
  const setTxt = Number.isFinite(Number(set)) ? `set ${Number(set).toFixed(1)}` : '';
  return [
    `Alerta urgente ZTRACK. Hay un problema de fuera de rango en el equipo ${equipo}.`,
    `Lleva ${horasTxt}. Retorno ${ret}${setTxt ? `, ${setTxt}` : ''}. Está a ${dist}.`,
    `Grupo ${grupo || 'WhatsApp'}. Revisar de inmediato.`,
  ].join(' ');
}

export function etiquetaKind(kind) {
  if (kind === 'apagado') return 'APAGADO';
  if (kind === 'fuera_linea') return 'sin cobertura';
  if (kind === 'fuera_rango') return 'fuera de rango';
  return kind || 'alerta';
}

export function debeAvisarUrgente({
  cfg,
  kind,
  decisionAccion,
  esperasHechas = 0,
  caja = null,
  yaEnviadoUrgente = false,
} = {}) {
  const au = normalizarAvisoUrgente(cfg?.avisoUrgente);
  if (!au.activo) return { si: false, motivo: 'aviso urgente desactivado' };
  if (yaEnviadoUrgente) return { si: false, motivo: 'ya se envió urgente en este episodio' };
  if (decisionAccion !== 'texto' && decisionAccion !== 'grafica') {
    return { si: false, motivo: 'no es un seguimiento de envío' };
  }
  if (!au.webhookUrl && !au.telefonosDm.length && !au.telefonosLlamada.length) {
    return { si: false, motivo: 'falta webhook o teléfonos' };
  }
  if (kind === 'apagado' || kind === 'fuera_linea') {
    return { si: true, motivo: `${kind} persiste en seguimiento`, au };
  }
  if (kind !== 'fuera_rango') return { si: false, motivo: 'tipo no aplica' };
  if (Number(esperasHechas) < 1) {
    return { si: false, motivo: 'aún no hubo esperas de 30 min en este episodio' };
  }
  if (!caja || caja.min == null || caja.max == null) {
    return { si: false, motivo: 'sin banda de temperatura' };
  }
  const grave = fueraDeRangoUrgente(caja.ret, caja.min, caja.max, au.margenC);
  const banda = rangoUrgente(caja.min, caja.max, au.margenC);
  if (!grave) {
    return {
      si: false,
      motivo: `dentro del rango extendido ${banda.min}…${banda.max} °C (no grave)`,
      au,
      banda,
    };
  }
  const dist = distanciaAlBorde(caja.ret, banda.min, banda.max);
  return {
    si: true,
    motivo: `fuera del rango extendido ${banda.min}…${banda.max} °C (distancia ${dist} °C)`,
    au,
    banda,
    distanciaUrgente: dist,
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

async function enviarDmANumeros({ telefonos, equipo, kind, nombre, relato }) {
  const lista = listaTelefonos(telefonos);
  if (!lista.length) return { ok: false, error: 'sin teléfonos DM', enviados: [] };
  const grafica = await graficaHoras(equipo, 12, {
    titulo: '12 h urgentes',
    episodio: null,
  }).catch(() => null);
  if (!grafica?.media) return { ok: false, error: 'sin gráfica', enviados: [] };
  const cabeza = `*AVISO URGENTE*\n*${nombre}*\n${relato}`;
  const enviados = [];
  let tabla = null;
  if (kind === 'fuera_rango') {
    tabla = await imagenDatosRelevantes(equipo).catch(() => null);
  }
  for (const tel of lista) {
    const jid = jidDeTelefono(tel);
    if (!jid) continue;
    encolarTexto(jid, cabeza, {
      esAlerta: true,
      telefono: jid,
      tipo: 'aviso_urgente_dm',
      media: grafica.media,
      clave: `urgente|${equipo.imei || nombre}|grafica|${tel}|${Date.now()}`,
    });
    if (tabla?.media) {
      encolarTexto(jid, tabla.texto || `Datos del equipo *${nombre}*.`, {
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
  const mensaje = mensajeUrgenteWebhook({
    nombre,
    kind,
    horas,
    retorno: caja?.ret,
    suministro: caja?.sup,
    set: caja?.set,
    distancia: evalUrgente?.distanciaUrgente ?? caja?.distancia,
    grupo: cfg?.nombre || '',
  });
  const numeros = numerosParaWebhook(au.telefonosLlamada);
  const payload = {
    mensaje,
    numeros,
    duracion_seg: au.duracionSeg,
    meta: {
      imei: dispositivo?.imei || null,
      nombre,
      kind,
      grupo: cfg?.nombre || null,
      margen_c: au.margenC,
      banda_urgente: evalUrgente?.banda || null,
      origen,
      at: new Date().toISOString(),
    },
  };
  const webhook = numeros.length
    ? await postWebhook(au, payload)
    : { ok: false, error: 'sin números de llamada' };
  const relatoDm = [
    `Hay un problema de *${etiquetaKind(kind)}* en el equipo *${nombre}*.`,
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
    telefonos: au.telefonosDm,
    equipo,
    kind,
    nombre,
    relato: relatoDm,
  });

  const hist = registrarHistorialAvisoUrgente({
    origen,
    jid: cfg?.jid || null,
    grupo: cfg?.nombre || null,
    rowKey: null,
    imei: dispositivo?.imei || null,
    nombre,
    kind,
    mensaje,
    numerosLlamada: numeros,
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
      nombre,
      texto: [
        `${horaLimaCorta()} aviso_urgente.`,
        evalUrgente?.motivo || 'situacion grave',
        webhook.ok ? `Webhook OK → ${numeros.join(', ') || '—'}.` : `Webhook falló: ${webhook.error}.`,
        dm.ok ? `DM a ${(dm.enviados || []).join(', ')}.` : `DM: ${dm.error}.`,
        mensaje.slice(0, 160),
      ]
        .filter(Boolean)
        .join(' '),
    });
  }
  return { webhook, dm, payload, mensaje, historialId: hist.id };
}

/**
 * Demo / prueba manual con equipo, mensaje de audio y DMs de telemetría.
 */
export async function probarAvisoUrgenteCompleto({
  au: auRaw,
  mensaje = null,
  telefonosLlamada = null,
  telefonosDm = null,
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
  const mensajeFinal =
    String(mensaje || '').trim() ||
    mensajeUrgenteWebhook({
      nombre,
      kind: kindOk,
      horas,
      retorno: caja?.ret,
      suministro: caja?.sup,
      set: caja?.set,
      distancia: caja?.distancia,
      grupo: grupoNombre,
    });
  if (mensajeFinal.length < 3) {
    const error = new Error('Escriba un mensaje para la llamada.');
    error.status = 400;
    throw error;
  }
  const numeros = numerosParaWebhook(au.telefonosLlamada);
  if (!numeros.length) {
    const error = new Error('Indique al menos un número para la API de llamadas.');
    error.status = 400;
    throw error;
  }
  const payload = {
    mensaje: mensajeFinal,
    numeros,
    duracion_seg: au.duracionSeg,
    meta: {
      demo: true,
      imei,
      rowKey,
      codigo,
      nombre,
      kind: kindOk,
      grupo: grupoNombre,
      at: new Date().toISOString(),
    },
  };
  const webhook = await postWebhook(au, payload);
  const relatoDm = [
    `Hay un problema de *${etiquetaKind(kindOk)}* en el equipo *${nombre}*.`,
    'Le enviamos la telemetría de las últimas 12 horas por este chat.',
    caja?.ret != null ? `Retorno ${caja.ret.toFixed(1)} °C.` : '',
    caja?.set != null ? `Set ${caja.set.toFixed(1)} °C.` : '',
    `Grupo: ${grupoNombre || '—'}.`,
  ]
    .filter(Boolean)
    .join(' ');
  const dm = await enviarDmANumeros({
    telefonos: au.telefonosDm.length ? au.telefonosDm : au.telefonosLlamada,
    equipo,
    kind: kindOk,
    nombre,
    relato: relatoDm,
  });
  const hist = registrarHistorialAvisoUrgente({
    origen: 'demo',
    jid,
    grupo: grupoNombre,
    rowKey,
    imei,
    codigo,
    nombre,
    kind: kindOk,
    mensaje: mensajeFinal,
    numerosLlamada: numeros,
    numerosDm: dm.enviados || [],
    duracionSeg: au.duracionSeg,
    webhookOk: webhook.ok === true,
    webhookError: webhook.ok ? null : webhook.error || null,
    dmOk: dm.ok === true,
    dmError: dm.ok ? null : dm.error || null,
  });
  return { webhook, dm, payload, mensaje: mensajeFinal, historialId: hist.id, historial: hist };
}

/** @deprecated usar probarAvisoUrgenteCompleto */
export async function probarWebhookUrgente(opts = {}) {
  const au = normalizarAvisoUrgente({
    webhookUrl: opts.webhookUrl,
    webhookKey: opts.webhookKey,
    telefonosLlamada: opts.telefono ? [opts.telefono] : opts.telefonosLlamada,
    duracionSeg: opts.duracionSeg,
  });
  return probarAvisoUrgenteCompleto({
    au,
    mensaje: opts.mensaje,
    telefonosLlamada: opts.telefono ? [opts.telefono] : opts.telefonosLlamada,
    telefonosDm: [],
    duracionSeg: opts.duracionSeg,
    equipo: { imei: 'demo' },
    nombre: 'DEMO',
    kind: 'fuera_rango',
  });
}
