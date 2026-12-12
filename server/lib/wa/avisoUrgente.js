/**
 * Aviso urgente tras primer alerta + esperas:
 * - Webhook (llamada) con mensaje + número + duración
 * - DM WhatsApp al contacto (gráfica; + datos si fuera de rango)
 */
import { distanciaAlBorde, horaLimaCorta } from './asistenteLogica.js';
import { normalizarTelefono, jidDeTelefono } from './telefono.js';
import { encolarTexto } from './outbox.js';
import { graficaHoras, imagenDatosRelevantes } from './consultaEquipo.js';

export const MARGEN_URGENTE_DEFAULT_C = 3;
export const DURACION_LLAMADA_DEFAULT_SEG = 30;

export function normalizarAvisoUrgente(raw = {}, previo = {}) {
  const base = previo && typeof previo === 'object' ? previo : {};
  const src = raw && typeof raw === 'object' ? raw : {};
  const margen = Number(src.margenC ?? base.margenC ?? MARGEN_URGENTE_DEFAULT_C);
  const duracion = Number(src.duracionSeg ?? base.duracionSeg ?? DURACION_LLAMADA_DEFAULT_SEG);
  const url = String(src.webhookUrl ?? base.webhookUrl ?? '').trim();
  const key = String(src.webhookKey ?? base.webhookKey ?? '').trim();
  const telefono = normalizarTelefono(src.telefono ?? base.telefono ?? '');
  return {
    activo: src.activo === true || (src.activo == null && base.activo === true),
    webhookUrl: url,
    webhookKey: key,
    telefono,
    margenC: Number.isFinite(margen) ? Math.min(20, Math.max(0, margen)) : MARGEN_URGENTE_DEFAULT_C,
    duracionSeg: Number.isFinite(duracion)
      ? Math.min(120, Math.max(10, Math.round(duracion)))
      : DURACION_LLAMADA_DEFAULT_SEG,
  };
}

/** Rango normal ensanchado: min−N … max+N. Fuera de eso = desviación grave. */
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
    return `Alerta urgente ZTRACK. El equipo ${equipo} sigue APAGADO tras el seguimiento en el grupo ${grupo || 'WhatsApp'}. Lleva ${horasTxt}. Revisar de inmediato.`;
  }
  if (kind === 'fuera_linea') {
    return `Alerta urgente ZTRACK. El equipo ${equipo} sigue sin cobertura tras el seguimiento en ${grupo || 'WhatsApp'}. Lleva ${horasTxt}. Revisar de inmediato.`;
  }
  const ret = Number.isFinite(Number(retorno)) ? `${Number(retorno).toFixed(1)} °C` : 'sin dato';
  const dist = Number.isFinite(Number(distancia)) ? `${Number(distancia).toFixed(1)} °C del borde` : 'lejos del rango';
  const setTxt = Number.isFinite(Number(set)) ? `set ${Number(set).toFixed(1)} °C` : '';
  const sup = Number.isFinite(Number(suministro)) ? `suministro ${Number(suministro).toFixed(1)} °C` : '';
  return [
    `Alerta urgente ZTRACK. El equipo ${equipo} sigue fuera de rango tras esperas y seguimiento.`,
    `Lleva ${horasTxt}. Retorno ${ret}${setTxt ? `, ${setTxt}` : ''}${sup ? `, ${sup}` : ''}. Está a ${dist}.`,
    `Grupo ${grupo || 'WhatsApp'}. Revisar de inmediato.`,
  ].join(' ');
}

/**
 * ¿Corresponde aviso urgente en este seguimiento?
 * - Ya hubo primer aviso (caso abierto).
 * - Se va a reenviar (texto/gráfica) tras esperas (≥1 espera hecha) o es apagado/cobertura.
 * - Fuera de rango: retorno fuera del rango extendido (normal ± margen).
 */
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
  if (!au.webhookUrl && !au.telefono) {
    return { si: false, motivo: 'falta webhook o teléfono' };
  }
  if (kind === 'apagado' || kind === 'fuera_linea') {
    // Sin banda de temperatura: el próximo seguimiento tras el primer aviso ya es persistencia grave.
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
  if (!grave) {
    const banda = rangoUrgente(caja.min, caja.max, au.margenC);
    return {
      si: false,
      motivo: `dentro del rango extendido ${banda.min}…${banda.max} °C (no grave)`,
      au,
      banda,
    };
  }
  const banda = rangoUrgente(caja.min, caja.max, au.margenC);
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

/** Prueba manual desde la UI: mensaje, número y duración libres. */
export async function probarWebhookUrgente({
  webhookUrl,
  webhookKey,
  mensaje,
  telefono,
  duracionSeg,
} = {}) {
  const au = normalizarAvisoUrgente({
    activo: true,
    webhookUrl,
    webhookKey,
    telefono,
    duracionSeg,
  });
  if (!au.webhookUrl) {
    const error = new Error('Indique la URL del webhook.');
    error.status = 400;
    throw error;
  }
  const texto = String(mensaje || '').trim();
  if (texto.length < 3) {
    const error = new Error('Escriba un mensaje de al menos 3 caracteres.');
    error.status = 400;
    throw error;
  }
  const numero = numeroParaWebhook(au.telefono || telefono);
  if (!numero) {
    const error = new Error('Indique un número válido para la prueba.');
    error.status = 400;
    throw error;
  }
  const payload = {
    mensaje: texto,
    numeros: [numero],
    duracion_seg: au.duracionSeg,
    meta: { demo: true, at: new Date().toISOString() },
  };
  const result = await postWebhook(au, payload);
  return { ...result, payload };
}

async function enviarDmUrgente({ au, equipo, kind, nombre, relato }) {
  const jid = jidDeTelefono(au.telefono);
  if (!jid) return { ok: false, error: 'teléfono inválido' };
  const grafica = await graficaHoras(equipo, 12, {
    titulo: '12 h urgentes',
    episodio: null,
  }).catch(() => null);
  if (!grafica?.media) return { ok: false, error: 'sin gráfica' };
  const cabeza = `*AVISO URGENTE*\n*${nombre}*\n${relato}`;
  encolarTexto(jid, cabeza, {
    esAlerta: true,
    telefono: jid,
    tipo: 'aviso_urgente_dm',
    media: grafica.media,
    clave: `urgente|${equipo.imei || nombre}|grafica|${Date.now()}`,
  });
  if (kind === 'fuera_rango') {
    const tabla = await imagenDatosRelevantes(equipo).catch(() => null);
    if (tabla?.media) {
      encolarTexto(jid, tabla.texto || `Datos del equipo *${nombre}*.`, {
        esAlerta: true,
        telefono: jid,
        tipo: 'aviso_urgente_dm',
        media: tabla.media,
        clave: `urgente|${equipo.imei || nombre}|tabla|${Date.now()}`,
      });
    }
  }
  return { ok: true, jid };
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
  const numero = numeroParaWebhook(au.telefono);
  const payload = {
    mensaje,
    numeros: numero ? [numero] : [],
    duracion_seg: au.duracionSeg,
    meta: {
      imei: dispositivo?.imei || null,
      nombre,
      kind,
      grupo: cfg?.nombre || null,
      margen_c: au.margenC,
      banda_urgente: evalUrgente?.banda || null,
      at: new Date().toISOString(),
    },
  };
  const webhook = await postWebhook(au, payload);
  const dm = au.telefono
    ? await enviarDmUrgente({
        au,
        equipo,
        kind,
        nombre,
        relato: [
          kind === 'fuera_rango'
            ? 'Sigue *fuera de rango* tras esperas; desviación grave respecto al rango extendido.'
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
          .join(' '),
      })
    : { ok: false, error: 'sin teléfono' };

  if (typeof anotarDecision === 'function') {
    void anotarDecision({
      dispositivo,
      nombre,
      texto: [
        `${horaLimaCorta()} aviso_urgente.`,
        evalUrgente?.motivo || 'situacion grave',
        webhook.ok ? 'Webhook OK.' : `Webhook falló: ${webhook.error}.`,
        dm.ok ? `DM a ${au.telefono}.` : `DM: ${dm.error}.`,
        mensaje.slice(0, 180),
      ]
        .filter(Boolean)
        .join(' '),
    });
  }
  return { webhook, dm, payload, mensaje };
}
