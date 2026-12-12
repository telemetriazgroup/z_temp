/**
 * Aviso urgente:
 * - Primera llamada a umbral×2 h (ej. apagado 2 h → llamada a las 4 h)
 * - Amable recordatorio 1 a +2 h; luego cada hora (2, 3, …) mientras persista
 * - Fuera de rango: misma cadencia + margen extendido
 * - Contactos con nombre opcional y alcance (ambos / apagado / fuera_rango)
 * - DM con gráfica 12 h (+ datos si fuera de rango)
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
export const MS_HORA = 60 * 60 * 1000;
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

export function normalizarAlcance(valor) {
  const s = String(valor || 'ambos')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '_');
  if (['apagado', 'apagados', 'cobertura', 'sin_cobertura', 'fuera_linea'].includes(s)) {
    return 'apagado';
  }
  if (['fuera_rango', 'rango', 'fuera', 'temperatura'].includes(s)) return 'fuera_rango';
  return 'ambos';
}

export function contactoAplicaAKind(contacto, kind) {
  const a = normalizarAlcance(contacto?.alcance);
  if (a === 'ambos') return true;
  if (a === 'fuera_rango') return kind === 'fuera_rango';
  return kind === 'apagado' || kind === 'fuera_linea';
}

export function horasPrimeraLlamada(umbralHoras) {
  const u = Number(umbralHoras);
  const base = Number.isFinite(u) && u > 0 ? u : 2;
  return base * 2;
}

/** Mensaje TTS. Recordatorio: "Amable recordatorio N. …" */
export function mensajeUrgenteWebhook({
  nombre,
  kind,
  persona = '',
  horas = null,
  tipo = 'primera',
  numeroRecordatorio = 0,
} = {}) {
  const equipo = nombreParaAudio(nombre);
  const tipoEvt = etiquetaKindMayus(kind);
  const saludo = String(persona || '').trim() ? `Hola ${String(persona).trim()}. ` : '';
  const horasTxt = Number.isFinite(Number(horas))
    ? ` Lleva ${Math.round(Number(horas) * 10) / 10} horas.`
    : '';
  if (tipo === 'recordatorio' && Number(numeroRecordatorio) >= 1) {
    return `${saludo}Amable recordatorio ${Number(numeroRecordatorio)}. Evento (${tipoEvt}) ${equipo}.${horasTxt} Revisar de inmediato.`;
  }
  return `${saludo}Evento (${tipoEvt}) ${equipo}.${horasTxt} Revisar de inmediato.`;
}

function parseContactoLinea(linea) {
  const raw = String(linea || '').trim();
  if (!raw) return null;
  // "Luis 929467505 ambos" | "Mario:929… apagado" | "929467505"
  const m = raw.match(
    /^(?:([^0-9+]+?)[\s,:;\-]+)?([+0-9][0-9\s\-.]{6,})(?:\s+(ambos|apagado|apagados|fuera_rango|rango|fuera|cobertura))?$/i
  );
  if (m) {
    const nombre = String(m[1] || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40);
    const telefono = normalizarTelefono(m[2]);
    const alcance = normalizarAlcance(m[3] || 'ambos');
    if (telefono && telefono.length >= 8) return { nombre, telefono, alcance };
  }
  const soloTel = normalizarTelefono(raw);
  if (soloTel && soloTel.length >= 8) return { nombre: '', telefono: soloTel, alcance: 'ambos' };
  return null;
}

function normalizarContactoObj(item) {
  if (!item || typeof item !== 'object') return null;
  const telefono = normalizarTelefono(item.telefono ?? item.numero ?? item.tel ?? '');
  if (!telefono || telefono.length < 8) return null;
  const nombre = String(item.nombre || item.name || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
  return {
    nombre,
    telefono,
    alcance: normalizarAlcance(item.alcance ?? item.tipo ?? item.avisos ?? 'ambos'),
  };
}

export function listaContactos(valor, fallback = []) {
  const crudo = Array.isArray(valor)
    ? valor
    : valor != null && valor !== ''
      ? [valor]
      : fallback;
  const out = [];
  const vistos = new Set();
  for (const item of crudo) {
    const c =
      item && typeof item === 'object' && !Array.isArray(item)
        ? normalizarContactoObj(item)
        : parseContactoLinea(item);
    if (!c || vistos.has(c.telefono)) continue;
    vistos.add(c.telefono);
    out.push(c);
  }
  return out;
}

function contactosDesdeLegacy(src, base) {
  if (Array.isArray(src.contactos) || Array.isArray(base.contactos)) {
    return listaContactos(src.contactos ?? base.contactos);
  }
  if (Array.isArray(src.contactosLlamada) || Array.isArray(base.contactosLlamada)) {
    return listaContactos(src.contactosLlamada ?? base.contactosLlamada);
  }
  const legacyTel = normalizarTelefono(src.telefono ?? base.telefono ?? '');
  return listaContactos(src.telefonosLlamada ?? base.telefonosLlamada, legacyTel ? [legacyTel] : []);
}

export function normalizarAvisoUrgente(raw = {}, previo = {}) {
  const base = previo && typeof previo === 'object' ? previo : {};
  const src = raw && typeof raw === 'object' ? raw : {};
  const margen = Number(src.margenC ?? base.margenC ?? MARGEN_URGENTE_DEFAULT_C);
  const duracion = Number(src.duracionSeg ?? base.duracionSeg ?? DURACION_LLAMADA_DEFAULT_SEG);
  const url = String(src.webhookUrl ?? base.webhookUrl ?? '').trim();
  const key = String(src.webhookKey ?? base.webhookKey ?? '').trim();
  const contactos = contactosDesdeLegacy(src, base);
  let contactosDm = [];
  if (Array.isArray(src.contactosDm) || Array.isArray(base.contactosDm)) {
    contactosDm = listaContactos(src.contactosDm ?? base.contactosDm);
  }
  if (!contactosDm.length) contactosDm = contactos.map((c) => ({ ...c }));
  const horaDesde = Number(src.horaDesde ?? base.horaDesde ?? HORA_DESDE_URGENTE_DEFAULT);
  const horaHasta = Number(src.horaHasta ?? base.horaHasta ?? HORA_HASTA_URGENTE_DEFAULT);
  return {
    activo: src.activo === true || (src.activo == null && base.activo === true),
    webhookUrl: url,
    webhookKey: key,
    telefono: contactos[0]?.telefono || '',
    telefonosLlamada: contactos.map((c) => c.telefono),
    telefonosDm: contactosDm.map((c) => c.telefono),
    contactos,
    contactosLlamada: contactos,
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

export function tocaEvaluarUrgente(envio, { horas, umbralHoras, now = new Date() } = {}) {
  if (!envio || typeof envio !== 'object') return false;
  if (envio.avisoUrgentePendiente) return true;
  const count = Number(envio.avisosUrgentesCount) || 0;
  const umbralPrimera = horasPrimeraLlamada(umbralHoras);
  if (count === 0) {
    return Number.isFinite(Number(horas)) && Number(horas) >= umbralPrimera;
  }
  const ultimo = Date.parse(envio.avisoUrgenteUltimoAt || envio.avisoUrgenteAt || '');
  if (!Number.isFinite(ultimo)) return true;
  const esperaMs = count === 1 ? 2 * MS_HORA : MS_HORA;
  return now.getTime() - ultimo >= esperaMs;
}

/**
 * Decide si corresponde primera llamada o amable recordatorio N.
 */
export function debeAvisarUrgente({
  cfg,
  kind,
  umbralHoras = 2,
  horas = null,
  caja = null,
  avisosUrgentesCount = 0,
  avisoUrgenteUltimoAt = null,
  avisoUrgenteAt = null,
  now = new Date(),
} = {}) {
  const au = normalizarAvisoUrgente(cfg?.avisoUrgente);
  if (!au.activo) return { si: false, motivo: 'aviso urgente desactivado', au };
  if (!au.webhookUrl && !au.contactos.length) {
    return { si: false, motivo: 'falta webhook o contactos', au };
  }

  let banda = null;
  let distanciaUrgente = null;
  let motivoGrave = '';

  if (kind === 'apagado' || kind === 'fuera_linea') {
    motivoGrave = `${kind} persiste`;
  } else if (kind === 'fuera_rango') {
    if (!caja || caja.min == null || caja.max == null) {
      return { si: false, motivo: 'sin banda de temperatura', au };
    }
    banda = rangoUrgente(caja.min, caja.max, au.margenC);
    if (!fueraDeRangoUrgente(caja.ret, caja.min, caja.max, au.margenC)) {
      return {
        si: false,
        motivo: `dentro del rango extendido ${banda.min}…${banda.max} °C (no grave)`,
        au,
        banda,
      };
    }
    distanciaUrgente = distanciaAlBorde(caja.ret, banda.min, banda.max);
    motivoGrave = `fuera del rango extendido ${banda.min}…${banda.max} °C`;
  } else {
    return { si: false, motivo: 'tipo no aplica', au };
  }

  const count = Number(avisosUrgentesCount) || 0;
  const umbralPrimera = horasPrimeraLlamada(umbralHoras);
  const h = Number(horas);

  let tipo = 'primera';
  let numeroRecordatorio = 0;

  if (count === 0) {
    if (!Number.isFinite(h) || h < umbralPrimera) {
      return {
        si: false,
        motivo: `aún no llegan ${umbralPrimera} h para la primera llamada (umbral grupo ${umbralHoras} h × 2)`,
        au,
        banda,
        distanciaUrgente,
      };
    }
    tipo = 'primera';
  } else {
    const ultimo = Date.parse(avisoUrgenteUltimoAt || avisoUrgenteAt || '');
    const esperaMs = count === 1 ? 2 * MS_HORA : MS_HORA;
    const falta = Number.isFinite(ultimo) ? esperaMs - (now.getTime() - ultimo) : 0;
    if (Number.isFinite(ultimo) && falta > 0) {
      return {
        si: false,
        motivo: `próximo amable recordatorio en ${Math.ceil(falta / 60000)} min`,
        au,
        banda,
        distanciaUrgente,
      };
    }
    tipo = 'recordatorio';
    numeroRecordatorio = count; // 1, 2, 3…
  }

  if (!enVentanaAvisoUrgente(au, now)) {
    return {
      si: false,
      diferir: true,
      tipo,
      numeroRecordatorio,
      motivo: `fuera de horario de llamadas (${String(au.horaDesde).padStart(2, '0')}:00–${String(au.horaHasta).padStart(2, '0')}:00 Lima)`,
      au,
      banda,
      distanciaUrgente,
    };
  }

  return {
    si: true,
    tipo,
    numeroRecordatorio,
    motivo:
      tipo === 'primera'
        ? `primera llamada a las ${Math.round(h * 10) / 10} h (${motivoGrave})`
        : `amable recordatorio ${numeroRecordatorio} (${motivoGrave})`,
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

export async function postWebhookContactos(
  au,
  { mensajeBase, kind, nombreEquipo, horas, tipo, numeroRecordatorio, meta = {} } = {}
) {
  const todos = au.contactos?.length
    ? au.contactos
    : au.contactosLlamada?.length
      ? au.contactosLlamada
      : listaContactos(au.telefonosLlamada);
  const contactos = todos.filter((c) => contactoAplicaAKind(c, kind));
  if (!contactos.length) {
    return { ok: false, error: 'sin contactos para este tipo de evento', detalle: [] };
  }
  const detalle = [];
  let okAlguno = false;
  let ultimoError = null;
  for (const c of contactos) {
    const num = numeroParaWebhook(c.telefono);
    if (!num) continue;
    let mensajeFinal =
      String(mensajeBase || '').trim() ||
      mensajeUrgenteWebhook({
        nombre: nombreEquipo,
        kind,
        persona: c.nombre,
        horas,
        tipo,
        numeroRecordatorio,
      });
    if (c.nombre && !/^hola\s/i.test(mensajeFinal)) {
      mensajeFinal = `Hola ${c.nombre}. ${mensajeFinal}`;
    }
    const payload = {
      mensaje: mensajeFinal,
      numeros: [num],
      duracion_seg: au.duracionSeg,
      meta: {
        ...meta,
        contacto: c.nombre || null,
        telefono: c.telefono,
        alcance: c.alcance,
      },
    };
    const r = await postWebhook(au, payload);
    detalle.push({
      nombre: c.nombre || null,
      telefono: c.telefono,
      alcance: c.alcance,
      numero: num,
      mensaje: mensajeFinal,
      ...r,
    });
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

async function enviarDmANumeros({ contactos, equipo, kind, nombre, relato }) {
  const lista = (contactos || []).filter((c) => contactoAplicaAKind(c, kind));
  if (!lista.length) return { ok: false, error: 'sin teléfonos DM para este evento', enviados: [] };
  const nombreAudio = nombreParaAudio(nombre);
  const grafica = await graficaHoras(equipo, 12, {
    titulo: '12 h urgentes',
    episodio: null,
  }).catch(() => null);
  if (!grafica?.media) return { ok: false, error: 'sin gráfica', enviados: [] };
  const enviados = [];
  let tabla = null;
  if (kind === 'fuera_rango') {
    tabla = await imagenDatosRelevantes(equipo).catch(() => null);
  }
  for (const c of lista) {
    const tel = c.telefono;
    const jid = jidDeTelefono(tel);
    if (!jid) continue;
    const textoCabeza = c.nombre
      ? `*AVISO URGENTE*\nHola ${c.nombre}.\n*${nombreAudio}*\n${relato}`
      : `*AVISO URGENTE*\n*${nombreAudio}*\n${relato}`;
    encolarTexto(jid, textoCabeza, {
      esAlerta: true,
      telefono: jid,
      tipo: 'aviso_urgente_dm',
      media: grafica.media,
      clave: `urgente|${equipo.imei || nombre}|grafica|${tel}|${Date.now()}`,
    });
    if (tabla?.media) {
      encolarTexto(jid, tabla.texto || `Datos del equipo *${nombreAudio}*.`, {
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
  const tipo = evalUrgente?.tipo || 'primera';
  const numeroRecordatorio = Number(evalUrgente?.numeroRecordatorio) || 0;
  const mensajeBase = mensajeUrgenteWebhook({
    nombre,
    kind,
    horas,
    tipo,
    numeroRecordatorio,
  });
  const webhook = await postWebhookContactos(au, {
    mensajeBase,
    kind,
    nombreEquipo: nombre,
    horas,
    tipo,
    numeroRecordatorio,
    meta: {
      imei: dispositivo?.imei || null,
      nombre: nombreAudio,
      kind,
      grupo: cfg?.nombre || null,
      margen_c: au.margenC,
      banda_urgente: evalUrgente?.banda || null,
      tipo,
      numeroRecordatorio,
      origen,
      at: new Date().toISOString(),
    },
  });
  const relatoDm = [
    tipo === 'recordatorio'
      ? `*Amable recordatorio ${numeroRecordatorio}*.`
      : '*Aviso urgente*.',
    `Hay un problema de *${etiquetaKind(kind)}* en el equipo *${nombreAudio}*.`,
    Number.isFinite(Number(horas))
      ? `Lleva aprox. *${Math.round(Number(horas) * 10) / 10} h*.`
      : '',
    kind === 'fuera_rango'
      ? 'Sigue fuera del rango extendido.'
      : kind === 'apagado'
        ? 'Sigue *APAGADO*.'
        : 'Sigue sin cobertura.',
    caja?.ret != null ? `Retorno ${caja.ret.toFixed(1)} °C.` : '',
    evalUrgente?.banda
      ? `Umbral grave ${evalUrgente.banda.min}…${evalUrgente.banda.max} °C (margen ${au.margenC} °C).`
      : '',
    `Grupo: ${cfg?.nombre || '—'}.`,
    'Gráfica de las últimas 12 horas.',
  ]
    .filter(Boolean)
    .join(' ');
  const dmContactos = au.contactosDm?.length ? au.contactosDm : au.contactos;
  const dm = await enviarDmANumeros({
    contactos: dmContactos,
    equipo,
    kind,
    nombre,
    relato: relatoDm,
  });

  const mensajeHist = (webhook.mensajes && webhook.mensajes[0]) || mensajeBase;
  const hist = registrarHistorialAvisoUrgente({
    origen,
    tipo,
    numeroRecordatorio,
    jid: cfg?.jid || null,
    grupo: cfg?.nombre || null,
    imei: dispositivo?.imei || null,
    nombre: nombreAudio,
    kind,
    horas: Number.isFinite(Number(horas)) ? Number(horas) : null,
    mensaje: mensajeHist,
    mensajes: webhook.mensajes || [mensajeHist],
    numerosLlamada: webhook.numeros || [],
    contactosLlamada: (webhook.detalle || []).map((d) => ({
      nombre: d.nombre,
      telefono: d.telefono,
      alcance: d.alcance,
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
        `${horaLimaCorta()} aviso_urgente ${tipo}${numeroRecordatorio ? ` #${numeroRecordatorio}` : ''}.`,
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
  return { webhook, dm, mensaje: mensajeHist, historialId: hist.id, tipo, numeroRecordatorio };
}

export async function probarAvisoUrgenteCompleto({
  au: auRaw,
  mensaje = null,
  telefonosLlamada = null,
  telefonosDm = null,
  contactos = null,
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
  tipo = 'primera',
  numeroRecordatorio = 0,
} = {}) {
  const au = normalizarAvisoUrgente({
    ...auRaw,
    contactos: contactos ?? contactosLlamada ?? auRaw?.contactos,
    contactosLlamada: contactosLlamada ?? contactos ?? auRaw?.contactosLlamada,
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
    String(mensaje || '').trim() ||
    mensajeUrgenteWebhook({
      nombre,
      kind: kindOk,
      horas,
      tipo,
      numeroRecordatorio,
    });
  if (mensajeBase.length < 3) {
    const error = new Error('Escriba un mensaje para la llamada.');
    error.status = 400;
    throw error;
  }
  if (!au.contactos.length) {
    const error = new Error('Indique al menos un contacto/número para la API de llamadas.');
    error.status = 400;
    throw error;
  }
  const webhook = await postWebhookContactos(au, {
    mensajeBase,
    kind: kindOk,
    nombreEquipo: nombre,
    horas,
    tipo,
    numeroRecordatorio,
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
    Number.isFinite(Number(horas))
      ? `Lleva aprox. *${Math.round(Number(horas) * 10) / 10} h*.`
      : '',
    'Le enviamos la telemetría de las últimas 12 horas por este chat.',
    caja?.ret != null ? `Retorno ${caja.ret.toFixed(1)} °C.` : '',
    `Grupo: ${grupoNombre || '—'}.`,
  ]
    .filter(Boolean)
    .join(' ');
  const dm = await enviarDmANumeros({
    contactos: au.contactosDm.length ? au.contactosDm : au.contactos,
    equipo,
    kind: kindOk,
    nombre,
    relato: relatoDm,
  });
  const mensajeHist = (webhook.mensajes && webhook.mensajes[0]) || mensajeBase;
  const hist = registrarHistorialAvisoUrgente({
    origen: 'demo',
    tipo,
    numeroRecordatorio,
    jid,
    grupo: grupoNombre,
    rowKey,
    imei,
    codigo,
    nombre: nombreAudio,
    kind: kindOk,
    horas: Number.isFinite(Number(horas)) ? Number(horas) : null,
    mensaje: mensajeHist,
    mensajes: webhook.mensajes || [mensajeHist],
    numerosLlamada: webhook.numeros || [],
    contactosLlamada: (webhook.detalle || []).map((d) => ({
      nombre: d.nombre,
      telefono: d.telefono,
      alcance: d.alcance,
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

/** @deprecated */
export async function probarWebhookUrgente(opts = {}) {
  const au = normalizarAvisoUrgente({
    webhookUrl: opts.webhookUrl,
    webhookKey: opts.webhookKey,
    telefonosLlamada: opts.telefono ? [opts.telefono] : opts.telefonosLlamada,
    contactos: opts.contactos || opts.contactosLlamada,
    duracionSeg: opts.duracionSeg,
  });
  return probarAvisoUrgenteCompleto({
    au,
    mensaje: opts.mensaje,
    contactos: opts.contactos || opts.contactosLlamada,
    telefonosLlamada: opts.telefono ? [opts.telefono] : opts.telefonosLlamada,
    contactosDm: [],
    duracionSeg: opts.duracionSeg,
    equipo: { imei: 'demo' },
    nombre: 'DEMO',
    kind: 'fuera_rango',
  });
}
