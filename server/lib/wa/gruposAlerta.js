/**
 * Alertas a grupos de WhatsApp.
 * Un grupo no recibe nada hasta que se guarda con activo: true.
 * Automático de 05:00 a 22:00 (America/Lima). Fuera de ese horario
 * solo responde si mencionan al bot y piden una gráfica.
 */
import nodemailer from 'nodemailer';
import { readJson, writeJson } from '../store.js';
import { deviceRowKey } from '../telemetry.js';
import { isEquipoApagado } from '../powerState.js';
import {
  computeApagadoIntervals,
  enRangoTemperaturaAlertaFromDispositivo,
  fetchHistorialUltimasHoras,
  horasDesdeReferencia,
  sinceFueraCorregido,
} from '../historicalTelemetry.js';
import { lecturasDesde } from '../lecturas/recientes.js';
import { parseTelemetryTimestamp } from '../timezone.js';
import { ajusteDefrostAlerta } from '../analisis/defrostAlerta.js';
import { resolveRangoOptsForDevice } from '../deviceAlertConfigRepository.js';
import { getSmtpConfig } from '../smtpRepository.js';
import { getDeviceNameByImei, getDeviceNameByRowKey, getDeviceNamesView } from '../deviceNamesRepository.js';
import { listGruposEquipos } from '../gruposEquiposRepository.js';
import { loadCurrentDispositivos } from '../dashboard/fleetStore.js';
import { fechaCorta, graficaHoras, imagenDatosRelevantes } from './consultaEquipo.js';
import { temperaturaCajaValida } from '../lecturasValidas.js';
import { computeRangoLimites } from '../rangoTemperatura.js';
import {
  SILENCIO_MS,
  bordeUsado,
  clasificarTendencia,
  decidirPrealertaPrimera,
  decidirSeguimiento,
  distanciaAlBorde,
  esNombre4G,
  horaLimaCorta,
  notaDecision,
  reconocerAtencion,
  textoContinuacion,
  tocaRevisar,
} from './asistenteLogica.js';
import { horaConversada, relatoParaGrupo } from './analisisChat.js';
import {
  decisionDeAlerta,
  horasTexto,
  leyendaVueltaCombinada,
  marcaCobertura,
  referenciaCobertura,
  textoCoberturaInestable,
  textoRecuperacionGrupo,
  textoRecuperacionGrupoCombinado,
} from './cobertura.js';
import {
  debeAvisarUrgente,
  dispararAvisoUrgente,
  listarHistorialAvisoUrgente,
  mensajeUrgenteWebhook,
  normalizarAvisoUrgente,
  probarAvisoUrgenteCompleto,
  tocaEvaluarUrgente,
} from './avisoUrgente.js';
import { charlaMs, dentroDeVentana, leerAjustesWa } from './ajustes.js';
import { jidDeTelefono } from './telefono.js';
import { encolarTexto, ultimaOmision } from './outbox.js';
import { claveDe, marcaHora } from './entregaGrupo.js';
import { graficaReciente, idGraficaDe } from './historialGrupo.js';
import {
  alertaSuspendida,
  avisarSituacionGrave,
  cerrarSeguimientoAutomatico,
  faseDeHoras,
  guardarMensajesDeVentana,
  motivoCierre,
  registrarSeguimientoAlerta,
  textoFase,
} from './seguimientoAlerta.js';

const FILE = 'grupos_wa_alerta.json';
const AVISOS = 'grupos_wa_avisos.json';
const HISTORIAL = 'grupos_wa_historial.json';
const CORREO_SIN_GRAFICA = 'ztrack@zgroup.com.pe';

const UMBRAL_FUERA_RANGO = 2;
const UMBRAL_APAGADO = 2;
const UMBRAL_FUERA_LINEA = 3;

function horaLima(now) {
  const texto = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Lima',
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(now);
  return Number(texto);
}

export function enVentanaAlertaGrupo(now = new Date()) {
  const hora = horaLima(now);
  return hora >= 5 && hora < 22;
}

function horaDesdeDe(cfg) {
  const n = Number(cfg?.horaDesde);
  return Number.isInteger(n) && n >= 0 && n <= 23 ? n : 5;
}

function horaHastaDe(cfg) {
  const n = Number(cfg?.horaHasta);
  return Number.isInteger(n) && n >= 1 && n <= 24 ? n : 22;
}

export function enVentanaDeGrupo(cfg, now = new Date()) {
  const hora = horaLima(now);
  return hora >= horaDesdeDe(cfg) && hora < horaHastaDe(cfg);
}

function slotHorario(now) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const g = (tipo) => parts.find((p) => p.type === tipo)?.value ?? '';
  return `${g('year')}-${g('month')}-${g('day')}|${g('hour')}`;
}

const ESPERA_ENTRE_ALERTAS_MS = 60 * 60 * 1000;

function marcaEnvio(previo) {
  if (!previo || typeof previo !== 'object') return null;
  const at = new Date(previo.at).getTime();
  return Number.isFinite(at) ? { ...previo, ms: at } : null;
}

/** Una alerta por episodio. Otra del mismo equipo espera al menos una hora y a que el evento haya cerrado. */
export function puedeAvisarDeNuevo(previo, now = new Date()) {
  if (previo == null || previo === '') return true;
  if (typeof previo === 'string') return false;
  const marca = marcaEnvio(previo);
  if (!marca) return false;
  if (marca.abierto !== false) return false;
  return now.getTime() - marca.ms >= ESPERA_ENTRE_ALERTAS_MS;
}

function asegurarCola(avisos) {
  if (!Array.isArray(avisos.cola)) avisos.cola = [];
  return avisos.cola;
}

function anotarCola(avisos, item) {
  const cola = asegurarCola(avisos);
  if (cola.some((x) => x.jid === item.jid && x.rowKey === item.rowKey && x.kind === item.kind)) return false;
  cola.push({ ...item, puesto: Date.now() });
  return true;
}

function quitarDeCola(avisos, rowKey) {
  if (!Array.isArray(avisos.cola)) return false;
  const antes = avisos.cola.length;
  avisos.cola = avisos.cola.filter((x) => x.rowKey !== rowKey);
  return avisos.cola.length !== antes;
}

function enviosAbiertosDe(avisos, jid, rowKey) {
  const prefijo = `${jid}|${rowKey}|`;
  const out = [];
  for (const [clave, previo] of Object.entries(avisos.enviados || {})) {
    if (!clave.startsWith(prefijo)) continue;
    if (!previo || typeof previo !== 'object' || previo.abierto === false) continue;
    out.push({
      clave,
      kind: clave.slice(prefijo.length),
      since: previo.since || previo.at || null,
      menciones: Array.isArray(previo.menciones) ? previo.menciones : [],
      huboRespuesta: previo.huboRespuesta === true,
      mensajeId: previo.mensajeId || null,
    });
  }
  return out;
}

function horasEntre(since, now) {
  const ms = new Date(since || 0).getTime();
  if (!Number.isFinite(ms) || ms <= 0) return null;
  return (now.getTime() - ms) / 3600000;
}

function cajaDe(dispositivo) {
  const d = dispositivo?.ultimo_dato || {};
  const ret = temperaturaCajaValida(d.return_air);
  const sup = temperaturaCajaValida(d.temp_supply_1);
  const set = Number(d.set_point);
  const setOk = Number.isFinite(set) ? set : null;
  const rango = computeRangoLimites(setOk, resolveRangoOptsForDevice(deviceRowKey(dispositivo)));
  return {
    ret,
    sup,
    set: setOk,
    min: rango?.min ?? null,
    max: rango?.max ?? null,
    distancia: rango ? distanciaAlBorde(ret, rango.min, rango.max) : null,
    borde: rango ? bordeUsado(ret, rango.min, rango.max) : null,
  };
}

function anotarDuplicado(dispositivo, nombre, intentos, motivo) {
  if (!dispositivo) return;
  void anotarDecision({
    dispositivo,
    nombre,
    texto: `${horaLimaCorta()} duplicado evitado. ${motivo || 'WhatsApp ya tenía el mensaje.'} Intentos ${intentos}. No se volvió a enviar.`,
  });
}

function encolarAviso(jid, texto, opts, dispositivo, nombre) {
  const job = encolarTexto(jid, texto, {
    ...opts,
    esAlerta: true,
    telefono: jid,
    alDuplicado: ({ intentos, motivo }) => anotarDuplicado(dispositivo, nombre, intentos, motivo),
  });
  if (!job) {
    const o = ultimaOmision();
    if (o) anotarDuplicado(dispositivo, nombre, 0, o.motivo);
  }
  return job;
}

function guardarIdMensaje(clave, id) {
  if (!clave || !id) return;
  const avisos = leerAvisos();
  const previo = avisos.enviados?.[clave];
  if (!previo || typeof previo !== 'object') return;
  previo.mensajeId = id;
  guardarAvisos(avisos);
}

async function muestrasRetorno(dispositivo, now) {
  if (!dispositivo?.imei || !dispositivo?.codigo) return [];
  const after = new Date(now.getTime() - 40 * 60 * 1000).toISOString();
  const local = await lecturasDesde({
    codigo: dispositivo.codigo,
    imei: dispositivo.imei,
    after,
  }).catch(() => ({ datos: [] }));
  const out = [];
  for (const row of local.datos || []) {
    if (row?.en_defrost === true) continue;
    const ret = temperaturaCajaValida(row.return_air ?? row.return);
    const t = new Date(row.created_at || row.fecha || 0).getTime();
    if (ret == null || !Number.isFinite(t)) continue;
    out.push({ t, ret });
  }
  return out;
}

function anotarDecision({ dispositivo, nombre, texto }) {
  return registrarSeguimientoAlerta({
    rowKey: deviceRowKey(dispositivo),
    imei: dispositivo?.imei,
    codigo: dispositivo?.codigo,
    nombre,
    texto,
  }).catch((e) => console.warn('[wa-grupo] asistente', e.message));
}

function estadoActualDe(dispositivo) {
  const d = dispositivo?.ultimo_dato || {};
  const conexion = String(dispositivo?.estado_conexion || dispositivo?.estado || 'online').toUpperCase();
  const partes = [`conexión ${conexion}`];
  const set = Number(d.set_point);
  const ret = temperaturaCajaValida(d.return_air);
  const sup = temperaturaCajaValida(d.temp_supply_1);
  if (Number.isFinite(set)) partes.push(`set ${set.toFixed(1)} °C`);
  if (ret != null) partes.push(`retorno ${ret.toFixed(1)} °C`);
  if (sup != null) partes.push(`suministro ${sup.toFixed(1)} °C`);
  return partes.join(' · ');
}

function cerrarEnviosDeGrupo(avisos, jid, rowKey, now) {
  if (!avisos.enviados) return false;
  const prefijo = `${jid}|${rowKey}|`;
  let cambio = false;
  for (const clave of Object.keys(avisos.enviados)) {
    if (!clave.startsWith(prefijo)) continue;
    const previo = avisos.enviados[clave];
    if (typeof previo === 'string') {
      avisos.enviados[clave] = { at: now.toISOString(), abierto: false };
      cambio = true;
      continue;
    }
    if (previo && previo.abierto !== false) {
      previo.abierto = false;
      previo.cerrado = now.toISOString();
      previo.avisoUrgentePendiente = false;
      if (!previo.at) previo.at = now.toISOString();
      cambio = true;
    }
  }
  return cambio;
}

function cerrarEnviosDe(avisos, rowKey, now) {
  if (!avisos.enviados) return false;
  let cambio = false;
  const aguja = `|${rowKey}|`;
  for (const clave of Object.keys(avisos.enviados)) {
    if (!clave.includes(aguja)) continue;
    const previo = avisos.enviados[clave];
    if (typeof previo === 'string') {
      avisos.enviados[clave] = { at: now.toISOString(), abierto: false };
      cambio = true;
      continue;
    }
    if (previo && previo.abierto !== false) {
      previo.abierto = false;
      previo.avisoUrgentePendiente = false;
      if (!previo.at) previo.at = now.toISOString();
      cambio = true;
    }
  }
  return cambio;
}

function umbralHoras(value, defecto) {
  const n = Number(value);
  if (!Number.isFinite(n)) return defecto;
  return Math.min(24, Math.max(1, Math.round(n)));
}

function leerTodo() {
  const raw = readJson(FILE, { grupos: [] });
  return Array.isArray(raw?.grupos) ? raw.grupos : [];
}

function guardarTodo(grupos) {
  writeJson(FILE, { grupos });
}

function listaClaves(lista) {
  return [
    ...new Set(
      (Array.isArray(lista) ? lista : []).map((x) => String(x || '').trim()).filter(Boolean)
    ),
  ];
}

function uidSubgrupo() {
  return `sg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function etiquetaCorta(value, fallback = '') {
  const t = String(value || fallback || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
  return t;
}

/**
 * Subgrupos lógicos dentro del mismo JID.
 * Cada rowKey en como máximo un subgrupo; rowKeys ⊆ padre.
 */
export function normalizarSubgrupos(raw, rowKeysPadre = [], previos = []) {
  const permitidas = new Set(listaClaves(rowKeysPadre));
  const prevById = new Map(
    (Array.isArray(previos) ? previos : [])
      .filter((s) => s && typeof s === 'object' && s.id)
      .map((s) => [String(s.id), s])
  );
  const usados = new Set();
  const out = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    if (!item || typeof item !== 'object') continue;
    const idPrev = String(item.id || '').trim();
    const prev = idPrev ? prevById.get(idPrev) : null;
    const id = idPrev || prev?.id || uidSubgrupo();
    const nombre = etiquetaCorta(item.nombre ?? prev?.nombre, 'Subgrupo');
    const etiqueta = etiquetaCorta(item.etiqueta ?? prev?.etiqueta, nombre) || nombre;
    const keys = listaClaves(item.rowKeys ?? prev?.rowKeys).filter((k) => {
      if (!permitidas.has(k) || usados.has(k)) return false;
      usados.add(k);
      return true;
    });
    const auRaw = item.avisoUrgente ?? prev?.avisoUrgente ?? {};
    // Solo persiste contactos propios; webhook/ventana heredan del padre en runtime.
    const auNorm = normalizarAvisoUrgente(
      {
        activo: auRaw?.activo === true,
        contactos: auRaw?.contactos ?? auRaw?.contactosLlamada ?? [],
        contactosLlamada: auRaw?.contactosLlamada ?? auRaw?.contactos ?? [],
        contactosDm: auRaw?.contactosDm ?? auRaw?.contactos ?? [],
      },
      prev?.avisoUrgente
    );
    const tieneContactos = (auNorm.contactos || []).length > 0;
    out.push({
      id,
      nombre: nombre || `Subgrupo ${out.length + 1}`,
      etiqueta: etiqueta || nombre || `Subgrupo ${out.length + 1}`,
      rowKeys: keys,
      avisoUrgente: tieneContactos
        ? {
            activo: auNorm.activo === true,
            contactos: auNorm.contactos,
            contactosLlamada: auNorm.contactos,
            contactosDm: auNorm.contactosDm?.length ? auNorm.contactosDm : auNorm.contactos,
            telefonosLlamada: auNorm.telefonosLlamada,
            telefonosDm: auNorm.telefonosDm,
            telefono: auNorm.telefono,
          }
        : { activo: false, contactos: [], contactosLlamada: [], contactosDm: [] },
    });
  }
  return out;
}

export function subgrupoDeEquipo(cfg, rowKey) {
  const clave = String(rowKey || '').trim();
  if (!clave || !Array.isArray(cfg?.subgrupos)) return null;
  return cfg.subgrupos.find((s) => (s.rowKeys || []).includes(clave)) || null;
}

export function textoEtiquetaSubgrupo(sub) {
  const et = etiquetaCorta(sub?.etiqueta || sub?.nombre);
  return et ? `*[${et}]*` : '';
}

/**
 * Aviso urgente efectivo: contactos del subgrupo (si tiene) + webhook/márgenes del padre.
 */
export function avisoUrgenteParaEquipo(cfg, rowKey) {
  const padre = normalizarAvisoUrgente(cfg?.avisoUrgente);
  const sub = subgrupoDeEquipo(cfg, rowKey);
  const subAu = sub?.avisoUrgente;
  const contactosSub = Array.isArray(subAu?.contactos) ? subAu.contactos : [];
  if (!sub || !contactosSub.length) return padre;
  return normalizarAvisoUrgente(
    {
      ...padre,
      activo: padre.activo === true || subAu?.activo === true,
      contactos: contactosSub,
      contactosLlamada: contactosSub,
      contactosDm: Array.isArray(subAu?.contactosDm) && subAu.contactosDm.length
        ? subAu.contactosDm
        : contactosSub,
    },
    padre
  );
}

function listaJids(lista) {
  return [
    ...new Set(
      (Array.isArray(lista) ? lista : [])
        .map((x) => String(x || '').trim())
        .filter((x) => x.includes('@'))
    ),
  ];
}

/** Sin la lista, cada equipo del grupo sigue con alerta. Una lista vacía no avisa a ninguno. */
function alertasAutomaticasDe(input, previo, rowKeys) {
  const permitidas = new Set(rowKeys);
  const origen = Array.isArray(input?.alertasAutomaticas)
    ? input.alertasAutomaticas
    : Array.isArray(previo?.alertasAutomaticas)
      ? previo.alertasAutomaticas
      : rowKeys;
  return listaClaves(origen).filter((k) => permitidas.has(k));
}

function alertasVisibles(cfg) {
  const rowKeys = Array.isArray(cfg?.rowKeys) ? cfg.rowKeys : [];
  if (!Array.isArray(cfg?.alertasAutomaticas)) return [...rowKeys];
  const permitidas = new Set(rowKeys);
  return listaClaves(cfg.alertasAutomaticas).filter((k) => permitidas.has(k));
}

function clavesAlertaAutomatica(cfg) {
  return alertasVisibles(cfg);
}

export function configDeGrupo(jid) {
  return leerTodo().find((g) => g.jid === jid) || null;
}

export function guardarGrupoAlerta(input) {
  const jid = String(input?.jid || '').trim();
  if (!jid.endsWith('@g.us')) {
    const error = new Error('Elija un grupo de WhatsApp. Un chat privado no se configura aquí.');
    error.status = 400;
    throw error;
  }
  const previo = configDeGrupo(jid) || {};
  const rowKeys = listaClaves(input?.rowKeys);
  const next = {
    jid,
    nombre: String(input?.nombre || previo.nombre || '').trim() || previo.nombre || jid,
    activo: input?.activo === true,
    umbralFueraRango: umbralHoras(input?.umbralFueraRango, previo.umbralFueraRango ?? UMBRAL_FUERA_RANGO),
    umbralApagado: umbralHoras(input?.umbralApagado, previo.umbralApagado ?? UMBRAL_APAGADO),
    umbralFueraLinea: umbralHoras(input?.umbralFueraLinea, previo.umbralFueraLinea ?? UMBRAL_FUERA_LINEA),
    segundaActiva: input?.segundaActiva === true,
    umbralFueraRango2: umbralHoras(
      input?.umbralFueraRango2,
      previo.umbralFueraRango2 ?? input?.umbralFueraRango ?? previo.umbralFueraRango ?? UMBRAL_FUERA_RANGO
    ),
    umbralApagado2: umbralHoras(
      input?.umbralApagado2,
      previo.umbralApagado2 ?? input?.umbralApagado ?? previo.umbralApagado ?? UMBRAL_APAGADO
    ),
    umbralFueraLinea2: umbralHoras(
      input?.umbralFueraLinea2,
      previo.umbralFueraLinea2 ?? input?.umbralFueraLinea ?? previo.umbralFueraLinea ?? UMBRAL_FUERA_LINEA
    ),
    rowKeysSegunda: listaClaves(input?.rowKeysSegunda ?? previo.rowKeysSegunda).filter((k) => rowKeys.includes(k)),
    menciones: [
      ...new Set(
        (Array.isArray(input?.menciones) ? input.menciones : [])
          .map((x) => String(x || '').trim())
          .filter((x) => x.includes('@'))
      ),
    ],
    rowKeys,
    horaDesde: horaDesdeDe({ horaDesde: input?.horaDesde ?? previo.horaDesde }),
    horaHasta: horaHastaDe({ horaHasta: input?.horaHasta ?? previo.horaHasta }),
    participantes: Array.isArray(input?.participantes) ? input.participantes : previo.participantes || [],
    nombres: normalizarNombres(input?.nombres ?? previo.nombres),
    alertasAutomaticas: alertasAutomaticasDe(input, previo, rowKeys),
    autorizadosAlertas: listaJids(input?.autorizadosAlertas ?? previo.autorizadosAlertas),
    avisoUrgente: normalizarAvisoUrgente(input?.avisoUrgente, previo.avisoUrgente),
    subgrupos: normalizarSubgrupos(input?.subgrupos ?? previo.subgrupos, rowKeys, previo.subgrupos),
    updatedAt: new Date().toISOString(),
  };
  if (next.horaDesde >= next.horaHasta) {
    const error = new Error('La hora de inicio tiene que ser anterior a la hora de fin.');
    error.status = 400;
    throw error;
  }
  if (next.activo && next.rowKeys.length === 0) {
    const error = new Error('Marque al menos un equipo antes de activar este grupo.');
    error.status = 400;
    throw error;
  }
  const grupos = leerTodo().filter((g) => g.jid !== jid);
  grupos.push(next);
  guardarTodo(grupos);
  return next;
}

export function mezclarGrupos(vivos) {
  const guardados = new Map(leerTodo().map((g) => [g.jid, g]));
  const vistos = new Set();
  const lista = (vivos || []).map((vivo) => {
    vistos.add(vivo.jid);
    const cfg = guardados.get(vivo.jid);
    return {
      jid: vivo.jid,
      nombre: vivo.nombre,
      participantes: vivo.participantes || [],
      activo: cfg?.activo === true,
      umbralFueraRango: cfg?.umbralFueraRango ?? UMBRAL_FUERA_RANGO,
      umbralApagado: cfg?.umbralApagado ?? UMBRAL_APAGADO,
      umbralFueraLinea: cfg?.umbralFueraLinea ?? UMBRAL_FUERA_LINEA,
      ...camposSegunda(cfg),
      menciones: cfg?.menciones || [],
      rowKeys: cfg?.rowKeys || [],
      alertasAutomaticas: alertasVisibles(cfg),
      autorizadosAlertas: listaJids(cfg?.autorizadosAlertas),
      nombres: normalizarNombres(cfg?.nombres),
      horaDesde: horaDesdeDe(cfg),
      horaHasta: horaHastaDe(cfg),
      avisoUrgente: normalizarAvisoUrgente(cfg?.avisoUrgente),
      subgrupos: normalizarSubgrupos(cfg?.subgrupos, cfg?.rowKeys || [], cfg?.subgrupos),
    };
  });
  for (const g of guardados.values()) {
    if (!vistos.has(g.jid) && g.activo === true) lista.push(grupoDesdeGuardado(g));
  }
  return lista;
}

function grupoDesdeGuardado(g) {
  return {
    jid: g.jid,
    nombre: g.nombre || g.jid,
    participantes: g.participantes || [],
    activo: g.activo === true,
    umbralFueraRango: g.umbralFueraRango ?? UMBRAL_FUERA_RANGO,
    umbralApagado: g.umbralApagado ?? UMBRAL_APAGADO,
    umbralFueraLinea: g.umbralFueraLinea ?? UMBRAL_FUERA_LINEA,
    ...camposSegunda(g),
    menciones: g.menciones || [],
    rowKeys: g.rowKeys || [],
    alertasAutomaticas: alertasVisibles(g),
    autorizadosAlertas: listaJids(g.autorizadosAlertas),
    nombres: normalizarNombres(g.nombres),
    horaDesde: horaDesdeDe(g),
    horaHasta: horaHastaDe(g),
    avisoUrgente: normalizarAvisoUrgente(g.avisoUrgente),
    subgrupos: normalizarSubgrupos(g.subgrupos, g.rowKeys || [], g.subgrupos),
    guardado: true,
  };
}

export function listarGruposGuardados() {
  return leerTodo().map(grupoDesdeGuardado);
}

export function anotarHistorialGrupo(jid, texto, tipo) {
  if (!jid || !texto) return;
  const prev = readJson(HISTORIAL, []);
  const lista = Array.isArray(prev) ? prev : [];
  lista.unshift({
    jid,
    texto: String(texto).slice(0, 1800),
    tipo: tipo || 'respuesta',
    at: new Date().toISOString(),
  });
  writeJson(HISTORIAL, lista.slice(0, 400));
}

export function historialDeGrupo(jid) {
  const prev = readJson(HISTORIAL, []);
  return (Array.isArray(prev) ? prev : []).filter((x) => x.jid === jid).slice(0, 40);
}

function leerAvisos() {
  const raw = readJson(AVISOS, {
    episodios: {},
    enviados: {},
    suspendidos: {},
    escuchas: [],
    graves: {},
    abiertos: {},
    prealerta: {},
  });
  if (!raw.episodios) raw.episodios = {};
  if (!raw.enviados) raw.enviados = {};
  if (!raw.suspendidos) raw.suspendidos = {};
  if (!Array.isArray(raw.escuchas)) raw.escuchas = [];
  if (!raw.graves) raw.graves = {};
  if (!raw.abiertos) raw.abiertos = {};
  if (!raw.prealerta) raw.prealerta = {};
  return raw;
}

function guardarAvisos(avisos) {
  const fresco = readJson(AVISOS, {});
  if (fresco.suspendidos) avisos.suspendidos = fresco.suspendidos;
  if (fresco.graves) avisos.graves = { ...avisos.graves, ...fresco.graves };
  if (fresco.enviados && avisos.enviados) {
    for (const [clave, previo] of Object.entries(fresco.enviados)) {
      const actual = avisos.enviados[clave];
      if (!actual || typeof actual !== 'object' || !previo || typeof previo !== 'object') continue;
      if (previo.mensajeId && !actual.mensajeId) actual.mensajeId = previo.mensajeId;
      const silencioNuevo = previo.silencioHasta && previo.silencioHasta !== actual.silencioCumplido
        ? new Date(previo.silencioHasta).getTime()
        : 0;
      const silencioActual = new Date(actual.silencioHasta || 0).getTime();
      if (silencioNuevo > silencioActual) {
        actual.silencioHasta = previo.silencioHasta;
        actual.huboRespuesta = true;
      }
    }
  }
  writeJson(AVISOS, avisos);
}

function nombreParaClasificar(dispositivo, indice) {
  const rowKey = deviceRowKey(dispositivo);
  const deIndice = indice ? nombreDe(dispositivo, indice) : '';
  const guardado = getDeviceNameByRowKey(rowKey) || '';
  const imeiName = dispositivo?.imei
    ? getDeviceNameByImei(String(dispositivo.imei)) || ''
    : '';
  return [deIndice, guardado, imeiName, dispositivo?.nombre_contenedor, dispositivo?.nombre]
    .filter(Boolean)
    .join(' ');
}

/**
 * Clasificación rápida (sync). Si hay retorno fuera de banda, prevalece fuera_rango
 * sobre apagado: un power_state 0 reciente/falso no debe ocultar el episodio de temperatura.
 * La duración exacta (y el desempate por horas consecutivas) se resuelve en
 * `resolverCondicionGrupo` con la gráfica de 12 h.
 */
function condicionDe(dispositivo, now, indice = null) {
  const cobertura = marcaCobertura(dispositivo, now);
  if (cobertura.inestable) {
    // Equipos 4G sin trama = apagados, no “sin cobertura”.
    if (esNombre4G(nombreParaClasificar(dispositivo, indice))) {
      return {
        kind: 'apagado',
        horas: cobertura.horas,
        since: cobertura.since || dispositivo?.ultima_actualizacion || null,
        motivo: '4g_sin_datos',
      };
    }
    return {
      kind: 'fuera_linea',
      horas: cobertura.horas,
      since: cobertura.since || dispositivo?.ultima_actualizacion || null,
    };
  }
  const rowKey = deviceRowKey(dispositivo);
  // Solo banda real de return_air vs set (igual que correo «volvió a rango»).
  // No usar effectiveEnRangoAlerta: defrost devolvía true y cerraba el aviso
  // con retorno aún lejos del set (p. ej. set -20 / retorno +10.7).
  const enRango = enRangoTemperaturaAlertaFromDispositivo(
    dispositivo,
    resolveRangoOptsForDevice(rowKey)
  );
  const apagado = isEquipoApagado(dispositivo) === true;
  if (enRango === false) {
    return { kind: 'fuera_rango', horas: null, since: null, tambienApagado: apagado };
  }
  if (apagado) {
    return { kind: 'apagado', horas: null, since: null };
  }
  return null;
}

/** Inicio del tramo apagado abierto según muestras (no `now` al reiniciar el episodio). */
async function anclarApagado(dispositivo, now, guardado) {
  const { datos } = await muestrasDeGrafica(dispositivo, now);
  if (!datos?.length) {
    const since = guardado || null;
    return {
      since,
      horas: since ? horasDesdeReferencia(since, now) : 0,
    };
  }
  const abierto = [...computeApagadoIntervals(datos, now, dispositivo.codigo)]
    .reverse()
    .find((it) => !it.until);
  if (!abierto?.since) {
    return { since: null, horas: 0 };
  }
  let since = abierto.since;
  if (guardado) {
    const g = new Date(guardado).getTime();
    const a = new Date(abierto.since).getTime();
    // Conservar ancla guardada solo si es del mismo tramo (no anterior a un encendido intermedio).
    if (Number.isFinite(g) && Number.isFinite(a) && Math.abs(g - a) < 15 * 60 * 1000) {
      since = g <= a ? guardado : abierto.since;
    }
  }
  return { since, horas: horasDesdeReferencia(since, now) };
}

/**
 * Condición con horas ancladas a la gráfica.
 * Si el equipo está apagado y fuera de rango a la vez, gana el episodio
 * consecutivo más largo; empate → fuera_rango (apagado puede ser lectura falsa).
 */
async function resolverCondicionGrupo(dispositivo, now, indice, avisos = null, episodes = null) {
  const condicion = condicionDe(dispositivo, now, indice);
  if (!condicion) return null;
  if (condicion.kind === 'fuera_linea' || condicion.motivo === '4g_sin_datos') {
    return condicion;
  }
  const rowKey = deviceRowKey(dispositivo);
  const motor = episodes?.[rowKey];
  const previo = avisos?.episodios?.[rowKey];
  const apagadoAhora = isEquipoApagado(dispositivo) === true;
  const enRango = enRangoTemperaturaAlertaFromDispositivo(
    dispositivo,
    resolveRangoOptsForDevice(rowKey)
  );
  const fueraAhora = enRango === false;

  if (fueraAhora && apagadoAhora) {
    const guardadoFuera =
      (motor?.kind === 'fuera_rango' && motor.since) ||
      (previo?.kind === 'fuera_rango' && previo.since) ||
      null;
    const guardadoApag =
      (motor?.kind === 'apagado' && motor.since) ||
      (previo?.kind === 'apagado' && previo.since) ||
      null;
    const anclaFuera = await anclarFueraDeRango(dispositivo, now, guardadoFuera);
    const anclaApag = await anclarApagado(dispositivo, now, guardadoApag);
    const hFuera =
      anclaFuera.enRango || !anclaFuera.since
        ? 0
        : horasDesdeReferencia(anclaFuera.since, now);
    const hApag = Number(anclaApag.horas) || 0;
    if (hFuera >= hApag && anclaFuera.since && !anclaFuera.enRango) {
      return {
        kind: 'fuera_rango',
        horas: hFuera,
        since: anclaFuera.since,
        tambienApagado: true,
        motivo: hApag > 0 ? 'fuera_prevalece_sobre_apagado' : null,
      };
    }
    if (anclaApag.since) {
      return {
        kind: 'apagado',
        horas: hApag,
        since: anclaApag.since,
        tambienFuera: hFuera > 0,
      };
    }
  }

  if (condicion.kind === 'fuera_rango') {
    const guardado =
      (motor?.kind === 'fuera_rango' && motor.since) ||
      (previo?.kind === 'fuera_rango' && previo.since) ||
      null;
    const ancla = await anclarFueraDeRango(dispositivo, now, guardado);
    if (ancla.enRango || !ancla.since) {
      return { kind: 'fuera_rango', horas: 0, since: null, graficaEnRango: true };
    }
    return {
      kind: 'fuera_rango',
      horas: horasDesdeReferencia(ancla.since, now),
      since: ancla.since,
    };
  }

  if (condicion.kind === 'apagado') {
    const guardado =
      (motor?.kind === 'apagado' && motor.since) ||
      (previo?.kind === 'apagado' && previo.since) ||
      null;
    const ancla = await anclarApagado(dispositivo, now, guardado);
    if (!ancla.since) {
      return { kind: 'apagado', horas: 0, since: null };
    }
    return { kind: 'apagado', horas: ancla.horas, since: ancla.since };
  }

  return condicion;
}

/**
 * Quién puede recibir «Ya volvió…».
 * Fuera de rango solo si return_air está otra vez en banda (true).
 * null (sin dato / apagado ambiguo) o false no cierran el incidente.
 */
function abiertosListosParaVuelta(abiertos, dispositivo) {
  const rowKey = deviceRowKey(dispositivo);
  const enTemp = enRangoTemperaturaAlertaFromDispositivo(
    dispositivo,
    resolveRangoOptsForDevice(rowKey)
  );
  return (abiertos || []).filter((envio) => {
    if (envio.kind === 'fuera_rango') return enTemp === true;
    return true;
  });
}

function cerrarEnviosDeGrupoSelectivo(avisos, jid, rowKey, now, kindsPermitidos) {
  if (!avisos.enviados) return false;
  const permitidos = new Set((kindsPermitidos || []).map(String));
  const prefijo = `${jid}|${rowKey}|`;
  let cambio = false;
  for (const clave of Object.keys(avisos.enviados)) {
    if (!clave.startsWith(prefijo)) continue;
    const kind = clave.slice(prefijo.length);
    if (permitidos.size && !permitidos.has(kind)) continue;
    const previo = avisos.enviados[clave];
    if (typeof previo === 'string') {
      avisos.enviados[clave] = { at: now.toISOString(), abierto: false };
      cambio = true;
      continue;
    }
    if (previo && previo.abierto !== false) {
      previo.abierto = false;
      previo.cerrado = now.toISOString();
      if (!previo.at) previo.at = now.toISOString();
      cambio = true;
    }
  }
  return cambio;
}

/** La misma serie de 12 h que se grafica. Si no hay API, las lecturas guardadas. */
async function muestrasDeGrafica(dispositivo, now) {
  const opts = resolveRangoOptsForDevice(deviceRowKey(dispositivo));
  const conCodigo = (rows) =>
    (rows || []).map((row) =>
      row != null && row.codigo == null ? { ...row, codigo: dispositivo.codigo } : row
    );
  try {
    const hist = await fetchHistorialUltimasHoras(dispositivo.codigo, dispositivo.imei, 12, now);
    const datos = conCodigo(hist?.datos);
    if (datos.length >= 2) return { datos, opts };
  } catch {
    /* sin API: se usan las lecturas ya guardadas */
  }
  try {
    const after = new Date(now.getTime() - 14 * 60 * 60 * 1000).toISOString();
    const local = await lecturasDesde({
      codigo: dispositivo.codigo,
      imei: dispositivo.imei,
      after,
    });
    const datos = conCodigo(local.datos);
    if (datos.length) return { datos, opts };
  } catch {
    /* sin lecturas locales */
  }
  return { datos: null, opts };
}

/**
 * No se avisa con las horas guardadas si la gráfica muestra que el retorno
 * volvió a rango. El tramo que cuenta es el que sigue abierto.
 */
async function anclarFueraDeRango(dispositivo, now, guardado) {
  const { datos, opts } = await muestrasDeGrafica(dispositivo, now);
  if (!datos) return { since: guardado || null, enRango: false, corregido: false };
  return sinceFueraCorregido({ guardado, datos, now, rangoOpts: opts });
}

function marcaMasNueva(rows) {
  let mejor = NaN;
  for (const row of rows || []) {
    const t = parseTelemetryTimestamp(row?.created_at || row?.fecha || row?.lectura_at);
    if (Number.isFinite(t) && (Number.isNaN(mejor) || t > mejor)) mejor = t;
  }
  return Number.isFinite(mejor) ? new Date(mejor).toISOString() : null;
}

/** Última trama dentro de las 12 h, aunque la flota siga mostrando una hora anterior. */
async function ultimaLecturaDeCobertura(dispositivo, now, { confirmar = false } = {}) {
  if (!dispositivo?.imei || !dispositivo?.codigo) return null;
  const after = new Date(now.getTime() - 12 * 60 * 60 * 1000).toISOString();
  let local = null;
  try {
    const guardadas = await lecturasDesde({
      codigo: dispositivo.codigo,
      imei: dispositivo.imei,
      after,
    });
    local = marcaMasNueva(guardadas.datos);
  } catch {
    local = null;
  }
  if (!confirmar) return local;
  try {
    const hist = await fetchHistorialUltimasHoras(dispositivo.codigo, dispositivo.imei, 12, now);
    const api = marcaMasNueva(hist?.datos);
    const marcas = [local, api].map((v) => new Date(v || 0).getTime()).filter((t) => Number.isFinite(t) && t > 0);
    if (!marcas.length) return null;
    return new Date(Math.max(...marcas)).toISOString();
  } catch {
    return local;
  }
}

async function anclarCobertura(dispositivo, now, guardado, flotaSince, opts = {}) {
  const ultima = await ultimaLecturaDeCobertura(dispositivo, now, opts);
  return referenciaCobertura({ flota: flotaSince, guardado, ultimaLectura: ultima, now });
}

function tituloEvento(kind) {
  if (kind === 'apagado') return 'Apagado';
  if (kind === 'fuera_linea') return 'Cobertura inestable';
  return 'Fuera de rango';
}

function avisarCoberturaAlDesarrollo({ avisos, imei, nombre, grupo, since, now }) {
  const tel = String(leerAjustesWa().telefonoDesarrollo || '').trim();
  const jid = jidDeTelefono(tel);
  if (!jid || !imei) return false;
  const slot = slotHorario(now);
  if (!avisos.enviados) avisos.enviados = {};
  const clave = `interno|${imei}|${slot}`;
  if (avisos.enviados[clave] === slot) return false;
  avisos.enviados[clave] = slot;
  const texto = [
    'Aviso interno de desarrollo.',
    `Cobertura inestable: *${nombre || imei}* (${imei}).`,
    grupo ? `Grupo: ${grupo}.` : 'Alguien consultó el equipo en un grupo.',
    textoCoberturaInestable(since, now),
  ].join('\n');
  encolarTexto(jid, texto, { esAlerta: true, telefono: tel, tipo: 'aviso_interno' });
  return true;
}

function camposSegunda(g) {
  const rowKeys = Array.isArray(g?.rowKeys) ? g.rowKeys : [];
  const permitidas = new Set(rowKeys);
  return {
    segundaActiva: g?.segundaActiva === true,
    umbralFueraRango2: umbralHoras(g?.umbralFueraRango2, g?.umbralFueraRango ?? UMBRAL_FUERA_RANGO),
    umbralApagado2: umbralHoras(g?.umbralApagado2, g?.umbralApagado ?? UMBRAL_APAGADO),
    umbralFueraLinea2: umbralHoras(g?.umbralFueraLinea2, g?.umbralFueraLinea ?? UMBRAL_FUERA_LINEA),
    rowKeysSegunda: listaClaves(g?.rowKeysSegunda).filter((k) => permitidas.has(k)),
  };
}

export function usaConfiguracionSegunda(cfg, rowKey) {
  if (cfg?.segundaActiva !== true || !rowKey) return false;
  return listaClaves(cfg.rowKeysSegunda).includes(rowKey);
}

/** La configuración 1 vale para todo el grupo. La 2 solo si está activa y el equipo está en su lista. */
export function umbralDeEquipo(cfg, kind, rowKey) {
  const segunda = usaConfiguracionSegunda(cfg, rowKey);
  const apagado = segunda ? cfg.umbralApagado2 : cfg.umbralApagado;
  const linea = segunda ? cfg.umbralFueraLinea2 : cfg.umbralFueraLinea;
  const rango = segunda ? cfg.umbralFueraRango2 : cfg.umbralFueraRango;
  if (kind === 'apagado') return apagado;
  if (kind === 'fuera_linea') return Math.max(Number(linea) || 0, 2);
  return rango;
}

function nombreLimpio(value) {
  const s = String(value || '').trim();
  if (!s || s === '—' || s.toUpperCase() === 'SIN ASIGNAR') return '';
  return s;
}

/** Teléfono pegado al nombre del equipo: empieza en 9 y tiene 9 dígitos. No se muestra. */
export function nombreVisible(value) {
  const limpio = String(value || '')
    .replace(/(?:^|\s)9\d{8}(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return limpio || String(value || '').trim();
}

function zgruDe(texto) {
  const m = String(texto || '').match(/ZGRU\d+/i);
  return m ? m[0].toUpperCase() : null;
}

export function saludoLima(now = new Date()) {
  const hora = horaLima(now);
  if (hora >= 5 && hora < 12) return 'Buenos días';
  if (hora >= 12 && hora < 19) return 'Buenas tardes';
  return 'Buenas noches';
}

function normalizarNombres(raw) {
  if (!raw || typeof raw !== 'object') return {};
  const out = {};
  for (const [jid, nombre] of Object.entries(raw)) {
    const id = String(jid || '').trim();
    const trato = String(nombre || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (id.includes('@') && trato) out[id] = trato;
  }
  return out;
}

function digitosDe(valor) {
  return String(valor || '').split('@')[0].replace(/\D/g, '');
}

function nombreConfigurado(cfg, autor, telefono) {
  const nombres = normalizarNombres(cfg?.nombres);
  if (autor && nombres[autor]) return nombres[autor];
  const buscados = [digitosDe(autor), digitosDe(telefono)].filter((n) => n.length >= 8);
  for (const [jid, nombre] of Object.entries(nombres)) {
    const propio = digitosDe(jid);
    if (buscados.some((n) => propio && (propio === n || propio.endsWith(n) || n.endsWith(propio)))) return nombre;
  }
  for (const p of cfg?.participantes || []) {
    const trato = nombres[p?.jid];
    if (!trato) continue;
    const nums = [digitosDe(p.jid), digitosDe(p.numero)];
    if (buscados.some((n) => nums.some((u) => u && (u === n || u.endsWith(n) || n.endsWith(u))))) return trato;
  }
  return '';
}

function saludoPara(cfg, autor, telefono, now = new Date()) {
  const trato = nombreConfigurado(cfg, autor, telefono);
  const saludo = saludoLima(now);
  return trato ? `${saludo} ${trato}` : saludo;
}

function saludoDeMenciones(cfg, now) {
  const tratos = (cfg?.menciones || []).map((jid) => nombreConfigurado(cfg, jid)).filter(Boolean);
  const saludo = saludoLima(now);
  return tratos.length ? `${saludo} ${tratos.join(', ')}` : saludo;
}

function conOperacionesCliente(relato) {
  const base = String(relato || '').trim();
  const pedido = 'Validar las operaciones del cliente.';
  if (
    base.includes(pedido) ||
    /estatus de la atención/i.test(base) ||
    /\burgente\b/i.test(base) ||
    /contactar a la tienda/i.test(base) ||
    /operaciones del cliente/i.test(base)
  ) {
    return base;
  }
  return base ? `${base}\n${pedido}` : pedido;
}

function indiceNombres() {
  const porClave = new Map();
  const grupos = [];
  const crudoCorreo = readJson('grupos.json', []);
  const listaCorreo = Array.isArray(crudoCorreo) ? crudoCorreo : Array.isArray(crudoCorreo?.grupos) ? crudoCorreo.grupos : [];
  for (const g of listaCorreo) {
    const equipos = [];
    for (const d of g.devices || g.equipos || []) {
      if (d?.enabled === false) continue;
      const imei = String(d.imei || '').trim();
      if (!imei) continue;
      const rowKey = String(d.rowKey || (d.codigo ? `${d.codigo}-${imei}` : imei));
      const plataforma = nombreLimpio(d.nombrePlataforma);
      const desc = nombreLimpio(d.descripcionEquipo);
      const guardado = nombreLimpio(getDeviceNameByRowKey(rowKey));
      const zgru = zgruDe(desc) || zgruDe(plataforma) || zgruDe(guardado);
      const nombre = plataforma || guardado || (zgru ? '' : desc);
      const prev = porClave.get(rowKey) || { alias: new Set(), zgru: null, nombre: '', imei, codigo: d.codigo || '' };
      if (nombre && !prev.nombre) prev.nombre = nombre;
      if (plataforma) prev.alias.add(plataforma);
      if (desc) prev.alias.add(desc);
      if (guardado) prev.alias.add(guardado);
      if (zgru) prev.zgru = zgru;
      porClave.set(rowKey, prev);
      equipos.push({
        rowKey,
        imei,
        codigo: d.codigo || '',
        nombre: nombre || zgru || imei,
        zgru,
      });
    }
    grupos.push({
      id: String(g.id || g.nombre || equipos.length),
      nombre: g.nombre || 'Sin nombre',
      origen: 'correo',
      equipos,
    });
  }
  const view = getDeviceNamesView();
  for (const [rowKey, name] of Object.entries(view.namesByRowKey || {})) {
    const limpio = nombreLimpio(name);
    if (!limpio) continue;
    const prev = porClave.get(rowKey) || { alias: new Set(), zgru: null, nombre: '', imei: '', codigo: '' };
    if (!prev.nombre) prev.nombre = limpio;
    prev.alias.add(limpio);
    const zgru = zgruDe(limpio);
    if (zgru && !prev.zgru) prev.zgru = zgru;
    const imei = prev.imei || (String(rowKey).match(/(\d{14,16})$/) || [])[1] || '';
    if (imei) prev.imei = imei;
    porClave.set(rowKey, prev);
  }
  const conteoImei = new Map();
  for (const prev of porClave.values()) {
    if (!prev.imei) continue;
    conteoImei.set(prev.imei, (conteoImei.get(prev.imei) || 0) + 1);
  }
  for (const [imei, name] of Object.entries(view.byImei || {})) {
    const limpio = nombreLimpio(name);
    if (!imei || !limpio) continue;
    if ((conteoImei.get(imei) || 0) > 1) continue;
    let colocado = false;
    for (const prev of porClave.values()) {
      if (prev.imei !== imei) continue;
      prev.alias.add(limpio);
      if (!prev.nombre) prev.nombre = limpio;
      const zgru = zgruDe(limpio);
      if (zgru && !prev.zgru) prev.zgru = zgru;
      colocado = true;
    }
    if (!colocado) {
      porClave.set(imei, { alias: new Set([limpio]), zgru: zgruDe(limpio), nombre: limpio, imei, codigo: '' });
    }
  }
  for (const g of listGruposEquipos()) {
    const equipos = [];
    for (const imei of g.imeis || []) {
      const id = String(imei || '').trim();
      if (!id) continue;
      let elegido = null;
      for (const [rowKey, f] of porClave) {
        if (f.imei === id || rowKey === id) {
          elegido = {
            rowKey,
            imei: id,
            codigo: f.codigo || '',
            nombre: f.nombre || zgruDe(f.nombre) || id,
            zgru: f.zgru || zgruDe(f.nombre),
          };
          break;
        }
      }
      if (!elegido) {
        const nombre = nombreLimpio(getDeviceNameByImei(id));
        elegido = { rowKey: id, imei: id, codigo: '', nombre: nombre || id, zgru: zgruDe(nombre) };
      }
      equipos.push(elegido);
    }
    grupos.push({
      id: String(g.id),
      nombre: g.nombre || 'Sin nombre',
      origen: 'administracion',
      equipos,
    });
  }
  return { porClave, grupos };
}

export function catalogoParaUi() {
  const { porClave, grupos } = indiceNombres();
  const nombres = [];
  for (const [rowKey, f] of porClave) {
    nombres.push({
      rowKey,
      imei: f.imei || '',
      codigo: f.codigo || '',
      nombre: f.nombre || '',
      zgru: f.zgru || null,
    });
  }
  return { grupos, nombres };
}

function nombreDe(dispositivo, indice) {
  const rowKey = deviceRowKey(dispositivo);
  const ficha = indice?.porClave?.get(rowKey);
  const guardado = nombreLimpio(ficha?.nombre) || nombreLimpio(getDeviceNameByRowKey(rowKey)) || nombreLimpio(getDeviceNameByImei(dispositivo?.imei));
  const zgru = ficha?.zgru || zgruDe(guardado);
  if (guardado && zgru && !guardado.toUpperCase().includes(zgru)) return `${guardado} · ${zgru}`;
  if (guardado) return guardado;
  if (zgru) return zgru;
  return dispositivo?.imei || rowKey;
}

function equipoParaGrafica(dispositivo, indice) {
  return {
    imei: dispositivo.imei,
    codigo: dispositivo.codigo,
    nombre: nombreDe(dispositivo, indice),
    rowKey: deviceRowKey(dispositivo),
    estado_conexion: dispositivo.estado_conexion,
    ultima_actualizacion: dispositivo.ultima_actualizacion,
    ultimo_dato: dispositivo.ultimo_dato,
    _flota: dispositivo,
  };
}

async function correoSinGrafica({ dispositivo, kind, horas, since }) {
  const smtp = getSmtpConfig();
  if (!smtp?.user || !smtp?.appPassword) return;
  const nombre = nombreDe(dispositivo);
  const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user: smtp.user, pass: String(smtp.appPassword).replace(/\s/g, '') },
  });
  const evento = tituloEvento(kind);
  const desde = since ? fechaCorta(since) : 'sin referencia';
  const horasTxt = Number.isFinite(Number(horas)) ? `${Math.round(Number(horas) * 10) / 10} h` : '—';
  await transporter.sendMail({
    from: `"${smtp.fromName || 'ZTRACK TELEMETRY'}" <${smtp.user}>`,
    to: CORREO_SIN_GRAFICA,
    subject: `Sin gráfica 12 h · ${nombre} · ${evento}`,
    text: [
      `El equipo ${nombre} tiene un evento y no hay gráfica de 12 horas para el grupo de WhatsApp.`,
      `Evento: ${evento}`,
      `IMEI: ${dispositivo.imei}`,
      `API: ${dispositivo.codigo || '—'}`,
      `Desde: ${desde}`,
      `Horas: ${horasTxt}`,
    ].join('\n'),
  });
}

function textoMenciones(menciones) {
  return (menciones || [])
    .map((jid) => `@${String(jid).split('@')[0]}`)
    .filter((x) => x.length > 1)
    .join(' ');
}

function armarAviso({ saludo, marcas, nombre, relato, etiqueta = '' }) {
  const marcaEtiqueta = String(etiqueta || '').trim();
  const saludoLinea = `${saludo}${marcas ? ` ${marcas}` : ''}${marcaEtiqueta ? ` ${marcaEtiqueta}` : ''}`;
  const cuerpo = String(relato || '').trim();
  if (!cuerpo) return `${saludoLinea}\n*${nombre}*`;
  return `${saludoLinea}\n*${nombre}*\n${cuerpo}`;
}

function etiquetaDeCfg(cfg, rowKey) {
  return textoEtiquetaSubgrupo(subgrupoDeEquipo(cfg, rowKey));
}

async function publicarAlertaDeCola({ cfg, dispositivo, indice, now, avisos, kind }) {
  const rowKey = deviceRowKey(dispositivo);
  const claveEp = rowKey;
  const umbral = umbralDeEquipo(cfg, kind, rowKey);
  const equipo = equipoParaGrafica(dispositivo, indice);
  const nombre = nombreVisible(equipo.nombre);
  if (kind === 'fuera_rango') {
    const guardado = avisos.episodios?.[claveEp]?.since || null;
    const ancla = await anclarFueraDeRango(dispositivo, now, guardado);
    const ms = ancla.since ? new Date(ancla.since).getTime() : NaN;
    const horasGrafica = Number.isFinite(ms) ? (now.getTime() - ms) / 3600000 : 0;
    if (ancla.enRango || !(horasGrafica >= umbral)) {
      if (ancla.since) avisos.episodios[claveEp] = { kind, since: ancla.since };
      else delete avisos.episodios[claveEp];
      return false;
    }
  }
  const es4gApagado = kind === 'apagado' && esNombre4G(nombre);
  if (kind === 'fuera_linea' || es4gApagado) {
    const guardado = avisos.episodios?.[claveEp]?.kind === kind ? avisos.episodios[claveEp].since : null;
    const ancla = await anclarCobertura(dispositivo, now, guardado, dispositivo.ultima_actualizacion || null, {
      confirmar: true,
    });
    if (!ancla.since || !(Number(ancla.horas) >= umbral)) {
      if (ancla.since) avisos.episodios[claveEp] = { kind, since: ancla.since };
      return false;
    }
    avisos.episodios[claveEp] = { kind, since: ancla.since };
    equipo.ultima_actualizacion = ancla.since;
    equipo.minutos_desde_ultimo_dato = ancla.horas * 60;
    equipo._flota = {
      ...dispositivo,
      ultima_actualizacion: ancla.since,
      minutos_desde_ultimo_dato: ancla.horas * 60,
    };
  }
  const verificado = await relatoParaGrupo(equipo, { alertaAutomatica: true }).catch(() => ({ texto: '' }));
  const horasReales = Number(verificado.horasEvento);
  const eventoOk = verificado.kindEvento === kind && Number.isFinite(horasReales) && horasReales >= umbral;
  if (!eventoOk) {
    if (verificado.desdeEvento && kind !== 'fuera_linea') {
      avisos.episodios[claveEp] = { kind, since: verificado.desdeEvento };
    }
    return false;
  }
  const since = verificado.desdeEvento || null;
  const horas = horasReales;
  const fase = faseDeHoras(horas);
  const relatoBase = verificado.texto
    || (kind === 'fuera_linea' ? textoCoberturaInestable(since, now) : '');
  const extra = textoFase(fase, { kind, n: Math.floor(Number(horas) || 0) });
  const relato = conOperacionesCliente(extra ? `${relatoBase}\n${extra}` : relatoBase);
  const menciones = (cfg.menciones || []).filter((jid) => String(jid).includes('@'));
  if (kind === 'fuera_linea') {
    avisarCoberturaAlDesarrollo({
      avisos,
      imei: dispositivo.imei,
      nombre,
      grupo: cfg.nombre,
      since,
      now,
    });
  }
  const grafica = await graficaHoras(equipo, 12, {
    titulo: '12 h',
    ancla: kind === 'fuera_linea' ? equipo.ultima_actualizacion : undefined,
    episodio: since ? { tipo: kind === 'apagado' ? 'apagado' : 'fuera', desde: since } : null,
  }).catch(() => null);
  if (!grafica?.media) {
    await correoSinGrafica({ dispositivo, kind, horas, since }).catch((e) => console.warn('[wa-grupo] correo', e.message));
    return false;
  }
  const caja = cajaDe(dispositivo);
  const claveEnvio = `${cfg.jid}|${rowKey}|${kind}`;
  const isoAviso = now.toISOString();
  avisos.enviados[claveEnvio] = {
    at: isoAviso,
    /** Marca del primer aviso al grupo; la 1ª llamada urgente espera umbral horas desde aquí. */
    primerAvisoAt: isoAviso,
    abierto: true,
    since,
    horas,
    menciones,
    nombre,
    ultimoAvisoAt: isoAviso,
    ultimaGraficaAt: isoAviso,
    esperas: 0,
    proximaRevision: null,
    silencioHasta: null,
    huboRespuesta: false,
    retornoAviso: caja.ret,
    suministroAviso: caja.sup,
    setAviso: caja.set,
    distanciaAviso: caja.distancia,
    distanciaEspera: null,
    borde: caja.borde,
    mensajeId: null,
    avisosUrgentesCount: 0,
  };
  avisos.abiertos[rowKey] = kind;
  await registrarSeguimientoAlerta({
    rowKey,
    imei: dispositivo.imei,
    codigo: dispositivo.codigo,
    nombre,
    texto: [
      `Alerta automática de grupo (${Math.round(Number(horas) * 10) / 10} h). ${tituloEvento(kind)}.`,
      extra,
      criterioDe(kind),
      caja.ret != null ? `Retorno ${caja.ret.toFixed(1)} °C` : null,
      caja.distancia != null ? `Distancia al borde ${caja.distancia} °C` : null,
    ]
      .filter(Boolean)
      .join(' ')
      .slice(0, 500),
  }).catch((e) => console.warn('[wa-grupo] incidente', e.message));
  if (fase === 'urgente') {
    await avisarSituacionGrave({
      rowKey,
      nombre,
      imei: dispositivo.imei,
      codigo: dispositivo.codigo,
      horas,
      since,
      kind,
    }, avisos).catch((e) => console.warn('[wa-grupo] grave', e.message));
  }
  const texto = armarAviso({
    saludo: saludoDeMenciones(cfg, now),
    marcas: textoMenciones(menciones),
    etiqueta: etiquetaDeCfg(cfg, rowKey),
    nombre,
    relato,
  });
  const marcaApertura = since || now.toISOString();
  const claveGrafica = claveDe({ jid: cfg.jid, rowKey, kind, marca: marcaApertura, pieza: 'grafica' });
  const claveTabla = claveDe({ jid: cfg.jid, rowKey, kind, marca: marcaApertura, pieza: 'tabla' });
  const hasta = new Date(now.getTime() + (fase === 'urgente' ? 10 : 3) * 60 * 1000).toISOString();
  avisos.escuchas = (avisos.escuchas || []).filter((e) => new Date(e.hasta).getTime() > now.getTime());
  avisos.escuchas.push({ jid: cfg.jid, rowKey, hasta });
  anotarHistorialGrupo(cfg.jid, texto, 'alerta');
  encolarAviso(cfg.jid, texto, {
    tipo: 'alerta_grupo',
    media: grafica.media,
    mentions: menciones.length ? menciones : undefined,
    clave: claveGrafica,
    alEnviar: (id) => guardarIdMensaje(claveEnvio, id),
  }, dispositivo, nombre);
  // Tabla de datos solo en fuera de rango (apagado no aporta lecturas útiles).
  if (kind === 'fuera_rango') {
    const tabla = await imagenDatosRelevantes(equipo).catch(() => null);
    if (tabla?.media) {
      anotarHistorialGrupo(cfg.jid, tabla.texto, 'alerta');
      encolarAviso(cfg.jid, tabla.texto, {
        tipo: 'alerta_grupo',
        media: tabla.media,
        clave: claveTabla,
      }, dispositivo, nombre);
    }
  }
  return true;
}

async function publicarSeguimiento({ cfg, dispositivo, indice, now, avisos, kind, modo, critico, motivo }) {
  const rowKey = deviceRowKey(dispositivo);
  const clave = `${cfg.jid}|${rowKey}|${kind}`;
  const previo = avisos.enviados?.[clave];
  if (!previo || typeof previo !== 'object' || previo.abierto === false) return false;
  if (previo.silencioHasta && new Date(previo.silencioHasta).getTime() > now.getTime()) return false;
  const equipo = equipoParaGrafica(dispositivo, indice);
  const nombre = nombreVisible(previo.nombre || equipo.nombre);
  const caja = cajaDe(dispositivo);
  const nSeguimiento = Number(previo.nSeguimientos) || 0;
  const horasAbiertas = previo.since ? (now.getTime() - new Date(previo.since).getTime()) / 3600000 : null;
  const relato = textoContinuacion({
    retorno: caja.ret,
    suministro: caja.sup,
    critico: modo === 'grafica' && critico === true,
    retornoAntes: previo.retornoAviso,
    distanciaAntes: previo.distanciaAviso,
    distanciaAhora: caja.distancia,
    kind,
    n: nSeguimiento,
    horas: horasAbiertas,
  });
  const menciones = (Array.isArray(previo.menciones) && previo.menciones.length ? previo.menciones : cfg.menciones || [])
    .map(String)
    .filter((jid) => jid.includes('@'));
  const texto = armarAviso({
    saludo: saludoDeMenciones(cfg, now),
    marcas: textoMenciones(menciones),
    etiqueta: etiquetaDeCfg(cfg, rowKey),
    nombre,
    relato,
  });
  let media = null;
  if (modo === 'grafica') {
    const grafica = await graficaHoras(equipo, 12, {
      titulo: '12 h',
      episodio: previo.since ? { tipo: kind === 'apagado' ? 'apagado' : 'fuera', desde: previo.since } : null,
    }).catch(() => null);
    if (!grafica?.media) return false;
    media = grafica.media;
  }
  if (previo.silencioHasta && new Date(previo.silencioHasta).getTime() <= now.getTime()) {
    previo.silencioCumplido = previo.silencioHasta;
    previo.silencioHasta = null;
  }
  // No mover la marca del primer aviso al grupo (reloj de la 1ª llamada urgente).
  if (!previo.primerAvisoAt) previo.primerAvisoAt = previo.at || now.toISOString();
  previo.at = now.toISOString();
  previo.ultimoAvisoAt = now.toISOString();
  previo.esperas = 0;
  previo.proximaRevision = null;
  previo.retornoAviso = caja.ret;
  previo.suministroAviso = caja.sup;
  previo.setAviso = caja.set;
  previo.distanciaAviso = caja.distancia;
  previo.distanciaEspera = null;
  previo.borde = caja.borde;
  previo.nombre = nombre;
  previo.nSeguimientos = nSeguimiento + 1;
  if (modo === 'grafica') {
    previo.ultimaGraficaAt = now.toISOString();
    previo.mensajeId = null;
  }
  const slot = marcaHora(horaLimaCorta(now));
  const cita = modo === 'texto'
    ? (previo.mensajeId || idGraficaDe({ jid: cfg.jid, rowKey, kind })?.id || null)
    : null;
  anotarHistorialGrupo(cfg.jid, texto, modo === 'grafica' ? 'alerta' : 'seguimiento');
  encolarAviso(cfg.jid, texto, {
    tipo: modo === 'grafica' ? 'alerta_grupo' : 'seguimiento_grupo',
    media: modo === 'grafica' ? media : null,
    mentions: menciones.length ? menciones : undefined,
    quotedMessageId: cita,
    clave: claveDe({
      jid: cfg.jid,
      rowKey,
      kind,
      marca: slot,
      pieza: modo === 'grafica' ? 'grafica' : 'texto',
    }),
    alEnviar: modo === 'grafica' ? (id) => guardarIdMensaje(clave, id) : null,
  }, dispositivo, nombre);
  if (modo === 'grafica' && kind === 'fuera_rango') {
    const tabla = await imagenDatosRelevantes(equipo).catch(() => null);
    if (tabla?.media) {
      anotarHistorialGrupo(cfg.jid, tabla.texto, 'alerta');
      encolarAviso(cfg.jid, tabla.texto, {
        tipo: 'alerta_grupo',
        media: tabla.media,
        clave: claveDe({ jid: cfg.jid, rowKey, kind, marca: slot, pieza: 'tabla' }),
      }, dispositivo, nombre);
    }
  }
  void anotarDecision({
    dispositivo,
    nombre,
    texto: notaDecision({
      now,
      accion: modo,
      motivo: motivo || (critico ? 'situacion critica' : 'hora cumplida'),
      retorno: caja.ret,
      suministro: caja.sup,
      set: caja.set,
      borde: caja.borde,
      distancia: caja.distancia,
      tendencia: critico ? { sentido: 'aleja' } : { sentido: 'igual' },
      esperas: 0,
      proxima: new Date(now.getTime() + 60 * 60 * 1000).toISOString(),
    }),
  });
  return true;
}

async function despacharColaGrupo({ avisos, activos, porClave, porImei, indice, now }) {
  const cola = asegurarCola(avisos);
  if (!cola.length) return false;
  if (!avisos.despacho) avisos.despacho = { at: null, horas: [] };
  const horas = (avisos.despacho.horas || []).filter((t) => now.getTime() - new Date(t).getTime() < 3600000);
  avisos.despacho.horas = horas;
  const ultimo = new Date(avisos.despacho.at || 0).getTime();
  const gapChart = Number.isFinite(ultimo) && ultimo > 0 && now.getTime() - ultimo < GAP_ENTRE_EQUIPOS_MS;
  const cupoChart = horas.length >= MAX_ALERTAS_POR_HORA;
  if (!avisos.despachoTexto) avisos.despachoTexto = { at: null, horas: [] };
  const horasTexto = (avisos.despachoTexto.horas || []).filter((t) => now.getTime() - new Date(t).getTime() < 3600000);
  avisos.despachoTexto.horas = horasTexto;
  const ultimoTexto = new Date(avisos.despachoTexto.at || 0).getTime();
  const gapTexto = Number.isFinite(ultimoTexto) && ultimoTexto > 0 && now.getTime() - ultimoTexto < GAP_TEXTO_MS;
  const cupoTexto = horasTexto.length >= MAX_TEXTOS_POR_HORA;
  const porJid = new Map(activos.map((g) => [g.jid, g]));
  const porPuesto = (lista) => lista.slice().sort((a, b) => (a.puesto || 0) - (b.puesto || 0));
  const charts = porPuesto(cola.filter((x) => x.ronda !== 'texto'));
  const texts = porPuesto(cola.filter((x) => x.ronda === 'texto'));
  let toco = false;
  async function enviarUno(item) {
    avisos.cola = avisos.cola.filter((x) => x !== item);
    toco = true;
    const cfg = porJid.get(item.jid);
    const dispositivo = cfg ? dispositivoGuardado(porClave, porImei, item.rowKey) : null;
    if (!cfg || !dispositivo || !enVentanaDeGrupo(cfg, now) || alertaSuspendida(item.rowKey)) return false;
    const condicion = condicionDe(dispositivo, now, indice);
    if (!condicion || condicion.kind !== item.kind) return false;
    if (item.ronda === 'texto' || item.ronda === 'grafica') {
      return publicarSeguimiento({
        cfg,
        dispositivo,
        indice,
        now,
        avisos,
        kind: item.kind,
        modo: item.ronda,
        critico: item.critico === true,
        motivo: item.motivo,
      }).catch((e) => {
        console.warn('[wa-grupo] seguimiento', e.message);
        return false;
      });
    }
    return publicarAlertaDeCola({
      cfg,
      dispositivo,
      indice,
      now,
      avisos,
      kind: item.kind,
    }).catch((e) => {
      console.warn('[wa-grupo] cola', e.message);
      return false;
    });
  }
  if (!gapChart && !cupoChart) {
    for (const item of charts) {
      const enviado = await enviarUno(item);
      if (!enviado) continue;
      avisos.despacho.at = now.toISOString();
      avisos.despacho.horas.push(now.toISOString());
      return true;
    }
  }
  if (!gapTexto && !cupoTexto) {
    for (const item of texts) {
      const enviado = await enviarUno(item);
      if (!enviado) continue;
      avisos.despachoTexto.at = now.toISOString();
      avisos.despachoTexto.horas.push(now.toISOString());
      return true;
    }
  }
  return toco;
}

function citaDelAviso(cfg, rowKey, envio) {
  if (envio?.mensajeId) return envio.mensajeId;
  return idGraficaDe({ jid: cfg.jid, rowKey, kind: envio?.kind })?.id || null;
}

async function publicarVuelta({ cfg, dispositivo, indice, now, avisos, abiertos }) {
  const equipo = equipoParaGrafica(dispositivo, indice);
  const nombre = nombreVisible(equipo.nombre);
  const ahora = estadoActualDe(dispositivo);
  const rowKey = deviceRowKey(dispositivo);
  const lista = Array.isArray(abiertos) ? abiertos.filter(Boolean) : [];
  if (!lista.length) return;
  // Un solo mensaje + una gráfica: si había fuera_rango y fuera_linea (o apagado)
  // abiertos, no spamear dos vueltas idénticas al grupo.
  const items = lista.map((envio) => ({
    kind: envio.kind,
    horas: horasEntre(envio.since, now),
    desde: envio.since ? fechaCorta(envio.since) : '',
    hasta: fechaCorta(now.toISOString()),
  }));
  const agradecio = lista.some((envio) => envio.huboRespuesta === true);
  const relato = textoRecuperacionGrupoCombinado(items, { ahora, agradecio });
  const menciones = [
    ...new Set(
      lista
        .flatMap((envio) => (Array.isArray(envio.menciones) ? envio.menciones : []))
        .concat(cfg.menciones || [])
        .map(String)
    ),
  ].filter((jid) => jid.includes('@'));
  const texto = armarAviso({
    saludo: saludoDeMenciones(cfg, now),
    marcas: textoMenciones(menciones),
    etiqueta: etiquetaDeCfg(cfg, deviceRowKey(dispositivo)),
    nombre,
    relato,
  });
  const kinds = lista.map((e) => e.kind);
  const principal = lista.find((e) => e.kind === 'fuera_rango') || lista[0];
  const grafica = await graficaHoras(equipo, 12, {
    titulo: '12 h',
    recuperacion: now.toISOString(),
    leyenda: leyendaVueltaCombinada(kinds),
  }).catch(() => null);
  anotarHistorialGrupo(cfg.jid, texto, 'vuelta');
  encolarAviso(
    cfg.jid,
    texto,
    {
      tipo: 'vuelta_grupo',
      media: grafica?.media,
      mentions: menciones.length ? menciones : undefined,
      quotedMessageId: citaDelAviso(cfg, rowKey, principal),
      clave: claveDe({
        jid: cfg.jid,
        rowKey,
        kind: kinds.length > 1 ? `vuelta_${kinds.sort().join('_')}` : principal.kind || 'vuelta',
        marca: principal.since || now.toISOString(),
        pieza: 'vuelta',
      }),
    },
    dispositivo,
    nombre
  );
  await registrarSeguimientoAlerta({
    rowKey,
    imei: dispositivo.imei,
    codigo: dispositivo.codigo,
    nombre,
    texto: relato,
  }).catch((e) => console.warn('[wa-grupo] vuelta', e.message));
}

let turnoEval = Promise.resolve();

export function evaluarAvisosGrupoWhatsapp(dispositivos, now = new Date()) {
  const turno = turnoEval.then(() => evaluarAvisosGrupoUnaVez(dispositivos, now));
  turnoEval = turno.then(() => undefined, () => undefined);
  return turno;
}

async function evaluarAvisosGrupoUnaVez(dispositivos, now = new Date()) {
  const activos = leerTodo().filter((g) => g.activo === true && (g.rowKeys || []).length > 0);
  if (!activos.length || !Array.isArray(dispositivos) || !dispositivos.length) return;
  const indice = indiceNombres();
  const porClave = new Map(dispositivos.map((d) => [deviceRowKey(d), d]));
  const porImei = new Map(dispositivos.filter((d) => d?.imei).map((d) => [String(d.imei), d]));
  const avisos = leerAvisos();
  const episodes = readJson('state.json', {}).episodes || {};
  let cambio = false;
  const vistos = new Set();

  const vigilados = new Set();
  for (const cfg of activos) {
    for (const rowKey of clavesAlertaAutomatica(cfg)) vigilados.add(rowKey);
  }

  for (const cfg of activos) {
    for (const rowKey of clavesAlertaAutomatica(cfg)) {
      const dispositivo = dispositivoGuardado(porClave, porImei, rowKey);
      if (!dispositivo) continue;
      const claveEp = `${rowKey}`;
      vistos.add(claveEp);
      const condicion = await resolverCondicionGrupo(dispositivo, now, indice, avisos, episodes);
      if (!condicion || condicion.graficaEnRango) {
        const habiaPrealerta = Boolean(avisos.prealerta?.[rowKey]);
        if (habiaPrealerta) {
          delete avisos.prealerta[rowKey];
          cambio = true;
        }
        const abiertos = enviosAbiertosDe(avisos, cfg.jid, rowKey);
        const recuperables = abiertosListosParaVuelta(abiertos, dispositivo);
        const pendienteFuera = abiertos.some(
          (e) => e.kind === 'fuera_rango' && !recuperables.some((r) => r.clave === e.clave)
        );
        // Si aún hay fuera_rango abierto y el retorno no está en banda, no cerrar
        // (p. ej. defrost o dato ambiguo con set -20 / retorno +10).
        if (pendienteFuera) continue;
        if (recuperables.length && enVentanaDeGrupo(cfg, now)) {
          await publicarVuelta({
            cfg,
            dispositivo,
            indice,
            now,
            avisos,
            abiertos: recuperables,
          }).catch((e) => console.warn('[wa-grupo] vuelta', e.message));
          cambio = true;
        }
        if (!recuperables.length || enVentanaDeGrupo(cfg, now)) {
          const kinds = recuperables.map((e) => e.kind);
          if (
            (kinds.length
              ? cerrarEnviosDeGrupoSelectivo(avisos, cfg.jid, rowKey, now, kinds)
              : false) ||
            quitarDeCola(avisos, rowKey)
          ) {
            cambio = true;
          }
        }
        if (avisos.episodios[claveEp] || avisos.graves?.[rowKey] || avisos.abiertos?.[rowKey]) {
          const kindPrevio =
            avisos.abiertos?.[rowKey] ||
            avisos.episodios[claveEp]?.kind ||
            recuperables[0]?.kind;
          if (!recuperables.length || enVentanaDeGrupo(cfg, now)) {
            delete avisos.episodios[claveEp];
            if (avisos.graves) delete avisos.graves[rowKey];
            if (avisos.abiertos) delete avisos.abiertos[rowKey];
            cambio = true;
            const horas = recuperables[0] ? horasEntre(recuperables[0].since, now) : null;
            const detalle = recuperables.length
              ? textoRecuperacionGrupo({
                  kind: kindPrevio,
                  horas,
                  desde: recuperables[0].since
                    ? fechaCorta(recuperables[0].since)
                    : '',
                  hasta: fechaCorta(now.toISOString()),
                  ahora: estadoActualDe(dispositivo),
                  agradecio: recuperables.some((envio) => envio.huboRespuesta),
                })
              : motivoCierre(kindPrevio);
            void cerrarSeguimientoAutomatico(rowKey, detalle).catch((e) =>
              console.warn('[wa-grupo] cierre', e.message)
            );
          }
        } else if (habiaPrealerta) {
          void cerrarSeguimientoAutomatico(
            rowKey,
            'Volvió a rango sin aviso al grupo (proximidad al rango).'
          ).catch((e) => console.warn('[wa-grupo] cierre prealerta', e.message));
        }
        continue;
      }
      let since = condicion.since;
      let horas = condicion.horas;
      if (condicion.kind === 'fuera_linea' || condicion.motivo === '4g_sin_datos') {
        const kindEp = condicion.kind;
        const guardado = avisos.episodios[claveEp]?.kind === kindEp ? avisos.episodios[claveEp].since : null;
        const umbralLinea = umbralDeEquipo(cfg, kindEp, rowKey);
        const previoRef = referenciaCobertura({ flota: condicion.since, guardado, ultimaLectura: null, now });
        const ancla = await anclarCobertura(dispositivo, now, guardado, condicion.since, {
          confirmar: Number(previoRef.horas) >= umbralLinea,
        });
        if (ancla.since) {
          since = ancla.since;
          horas = ancla.horas;
          if (
            !avisos.episodios[claveEp] ||
            avisos.episodios[claveEp].kind !== kindEp ||
            avisos.episodios[claveEp].since !== since
          ) {
            avisos.episodios[claveEp] = { kind: kindEp, since };
            cambio = true;
          }
        }
      } else {
        const previo = avisos.episodios[claveEp];
        if (condicion.kind === 'fuera_rango' && since) {
          const aj = await ajusteDefrostAlerta(dispositivo, since, now).catch(() => null);
          if (aj?.pausar) continue;
          if (aj && !aj.falso && aj.horasQuitar > 0) horas = Math.max(0, Number(horas) - aj.horasQuitar);
          if (aj && !aj.falso && aj.fueraDesde && aj.fueraDesde !== since) {
            since = aj.fueraDesde;
            horas = horasDesdeReferencia(since, now);
          }
        }
        if (!since) {
          if (previo) {
            delete avisos.episodios[claveEp];
            cambio = true;
          }
        } else if (!previo || previo.kind !== condicion.kind || previo.since !== since) {
          avisos.episodios[claveEp] = { kind: condicion.kind, since };
          cambio = true;
        }
      }
      if (alertaSuspendida(rowKey)) continue;
      const umbral = umbralDeEquipo(cfg, condicion.kind, rowKey);
      if (!enVentanaDeGrupo(cfg, now) || !(Number(horas) >= umbral)) continue;
      const claveEnvio = `${cfg.jid}|${rowKey}|${condicion.kind}`;
      const previoEnvio = avisos.enviados?.[claveEnvio];
      const abierto = previoEnvio && typeof previoEnvio === 'object' && previoEnvio.abierto !== false;
      const primera = !abierto && puedeAvisarDeNuevo(previoEnvio, now);
      if (primera && condicion.kind === 'fuera_rango') {
        const caja = cajaDe(dispositivo);
        const prevPre = avisos.prealerta?.[rowKey];
        const muestras = await muestrasRetorno(dispositivo, now);
        const tendencia = clasificarTendencia({
          muestras,
          retornoActual: caja.ret,
          min: caja.min,
          max: caja.max,
          distanciaAviso: prevPre?.distancia ?? null,
          distanciaEspera: prevPre?.distancia,
        });
        const distanciaAhora = tendencia.distancia ?? caja.distancia;
        const pre = decidirPrealertaPrimera({
          now,
          distancia: distanciaAhora,
          sentido: tendencia.sentido,
          empeora: tendencia.empeora === true,
          etapa: prevPre?.etapa || 0,
          proximaRevision: prevPre?.proximaRevision || null,
        });
        if (pre.accion === 'nada') continue;
        if (pre.accion === 'espera') {
          avisos.prealerta[rowKey] = {
            kind: 'fuera_rango',
            etapa: pre.etapa,
            proximaRevision: new Date(now.getTime() + pre.proximaEnMs).toISOString(),
            distancia: distanciaAhora,
            since: since || null,
            updatedAt: now.toISOString(),
          };
          cambio = true;
          void anotarDecision({
            dispositivo,
            nombre: nombreVisible(nombreDe(dispositivo, indice)),
            texto: notaDecision({
              now,
              accion: 'prealerta',
              motivo: pre.motivo,
              retorno: caja.ret,
              suministro: caja.sup,
              set: caja.set,
              borde: caja.borde,
              distancia: distanciaAhora,
              tendencia,
              esperas: pre.etapa,
              proxima: avisos.prealerta[rowKey].proximaRevision,
              extra: 'Evento no avisado por proximidad al rango.',
            }),
          });
          continue;
        }
        if (avisos.prealerta?.[rowKey]) {
          delete avisos.prealerta[rowKey];
          cambio = true;
        }
      } else if (primera && avisos.prealerta?.[rowKey]) {
        delete avisos.prealerta[rowKey];
        cambio = true;
      }
      if (primera && anotarCola(avisos, { jid: cfg.jid, rowKey, kind: condicion.kind, ronda: 1 })) cambio = true;
      if (abierto) {
        const caja = cajaDe(dispositivo);
        const umbralEq = umbralDeEquipo(cfg, condicion.kind, rowKey);
        const horasUrg = previoEnvio.since
          ? horasEntre(previoEnvio.since, now)
          : Number.isFinite(Number(horas))
            ? Number(horas)
            : null;
        const procesarUrgente = () => {
          const auEquipo = avisoUrgenteParaEquipo(cfg, rowKey);
          if (!auEquipo?.activo) return { si: false };
          if (!previoEnvio.primerAvisoAt && previoEnvio.at) {
            previoEnvio.primerAvisoAt = previoEnvio.at;
            cambio = true;
          }
          const evalUrgente = debeAvisarUrgente({
            cfg,
            au: auEquipo,
            kind: condicion.kind,
            umbralHoras: umbralEq,
            horas: horasUrg,
            caja,
            avisosUrgentesCount: Number(previoEnvio.avisosUrgentesCount) || 0,
            avisoUrgenteAt: previoEnvio.avisoUrgenteAt || null,
            avisoUrgenteUltimoAt: previoEnvio.avisoUrgenteUltimoAt || null,
            primerAvisoGrupoAt: previoEnvio.primerAvisoAt || previoEnvio.at || null,
            now,
          });
          const nombreBase =
            previoEnvio.nombre || nombreVisible(nombreDe(dispositivo, indice));
          if (evalUrgente.diferir) {
            if (!previoEnvio.avisoUrgentePendiente) {
              previoEnvio.avisoUrgentePendiente = true;
              cambio = true;
              void anotarDecision({
                dispositivo,
                nombre: nombreBase,
                texto: `${horaLimaCorta(now)} aviso_urgente_diferido. ${evalUrgente.motivo}.`,
              });
            }
            return evalUrgente;
          }
          if (evalUrgente.si) {
            const equipoUrg = equipoParaGrafica(dispositivo, indice);
            const nombreUrg = nombreVisible(previoEnvio.nombre || equipoUrg.nombre);
            const iso = now.toISOString();
            if (!previoEnvio.avisoUrgenteAt) previoEnvio.avisoUrgenteAt = iso;
            previoEnvio.avisoUrgenteUltimoAt = iso;
            previoEnvio.avisosUrgentesCount =
              (Number(previoEnvio.avisosUrgentesCount) || 0) + 1;
            previoEnvio.avisoUrgentePendiente = false;
            cambio = true;
            void dispararAvisoUrgente({
              cfg,
              dispositivo,
              equipo: equipoUrg,
              nombre: nombreUrg,
              kind: condicion.kind,
              horas: horasUrg,
              caja,
              evalUrgente,
              au: auEquipo,
              subgrupo: subgrupoDeEquipo(cfg, rowKey),
              anotarDecision,
            }).catch((e) => console.warn('[wa-grupo] aviso urgente', e.message));
            return evalUrgente;
          }
          if (previoEnvio.avisoUrgentePendiente) {
            previoEnvio.avisoUrgentePendiente = false;
            cambio = true;
            void anotarDecision({
              dispositivo,
              nombre: nombreBase,
              texto: `${horaLimaCorta(now)} aviso_urgente_cancelado. ${evalUrgente.motivo}.`,
            });
          }
          return evalUrgente;
        };

        if (tocaRevisar(previoEnvio, now, true)) {
          let tendencia = null;
          if (condicion.kind === 'fuera_rango') {
            const muestras = await muestrasRetorno(dispositivo, now);
            tendencia = clasificarTendencia({
              muestras,
              retornoActual: caja.ret,
              min: caja.min,
              max: caja.max,
              distanciaAviso: previoEnvio.distanciaAviso,
              distanciaEspera: previoEnvio.distanciaEspera,
            });
            if (
              caja.set != null &&
              previoEnvio.setAviso != null &&
              Math.abs(caja.set - previoEnvio.setAviso) > 0.2
            ) {
              tendencia = { ...tendencia, sentido: 'sin_datos', empeora: false };
              previoEnvio.setAviso = caja.set;
              previoEnvio.distanciaAviso = caja.distancia;
              previoEnvio.retornoAviso = caja.ret;
            }
          }
          const decision = decidirSeguimiento({
            now,
            enVentana: true,
            kind: condicion.kind,
            ultimoAvisoAt: previoEnvio.ultimoAvisoAt || previoEnvio.at,
            ultimaGraficaAt: previoEnvio.ultimaGraficaAt || previoEnvio.at,
            silencioHasta: previoEnvio.silencioHasta,
            esperas: previoEnvio.esperas || 0,
            proximaRevision: previoEnvio.proximaRevision,
            tendencia,
          });

          if (decision.accion === 'espera') {
            avisos.cola = (avisos.cola || []).filter(
              (x) => !(x.jid === cfg.jid && x.rowKey === rowKey && x.kind === condicion.kind)
            );
            previoEnvio.esperas = decision.esperas;
            previoEnvio.esperasHechas = Math.max(
              Number(previoEnvio.esperasHechas) || 0,
              Number(decision.esperas) || 0
            );
            previoEnvio.proximaRevision = new Date(
              now.getTime() + decision.proximaEnMs
            ).toISOString();
            previoEnvio.distanciaEspera = tendencia?.distancia ?? caja.distancia;
            cambio = true;
            void anotarDecision({
              dispositivo,
              nombre: previoEnvio.nombre || nombreVisible(nombreDe(dispositivo, indice)),
              texto: notaDecision({
                now,
                accion: 'espera',
                motivo: decision.motivo,
                retorno: caja.ret,
                suministro: caja.sup,
                set: caja.set,
                borde: caja.borde,
                distancia: tendencia?.distancia ?? caja.distancia,
                tendencia,
                esperas: decision.esperas,
                proxima: previoEnvio.proximaRevision,
                extra: 'No se avisó al grupo.',
              }),
            });
          } else if (decision.accion === 'texto' || decision.accion === 'grafica') {
            if (
              anotarCola(avisos, {
                jid: cfg.jid,
                rowKey,
                kind: condicion.kind,
                ronda: decision.accion,
                critico: decision.critico === true,
                motivo: decision.motivo,
              })
            ) {
              cambio = true;
            }
          }
        }

        // Llamadas urgentes: 1ª = umbral h después del primer aviso al grupo; luego recordatorios.
        if (
          tocaEvaluarUrgente(previoEnvio, {
            umbralHoras: umbralEq,
            now,
          })
        ) {
          procesarUrgente();
        }
      }
      continue;
    }
  }

  if (await despacharColaGrupo({ avisos, activos, porClave, porImei, indice, now })) cambio = true;

  const soloConsulta = new Set();
  for (const cfg of activos) {
    for (const rowKey of cfg.rowKeys || []) {
      if (!vigilados.has(rowKey)) soloConsulta.add(rowKey);
    }
  }
  for (const rowKey of soloConsulta) {
    if (!(avisos.episodios[rowKey] || avisos.abiertos?.[rowKey] || avisos.graves?.[rowKey])) continue;
    delete avisos.episodios[rowKey];
    if (avisos.graves) delete avisos.graves[rowKey];
    if (avisos.abiertos) delete avisos.abiertos[rowKey];
    cambio = true;
    void cerrarSeguimientoAutomatico(rowKey, 'Alerta automática desactivada para este equipo.').catch((e) =>
      console.warn('[wa-grupo] cierre', e.message)
    );
  }

  for (const clave of Object.keys(avisos.episodios)) {
    if (!vistos.has(clave)) {
      delete avisos.episodios[clave];
      cambio = true;
    }
  }
  if (cambio) guardarAvisos(avisos);
}

function criterioDe(kind, motivo = null) {
  if (kind === 'fuera_linea') {
    return 'Cobertura inestable: solo si lleva más de 2 horas en WAIT, OFFLINE o sin trama reciente. Antes de avisar se buscan las últimas 12 h y la hora cuenta desde la última lectura real. Si esa lectura es más nueva, el evento se guarda con esa referencia y no se envía hasta cumplir el umbral. El aviso pide validar que el equipo puede estar apagado. Equipos cuyo nombre incluye 4G no usan este criterio: sin datos se clasifican como apagado.';
  }
  if (kind === 'apagado') {
    return 'El equipo figura apagado (o 4G sin trama). Las horas se anclan a la gráfica de 12 h (inicio del tramo apagado continuo), no al momento en que se reabrió el episodio. Avisa al cumplir el umbral de apagado.';
  }
  if (kind === 'fuera_rango') {
    const base =
      'El retorno está fuera de la banda (también se mide con power off si sigue llegando trama). Antes del primer aviso al grupo, si está ≤10 °C del borde y baja hacia el rango se espera 30 min; si luego está ≤5 °C se espera otros 30 min (evento no avisado por proximidad). Un deshielo de hasta 2 h se descuenta. Avisa al cumplir el umbral y esas esperas.';
    if (motivo === 'fuera_prevalece_sobre_apagado') {
      return `${base} Si además figura apagado, prevalece fuera de rango cuando ese episodio consecutivo es igual o más largo (el apagado puede ser lectura falsa).`;
    }
    return base;
  }
  return 'El enlace es reciente y no hay apagado ni salida de rango. No corresponde alerta.';
}

export async function auditarAlertasGrupo(now = new Date()) {
  const flota = await loadCurrentDispositivos().catch(() => []);
  const porClave = new Map(flota.map((d) => [deviceRowKey(d), d]));
  const porImei = new Map(flota.filter((d) => d?.imei).map((d) => [String(d.imei), d]));
  const indice = indiceNombres();
  const avisos = leerAvisos();
  const episodes = readJson('state.json', {}).episodes || {};
  const tel = String(leerAjustesWa().telefonoDesarrollo || '').trim();
  const filas = [];
  for (const cfg of leerTodo()) {
    if (cfg.activo !== true) continue;
    for (const rowKey of clavesAlertaAutomatica(cfg)) {
      const dispositivo = dispositivoGuardado(porClave, porImei, rowKey);
      let condicion = dispositivo
        ? await resolverCondicionGrupo(dispositivo, now, indice, avisos, episodes)
        : null;
      let horas = condicion?.horas ?? null;
      let since = condicion?.since || null;
      let graficaEnRango = condicion?.graficaEnRango === true;
      if (condicion?.kind === 'fuera_linea' || condicion?.motivo === '4g_sin_datos') {
        const kindEp = condicion.kind;
        const guardado = avisos.episodios?.[rowKey]?.kind === kindEp ? avisos.episodios[rowKey].since : null;
        const umbralLinea = umbralDeEquipo(cfg, kindEp, rowKey);
        const previoRef = referenciaCobertura({ flota: condicion.since, guardado, ultimaLectura: null, now });
        const ancla = await anclarCobertura(dispositivo, now, guardado, condicion.since, {
          confirmar: Number(previoRef.horas) >= umbralLinea,
        });
        if (ancla.since) {
          since = ancla.since;
          horas = ancla.horas;
        }
      } else if (condicion?.kind === 'fuera_rango' && since && !graficaEnRango) {
        const aj = await ajusteDefrostAlerta(dispositivo, since, now).catch(() => null);
        if (aj && !aj.falso && aj.horasQuitar > 0) horas = Math.max(0, Number(horas) - aj.horasQuitar);
        if (aj && !aj.falso && aj.fueraDesde && aj.fueraDesde !== since) {
          since = aj.fueraDesde;
          horas = horasDesdeReferencia(since, now);
        }
      }
      if (graficaEnRango) condicion = null;
      const umbral = condicion ? umbralDeEquipo(cfg, condicion.kind, rowKey) : null;
      const configuracion = usaConfiguracionSegunda(cfg, rowKey) ? 2 : 1;
      const decision = decisionDeAlerta({
        condicion: condicion?.kind || null,
        horas,
        umbral: umbral ?? 0,
        enVentana: enVentanaDeGrupo(cfg, now),
        yaEnviado: condicion
          ? !puedeAvisarDeNuevo(avisos.enviados?.[`${cfg.jid}|${rowKey}|${condicion.kind}`], now)
          : false,
        suspendida: alertaSuspendida(rowKey),
        graficaEnRango,
      });
      const sub = subgrupoDeEquipo(cfg, rowKey);
      filas.push({
        jid: cfg.jid,
        grupo: cfg.nombre || cfg.jid,
        rowKey,
        imei: dispositivo?.imei || '',
        codigo: dispositivo?.codigo || '',
        nombre: dispositivo ? nombreVisible(nombreDe(dispositivo, indice)) : rowKey,
        subgrupoId: sub?.id || null,
        subgrupo: sub?.etiqueta || sub?.nombre || null,
        estado: String(dispositivo?.estado_conexion || 'sin dato'),
        condicion: condicion?.kind || null,
        titulo: condicion ? tituloEvento(condicion.kind) : 'Sin novedad',
        horas,
        horasTexto: horasTexto(horas),
        umbral,
        configuracion,
        enviar: decision.enviar,
        pronto: decision.pronto,
        motivo: decision.motivo,
        criterio: criterioDe(condicion?.kind, condicion?.motivo),
        ultimoDato: dispositivo?.ultima_actualizacion || null,
      });
    }
  }
  return { filas, telefonoDesarrollo: tel || null, avisoInterno: Boolean(jidDeTelefono(tel)) };
}

export async function enviarAlertaGrupoManual({ jid, rowKey }) {
  const cfg = configDeGrupo(jid);
  if (!cfg) {
    const error = new Error('Ese grupo no está guardado.');
    error.status = 404;
    throw error;
  }
  const flota = await loadCurrentDispositivos().catch(() => []);
  const porClave = new Map(flota.map((d) => [deviceRowKey(d), d]));
  const porImei = new Map(flota.filter((d) => d?.imei).map((d) => [String(d.imei), d]));
  const dispositivo = dispositivoGuardado(porClave, porImei, rowKey);
  if (!dispositivo) {
    const error = new Error('Ese equipo no está en la flota actual.');
    error.status = 404;
    throw error;
  }
  const now = new Date();
  const indice = indiceNombres();
  const condicion = condicionDe(dispositivo, now, indice);
  if (!condicion) {
    const error = new Error('Este equipo no tiene una condición para alertar.');
    error.status = 400;
    throw error;
  }
  const equipo = equipoParaGrafica(dispositivo, indice);
  const nombre = nombreVisible(equipo.nombre);
  const since = condicion.since;
  const relatoBase = (await relatoParaGrupo(equipo, { alertaAutomatica: true }).catch(() => ({ texto: '' }))).texto
    || (condicion.kind === 'fuera_linea' ? textoCoberturaInestable(since, now) : '');
  const relato = conOperacionesCliente(`Envío manual del superadmin.\n${relatoBase}`);
  const menciones = (cfg.menciones || []).filter((id) => String(id).includes('@'));
  const grafica = await graficaHoras(equipo, 12, { titulo: '12 h' }).catch(() => null);
  const texto = armarAviso({
    saludo: saludoDeMenciones(cfg, now),
    marcas: textoMenciones(menciones),
    etiqueta: etiquetaDeCfg(cfg, rowKey),
    nombre,
    relato,
  });
  anotarHistorialGrupo(cfg.jid, texto, 'manual');
  const slotManual = `${marcaHora(horaLimaCorta(now))}:manual`;
  if (grafica?.media) {
    encolarAviso(cfg.jid, texto, {
      tipo: 'alerta_grupo',
      media: grafica.media,
      mentions: menciones.length ? menciones : undefined,
      clave: claveDe({
        jid: cfg.jid,
        rowKey,
        kind: condicion.kind,
        marca: slotManual,
        pieza: 'grafica',
      }),
    }, dispositivo, nombre);
    if (condicion.kind === 'fuera_rango') {
      const tabla = await imagenDatosRelevantes(equipo).catch(() => null);
      if (tabla?.media) {
        anotarHistorialGrupo(cfg.jid, tabla.texto, 'manual');
        encolarAviso(cfg.jid, tabla.texto, {
          tipo: 'alerta_grupo',
          media: tabla.media,
          clave: claveDe({
            jid: cfg.jid,
            rowKey,
            kind: condicion.kind,
            marca: slotManual,
            pieza: 'tabla',
          }),
        }, dispositivo, nombre);
      }
    }
  }
  const avisos = leerAvisos();
  if (!avisos.enviados) avisos.enviados = {};
  avisos.enviados[`${cfg.jid}|${rowKey}|${condicion.kind}`] = {
    at: now.toISOString(),
    abierto: true,
    since: since || null,
    horas: horas ?? null,
  };
  if (condicion.kind === 'fuera_linea') {
    avisarCoberturaAlDesarrollo({ avisos, imei: dispositivo.imei, nombre, grupo: cfg.nombre, since, now });
  }
  guardarAvisos(avisos);
  if (!grafica?.media) {
    const error = new Error('No hay gráfica de 12 horas. No se envió el mensaje al grupo.');
    error.status = 409;
    throw error;
  }
  return { nombre, titulo: tituloEvento(condicion.kind) };
}

const GAP_ENTRE_EQUIPOS_MS = 4 * 60 * 1000;
const MAX_ALERTAS_POR_HORA = 15;
const GAP_TEXTO_MS = 20 * 1000;
const MAX_TEXTOS_POR_HORA = 20;
const charlas = new Map();
const identidadBot = { usuarios: new Set(), jids: new Set() };
const telefonosAutor = new Map();

function telefonoRecordado(autor) {
  return telefonosAutor.get(autor) || '';
}

async function recordarTelefonoAutor(client, autor) {
  if (!autor || !client?.getContactLidAndPhone) return '';
  if (telefonosAutor.has(autor)) return telefonosAutor.get(autor);
  try {
    const pares = await client.getContactLidAndPhone([autor]);
    const pn = String(pares?.[0]?.pn || '').replace(/\D/g, '');
    if (pn) telefonosAutor.set(autor, pn);
    return pn;
  } catch {
    return '';
  }
}

function idTexto(id) {
  if (!id) return '';
  if (typeof id === 'string') return id;
  return id._serialized || id.$1 || '';
}

export async function recordarIdentidadBot(client) {
  const wid = client?.info?.wid;
  const user = String(wid?.user || '').split(':')[0].replace(/\D/g, '');
  const ser = idTexto(wid);
  if (user) identidadBot.usuarios.add(user);
  if (ser) identidadBot.jids.add(ser);
  if (!client?.getContactLidAndPhone || !ser) return;
  try {
    const lista = await client.getContactLidAndPhone([ser]);
    const par = Array.isArray(lista) ? lista[0] : null;
    const lid = idTexto(par?.lid);
    const pn = String(par?.pn || '').replace(/\D/g, '');
    if (lid) {
      identidadBot.jids.add(lid);
      const u = lid.split('@')[0].split(':')[0];
      if (u) identidadBot.usuarios.add(u);
    }
    if (pn) identidadBot.usuarios.add(pn);
  } catch (e) {
    console.warn('[wa] identidad', e.message);
  }
}

function idsMencionados(msg) {
  return []
    .concat(msg?.mentionedIds || [])
    .concat(msg?._data?.mentionedJidList || [])
    .map(idTexto)
    .filter(Boolean);
}

function coincideUsuario(candidato, usuarios) {
  const limpio = String(candidato || '').replace(/\D/g, '');
  if (limpio.length < 8) return false;
  for (const u of usuarios) {
    if (!u) continue;
    if (limpio === u || limpio.endsWith(u) || u.endsWith(limpio)) return true;
  }
  return false;
}
const PALABRAS_VACIAS = new Set([
  'grafica', 'grafico', 'horas', 'hora', 'ultimas', 'ultima', 'reefer', 'equipo', 'informacion',
  'info', 'por', 'favor', 'hola', 'buenos', 'dias', 'buenas', 'tardes', 'noches', 'quiero', 'ver',
  'dame', 'muestrame', 'sobre', 'del', 'los', 'las', 'una', 'uno', 'para', 'con', 'que', 'como',
  'esta', 'este', 'alerta', 'alertas', 'comportamiento', 'analisis', 'opcion', 'numero', 'nro',
]);

function sinAcento(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function textoSinMencion(texto) {
  return String(texto || '')
    .replace(/@\S+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function palabrasDe(texto) {
  return sinAcento(textoSinMencion(texto))
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2 && !PALABRAS_VACIAS.has(w) && !/^zgru\d+$/.test(w));
}

export function rankearReefers(palabras, fichas) {
  const unicas = [...new Set(palabras)];
  const scored = [];
  for (const f of fichas) {
    let n = 0;
    for (const p of unicas) {
      if (f.blob.includes(p)) n += 1;
    }
    if (n > 0) scored.push({ ...f, n });
  }
  scored.sort((a, b) => b.n - a.n || String(a.nombre).localeCompare(String(b.nombre), 'es'));
  return scored.slice(0, 5);
}

export function extraerZgru(texto) {
  const t = sinAcento(textoSinMencion(texto));
  const m = t.match(/zgru\s*(\d{4,10})/);
  return m ? `ZGRU${m[1]}` : '';
}

/** «desactivar alertas en ZGRU1020203» o «activar alertas en ZGRU1020203». */
export function ordenAlerta(texto) {
  const t = sinAcento(textoSinMencion(texto));
  const verbo = t.match(/\b(desactivar|desactiva|activar|activa)\b/);
  if (!verbo || !/\balertas?\b/.test(t)) return null;
  const accion = verbo[1].startsWith('desactiv') ? 'desactivar' : 'activar';
  return {
    accion,
    zgru: extraerZgru(texto),
  };
}

function mismoNumero(a, b) {
  if (!a || !b || a.length < 8 || b.length < 8) return false;
  return a === b || a.endsWith(b) || b.endsWith(a);
}

export function autorPuedeCambiarAlertas(cfg, autor, telefono) {
  const lista = listaJids(cfg?.autorizadosAlertas);
  if (!lista.length || !autor) return false;
  const telAutor = digitosDe(telefono);
  const idAutor = digitosDe(String(autor).split('@')[0]);
  for (const jid of lista) {
    if (jid === autor) return true;
    const participante = (cfg?.participantes || []).find((p) => p?.jid === jid);
    const candidatos = [digitosDe(jid), digitosDe(participante?.numero), digitosDe(participante?.jid)];
    if (candidatos.some((n) => mismoNumero(n, telAutor) || mismoNumero(n, idAutor))) return true;
  }
  return false;
}

function fijarAlertaEnGrupo(jid, rowKey, activa) {
  const cfg = configDeGrupo(jid);
  if (!cfg) return false;
  const actuales = alertasVisibles(cfg);
  const siguientes = activa
    ? [...new Set([...actuales, rowKey])]
    : actuales.filter((k) => k !== rowKey);
  const grupos = leerTodo().map((g) => (g.jid === jid ? { ...g, alertasAutomaticas: siguientes, updatedAt: new Date().toISOString() } : g));
  guardarTodo(grupos);
  if (!activa) {
    const avisos = leerAvisos();
    let cambio = false;
    for (const campo of ['episodios', 'graves', 'abiertos']) {
      if (avisos[campo]?.[rowKey]) {
        delete avisos[campo][rowKey];
        cambio = true;
      }
    }
    if (cambio) guardarAvisos(avisos);
    void cerrarSeguimientoAutomatico(rowKey, 'Alerta automática desactivada para este equipo.').catch((e) =>
      console.warn('[wa-grupo] cierre', e.message)
    );
  }
  return true;
}

async function aplicarOrdenAlerta({ jid, autor, orden }) {
  const cfg = configDeGrupo(jid);
  const telefono = telefonoRecordado(autor);
  if (!autorPuedeCambiarAlertas(cfg, autor, telefono)) {
    responderGrupo(jid, 'No tiene autorización para activar o desactivar las alertas automáticas.', autor);
    return;
  }
  if (!orden.zgru) {
    responderGrupo(jid, 'Indique el ZGRU. Ejemplo: desactivar alertas en ZGRU1020203', autor);
    return;
  }
  const flota = await loadCurrentDispositivos().catch(() => []);
  const fichas = fichasAgregadas(flota, indiceNombres(), jid);
  const exactos = exactosZgru(orden.zgru, fichas);
  if (exactos.length === 0) {
    responderGrupo(jid, `No hay coincidencia de *${orden.zgru}* en este grupo.`, autor);
    return;
  }
  if (exactos.length > 1) {
    const lista = exactos.slice(0, 5).map((f, i) => lineaOpcion(f, i + 1)).join('\n');
    responderGrupo(
      jid,
      `*${orden.zgru}* coincide con más de un equipo:\n${lista}\n\nIndique el ZGRU exacto.`,
      autor
    );
    return;
  }
  const ficha = exactos[0];
  const nombre = nombreVisible(ficha.nombre) || orden.zgru;
  const activar = orden.accion === 'activar';
  fijarAlertaEnGrupo(jid, ficha.rowKey, activar);
  const hecho = activar
    ? `Listo. Se activaron las alertas automáticas de *${nombre}*.`
    : `Listo. Se desactivaron las alertas automáticas de *${nombre}*. El equipo sigue disponible para consultar sus últimas 12 horas.`;
  responderGrupo(jid, hecho, autor);
}

/** Cotización: 100 + año + secuencia. Ejemplo 10020264035. Acepta un prefijo, como 1002026. */
export function extraerCotizaciones(texto) {
  const t = sinAcento(textoSinMencion(texto)).replace(/zgru\s*\d{4,10}/g, ' ');
  const runs = t.match(/\d{6,14}/g) || [];
  return [...new Set(runs.filter((n) => n.startsWith('100')))];
}

function zgrusDeTexto(texto) {
  const found = String(texto || '').toUpperCase().match(/ZGRU\s*\d{4,10}/g) || [];
  return found.map((s) => s.replace(/\s+/g, ''));
}

function zgrusDeFicha(ficha) {
  return [...new Set([...zgrusDeTexto(ficha?.zgru), ...zgrusDeTexto(ficha?.nombre), ...zgrusDeTexto(ficha?.blob)])];
}

function zgruDeFicha(ficha) {
  return zgrusDeFicha(ficha)[0] || '';
}

export function exactosZgru(pedido, fichas) {
  const buscado = String(pedido || '').toUpperCase().replace(/\s+/g, '');
  const num = buscado.replace(/\D/g, '');
  if (!num) return [];
  return fichas.filter((f) => zgrusDeFicha(f).some((z) => z === buscado || z.replace(/\D/g, '') === num));
}

export function similaresZgru(pedido, fichas) {
  const num = String(pedido || '').replace(/\D/g, '');
  if (num.length < 4) return [];
  const scored = [];
  for (const f of fichas) {
    let mejor = null;
    for (const z of zgrusDeFicha(f)) {
      const otro = z.replace(/\D/g, '');
      if (!otro || otro === num) continue;
      let pref = 0;
      while (pref < num.length && pref < otro.length && num[pref] === otro[pref]) pref += 1;
      if (pref < 4) continue;
      const dist = Math.abs(Number(num) - Number(otro));
      const candidato = { pref, dist: Number.isFinite(dist) ? dist : Number.MAX_SAFE_INTEGER };
      if (!mejor || candidato.pref > mejor.pref || (candidato.pref === mejor.pref && candidato.dist < mejor.dist)) {
        mejor = candidato;
      }
    }
    if (mejor) scored.push({ f, ...mejor });
  }
  scored.sort((a, b) => b.pref - a.pref || a.dist - b.dist || String(a.f.nombre).localeCompare(String(b.f.nombre), 'es'));
  return scored.slice(0, 5).map((s) => s.f);
}

function cotizacionesEnFicha(ficha) {
  const texto = `${ficha?.nombre || ''} ${ficha?.blob || ''}`;
  return texto.match(/100\d{3,11}/g) || [];
}

export function porCotizacion(pedidos, fichas) {
  if (!pedidos.length) return [];
  const vistos = new Set();
  const hits = [];
  for (const f of fichas) {
    const codigos = cotizacionesEnFicha(f);
    const sirve = pedidos.some((pedido) =>
      codigos.some((c) => c.startsWith(pedido) || (c.length >= 8 && pedido.startsWith(c)))
    );
    if (!sirve || vistos.has(f.rowKey)) continue;
    vistos.add(f.rowKey);
    hits.push(f);
  }
  return hits.slice(0, 5);
}

export function interpretarRespuesta(texto, opciones = []) {
  const t = sinAcento(textoSinMencion(texto)).trim();
  const soloNumero = t.match(/^(?:opcion|numero|nro|la|el)?\s*([1-5])$/);
  if (soloNumero) {
    const indice = Number(soloNumero[1]) - 1;
    if (opciones[indice]) return { tipo: 'numero', indice };
  }
  const zgru = extraerZgru(texto);
  const cotizaciones = extraerCotizaciones(texto);
  if (zgru || cotizaciones.length) return { tipo: 'pedido', zgru, cotizaciones };
  if (palabrasDe(texto).length || (t.match(/\d{14,16}/g) || []).length) return { tipo: 'buscar' };
  return { tipo: 'vacio' };
}

async function mencionaAlBot(msg, client) {
  if (identidadBot.usuarios.size === 0) await recordarIdentidadBot(client);
  const mencionados = idsMencionados(msg);
  if (
    mencionados.some(
      (id) => identidadBot.jids.has(id) || identidadBot.usuarios.has(id.split('@')[0].split(':')[0])
    )
  ) {
    return true;
  }
  const body = String(msg?.body || '');
  for (const u of identidadBot.usuarios) {
    if (u && body.includes(`@${u}`)) return true;
  }
  const marcas = body.match(/@\+?[\d\s-]{8,22}/g) || [];
  if (marcas.some((m) => coincideUsuario(m, identidadBot.usuarios))) return true;
  if (!mencionados.length || !client?.getContactLidAndPhone) return false;
  try {
    const pares = await client.getContactLidAndPhone(mencionados);
    for (const par of pares || []) {
      const lid = idTexto(par?.lid);
      const pn = String(par?.pn || '');
      if (lid && identidadBot.jids.has(lid)) return true;
      if (coincideUsuario(pn, identidadBot.usuarios)) return true;
    }
  } catch (e) {
    console.warn('[wa] lid mencion', e.message);
  }
  return false;
}

function autorDe(msg) {
  return idTexto(msg?.author || msg?.id?.participant || msg?._data?.author || msg?._data?.participant);
}

function claveCharla(jid, autor) {
  return `${jid}|${autor}`;
}

function charlaViva(jid, autor, ahora) {
  if (!autor) return null;
  const clave = claveCharla(jid, autor);
  const charla = charlas.get(clave);
  if (!charla) return null;
  const inicio = charla.desde || charla.ultimo;
  if (!dentroDeVentana(inicio, ahora, charlaMs())) {
    charlas.delete(clave);
    return null;
  }
  return charla;
}

function imeiDeClave(rowKey) {
  const m = String(rowKey || '').match(/(\d{14,16})$/);
  return m ? m[1] : '';
}

function dispositivoGuardado(porClave, porImei, rowKey) {
  const directo = porClave.get(rowKey);
  if (directo) return directo;
  const imei = imeiDeClave(rowKey);
  return imei ? porImei.get(imei) || null : null;
}

function clavesGuardadas(jid) {
  const set = new Set();
  for (const rowKey of configDeGrupo(jid)?.rowKeys || []) {
    const s = String(rowKey || '').trim();
    if (!s) continue;
    set.add(s);
    set.add(s.toUpperCase());
    const imei = imeiDeClave(s);
    if (imei) set.add(imei);
  }
  return set;
}

function codigoDeClave(rowKey, imei) {
  const s = String(rowKey || '');
  if (imei && s.endsWith(`-${imei}`)) return s.slice(0, -(imei.length + 1));
  return '';
}

function fichaGuardada(indice, rowKey, imei, flota) {
  const directo = indice?.porClave?.get(rowKey);
  const porImei = imei
    ? [...(indice?.porClave?.entries() || [])].find(([clave, f]) => f.imei === imei || clave === imei)
    : null;
  const ficha = directo || porImei?.[1] || null;
  const nombre =
    nombreLimpio(ficha?.nombre) ||
    nombreLimpio(getDeviceNameByRowKey(rowKey)) ||
    nombreLimpio(getDeviceNameByImei(imei)) ||
    '';
  const alias = ficha ? [...ficha.alias] : [];
  const zgru = ficha?.zgru || zgruDe(nombre);
  const vivo = (flota || []).find(
    (d) => (imei && String(d.imei) === imei) || deviceRowKey(d) === rowKey
  );
  const dispositivo = vivo || {
    imei: imei || ficha?.imei || '',
    codigo: ficha?.codigo || codigoDeClave(rowKey, imei),
    nombre,
  };
  const blob = sinAcento([nombre, zgru, dispositivo.imei, dispositivo.codigo, ...alias].filter(Boolean).join(' '));
  return {
    dispositivo,
    rowKey: vivo ? deviceRowKey(vivo) : rowKey,
    nombre: nombre || zgru || imei || rowKey,
    zgru,
    imei: dispositivo.imei || imei,
    codigo: dispositivo.codigo || '',
    blob,
  };
}

function fichasAgregadas(flota, indice, jid) {
  const claves = clavesGuardadas(jid);
  if (!claves.size) return [];
  const vivas = fichasDeFlota(flota, indice).filter(
    (f) => claves.has(f.rowKey) || claves.has(String(f.rowKey).toUpperCase()) || (f.imei && claves.has(String(f.imei)))
  );
  const ya = new Set(vivas.flatMap((f) => [f.rowKey, f.imei].filter(Boolean).map(String)));
  const extra = [];
  for (const rowKey of configDeGrupo(jid)?.rowKeys || []) {
    const imei = imeiDeClave(rowKey) || (/^\d{14,16}$/.test(String(rowKey)) ? String(rowKey) : '');
    if (ya.has(String(rowKey)) || (imei && ya.has(imei))) continue;
    const ficha = fichaGuardada(indice, rowKey, imei, flota);
    extra.push(ficha);
    ya.add(String(ficha.rowKey));
    if (ficha.imei) ya.add(String(ficha.imei));
  }
  return [...vivas, ...extra];
}

function unirFichas(listas) {
  const porId = new Map();
  for (const lista of listas) {
    for (const f of lista || []) {
      const id = String(f?.rowKey || f?.imei || '');
      if (!id) continue;
      const previo = porId.get(id);
      if (!previo) {
        porId.set(id, f);
        continue;
      }
      const nombre = zgrusDeTexto(f?.nombre).length >= zgrusDeTexto(previo?.nombre).length ? f.nombre || previo.nombre : previo.nombre;
      porId.set(id, {
        ...previo,
        ...f,
        nombre,
        zgru: zgruDe(nombre) || previo.zgru || f.zgru,
        blob: [previo.blob, f.blob, nombre].filter(Boolean).join(' '),
        dispositivo: f?.dispositivo?.imei ? f.dispositivo : previo.dispositivo,
      });
    }
  }
  return [...porId.values()];
}

function fichasDeFlota(flota, indice) {
  return flota.map((d) => {
    const rowKey = deviceRowKey(d);
    const extra = indice.porClave.get(rowKey);
    const nombre = nombreDe(d, indice);
    const zgru = extra?.zgru || zgruDe(nombre);
    const alias = extra ? [...extra.alias] : [];
    const blob = sinAcento([nombre, zgru, d.imei, d.codigo, ...alias].filter(Boolean).join(' '));
    return { dispositivo: d, rowKey, nombre, zgru, imei: d.imei, codigo: d.codigo || '', blob };
  });
}

function lineaOpcion(ficha, n) {
  const z = zgruDeFicha(ficha);
  const nombre = nombreVisible(ficha.nombre);
  const marca = z ? `*${z}*` : '';
  const visible = nombre && nombre.toUpperCase() !== z ? nombre : '';
  return `${n}. ${[marca, visible].filter(Boolean).join(' · ') || `*${nombre}*`}`;
}

const dichos = [];
const turnos = new Map();

function recordarDicho(texto) {
  const limpio = String(texto || '').trim();
  if (!limpio) return;
  dichos.push({ texto: limpio, at: Date.now() });
  if (dichos.length > 40) dichos.shift();
}

function esEcoPropio(texto) {
  const t = sinAcento(textoSinMencion(texto));
  if (!t) return false;
  const ahora = Date.now();
  return dichos.some((d) => {
    if (ahora - d.at > 2 * 60 * 1000) return false;
    const propio = sinAcento(textoSinMencion(d.texto));
    return propio && (t === propio || t.includes(propio.slice(0, 80)));
  });
}

function reservarTurno(jid, autor, texto) {
  const clave = `${jid}|${autor}|${sinAcento(textoSinMencion(texto))}`;
  const ahora = Date.now();
  for (const [k, at] of turnos) {
    if (ahora - at > 60 * 1000) turnos.delete(k);
  }
  const previo = turnos.get(clave) || 0;
  if (ahora - previo < 8000) return false;
  turnos.set(clave, ahora);
  return true;
}

function responderGrupo(jid, texto, autor) {
  const mentions = autor && autor.includes('@') ? [autor] : undefined;
  const marca = mentions ? `@${autor.split('@')[0]}` : '';
  const saludo = saludoPara(configDeGrupo(jid), autor, telefonoRecordado(autor));
  const cabeza = [saludo, marca].filter(Boolean).join(' ');
  const completo = cabeza ? `${cabeza}\n${texto}` : texto;
  recordarDicho(completo);
  anotarHistorialGrupo(jid, completo, 'respuesta');
  encolarTexto(jid, completo, {
    esAlerta: false,
    telefono: jid,
    tipo: 'grafica_grupo',
    mentions,
  });
}

function textoSinFichas(jid, flota) {
  if (!Array.isArray(flota) || flota.length === 0) return '';
  const guardados = configDeGrupo(jid)?.rowKeys?.length || 0;
  if (guardados > 0) return 'No pude leer ahora los equipos de este grupo.';
  return 'Este grupo todavía no tiene equipos agregados.';
}

async function enviarGraficaElegida(jid, autor, ficha) {
  const equipo = equipoParaGrafica(ficha.dispositivo, null);
  equipo.nombre = nombreVisible(ficha.nombre);
  const reciente = graficaReciente({ jid, rowKey: ficha.rowKey });
  const marca = autor && autor.includes('@') ? `@${autor.split('@')[0]}` : '';
  const saludo = saludoPara(configDeGrupo(jid), autor, telefonoRecordado(autor));
  const cabeza = [saludo, marca].filter(Boolean).join(' ');
  const visible = nombreVisible(ficha.nombre);
  if (reciente?.id) {
    const aviso = `${cabeza ? `${cabeza}\n` : ''}La gráfica de 12 h de *${visible}* ya está en el grupo.`;
    recordarDicho(aviso);
    encolarTexto(jid, aviso, {
      esAlerta: false,
      telefono: jid,
      tipo: 'grafica_grupo',
      quotedMessageId: reciente.id,
      mentions: autor && autor.includes('@') ? [autor] : undefined,
      clave: claveDe({
        jid,
        rowKey: ficha.rowKey,
        kind: 'consulta',
        marca: marcaHora(horaLimaCorta()),
        pieza: 'cita',
      }),
    });
    return;
  }
  const grafica = await graficaHoras(equipo, 12, { titulo: '12 h' }).catch(() => null);
  if (!grafica?.media) {
    const aviso = `${cabeza ? `${cabeza}\n` : ''}No hay gráfica de 12 horas para *${visible}*.`;
    recordarDicho(aviso);
    encolarTexto(jid, aviso, {
      esAlerta: false,
      telefono: jid,
      tipo: 'grafica_grupo',
      mentions: autor && autor.includes('@') ? [autor] : undefined,
    });
    return;
  }
  const relato = await relatoParaGrupo(equipo).catch(() => ({ texto: 'No pude leer las últimas 12 horas.' }));
  if (relato.coberturaInestable) {
    const avisos = leerAvisos();
    const aviso = avisarCoberturaAlDesarrollo({
      avisos,
      imei: equipo.imei,
      nombre: visible,
      grupo: configDeGrupo(jid)?.nombre,
      since: equipo.ultima_actualizacion,
      now: new Date(),
    });
    if (aviso) guardarAvisos(avisos);
  }
  const caption = [cabeza, `*${visible}*`, relato.texto].filter(Boolean).join('\n');
  recordarDicho(caption);
  anotarHistorialGrupo(jid, caption, 'grafica');
  encolarTexto(jid, caption, {
    esAlerta: false,
    telefono: jid,
    tipo: 'grafica_grupo',
    media: grafica.media,
    mentions: autor && autor.includes('@') ? [autor] : undefined,
    clave: claveDe({
      jid,
      rowKey: ficha.rowKey,
      kind: 'consulta',
      marca: marcaHora(horaLimaCorta()),
      pieza: 'grafica',
    }),
  });
  const condicion = condicionDe(equipo, new Date(), indice);
  if (condicion?.kind === 'fuera_rango') {
    const tabla = await imagenDatosRelevantes(equipo).catch(() => null);
    if (tabla?.media) {
      anotarHistorialGrupo(jid, tabla.texto, 'grafica');
      encolarTexto(jid, tabla.texto, {
        esAlerta: false,
        telefono: jid,
        tipo: 'grafica_grupo',
        media: tabla.media,
        clave: claveDe({
          jid,
          rowKey: ficha.rowKey,
          kind: 'consulta',
          marca: marcaHora(horaLimaCorta()),
          pieza: 'tabla',
        }),
      });
    }
  }
}

function guardarCharla(jid, autor, opciones, { renovar = false } = {}) {
  if (!autor) return;
  const clave = claveCharla(jid, autor);
  const previa = charlas.get(clave);
  const ahora = Date.now();
  const inicio = previa?.desde || previa?.ultimo;
  const viva = previa && dentroDeVentana(inicio, ahora, charlaMs());
  charlas.set(clave, {
    opciones,
    ultimo: ahora,
    desde: renovar || !viva ? ahora : inicio,
  });
}

async function abrirBusqueda(jid, autor, texto, flota, indice) {
  const palabras = palabrasDe(texto);
  const imeis = String(textoSinMencion(texto)).match(/\d{14,16}/g) || [];
  if (!palabras.length && !imeis.length) return;
  const fichas = fichasAgregadas(flota, indice, jid);
  if (!fichas.length) {
    if (charlas.get(claveCharla(jid, autor))?.opciones?.length) return;
    const aviso = textoSinFichas(jid, flota);
    if (!aviso) return;
    responderGrupo(jid, aviso, autor);
    guardarCharla(jid, autor, []);
    return;
  }
  const ranked = rankearReefers([...palabras, ...imeis], fichas);
  if (!ranked.length) {
    responderGrupo(jid, 'No hay coincidencias entre los equipos agregados a este grupo.', autor);
    guardarCharla(jid, autor, []);
    return;
  }
  const lista = ranked.map((f, i) => lineaOpcion(f, i + 1)).join('\n');
  responderGrupo(
    jid,
    `Encontré estas opciones, de mayor a menor coincidencia:\n${lista}\n\n¿De cuál quiere ver la gráfica? Indique el ZGRU o el número del 1 al ${ranked.length}.`,
    autor
  );
  guardarCharla(jid, autor, ranked);
}

function equiposEnObservacion(jid) {
  const avisos = leerAvisos();
  const vistos = new Map();
  const prefijo = `${jid}|`;
  for (const [clave, previo] of Object.entries(avisos.enviados || {})) {
    if (!clave.startsWith(prefijo)) continue;
    if (!previo || typeof previo !== 'object' || previo.abierto === false) continue;
    const resto = clave.slice(prefijo.length);
    const corte = resto.lastIndexOf('|');
    const rowKey = corte > 0 ? resto.slice(0, corte) : resto;
    if (!rowKey || vistos.has(rowKey)) continue;
    const nombre = previo.nombre || getDeviceNameByRowKey(rowKey) || '';
    if (!nombre) continue;
    vistos.set(rowKey, { rowKey, nombre: nombreVisible(nombre) });
  }
  return [...vistos.values()];
}

async function anotarAtencionGrupo({ jid, autor, texto, puedeResponder = false }) {
  const equipos = equiposEnObservacion(jid);
  if (!equipos.length) return false;
  const rec = reconocerAtencion(texto, equipos);
  if (rec.tipo === 'ninguno') return false;
  if (rec.tipo === 'varios') {
    if (!puedeResponder) return false;
    responderGrupo(jid, 'Hay más de un equipo en observación con ese nombre. Indique el ZGRU.', autor);
    return true;
  }
  const rowKey = rec.rowKeys[0];
  const equipo = equipos.find((e) => e.rowKey === rowKey);
  const avisos = leerAvisos();
  const hasta = new Date(Date.now() + SILENCIO_MS).toISOString();
  let toco = false;
  for (const [clave, previo] of Object.entries(avisos.enviados || {})) {
    if (!clave.startsWith(`${jid}|${rowKey}|`)) continue;
    if (!previo || typeof previo !== 'object' || previo.abierto === false) continue;
    previo.silencioHasta = hasta;
    previo.huboRespuesta = true;
    previo.proximaRevision = null;
    toco = true;
  }
  if (!toco) return false;
  avisos.cola = (avisos.cola || []).filter((x) => !(x.jid === jid && x.rowKey === rowKey));
  guardarAvisos(avisos);
  const quien = String(autor || '').split('@')[0] || 'grupo';
  void registrarSeguimientoAlerta({
    rowKey,
    imei: String(rowKey).split('-').pop() || null,
    codigo: null,
    nombre: equipo?.nombre || rowKey,
    texto: notaDecision({
      now: new Date(),
      accion: 'silencio',
      motivo: `respuesta de ${quien}`,
      extra: `${String(texto || '').slice(0, 160)} Silencio hasta ${horaLimaCorta(new Date(hasta))}.`,
    }),
  }).catch((e) => console.warn('[wa-grupo] atencion', e.message));
  return true;
}

export async function atenderMencionGrupo({ msg, client, jid }) {
  const ahora = Date.now();
  for (const [clave, charla] of charlas) {
    const inicio = charla.desde || charla.ultimo;
    if (!dentroDeVentana(inicio, ahora, charlaMs())) charlas.delete(clave);
  }
  const autor = autorDe(msg);
  const textoPrevio = String(msg?.body || '').trim();
  if (esEcoPropio(textoPrevio) || !reservarTurno(jid, autor, textoPrevio)) return;
  if (textoPrevio) {
    void guardarMensajesDeVentana(jid, autor, textoPrevio).catch((e) => console.warn('[wa] ventana', e.message));
  }
  const mencionado = await mencionaAlBot(msg, client);
  if (mencionado && autor) {
    const previa = charlas.get(claveCharla(jid, autor));
    guardarCharla(jid, autor, previa?.opciones || [], { renovar: true });
  }
  const charla = charlaViva(jid, autor, ahora);
  if (!mencionado && textoPrevio) {
    const atendido = await anotarAtencionGrupo({
      jid,
      autor,
      texto: textoPrevio,
      puedeResponder: Boolean(charla),
    }).catch((e) => {
      console.warn('[wa-grupo] atencion', e.message);
      return false;
    });
    if (atendido) return;
  }
  if (autor) await recordarTelefonoAutor(client, autor);
  if (!mencionado && !charla) {
    const ids = idsMencionados(msg);
    if (ids.length || String(msg?.body || '').includes('@')) {
      console.warn('[wa] grupo sin respuesta', jid, autor || 'sin-autor', ids.join('|') || String(msg.body || '').slice(0, 80));
    }
    return;
  }
  const texto = String(msg?.body || '').trim();
  const orden = mencionado ? ordenAlerta(texto) : null;
  if (orden) {
    console.log('[wa] grupo orden alerta', jid, autor || 'sin-autor', orden.accion, orden.zgru || 'sin-zgru');
    await aplicarOrdenAlerta({ jid, autor, orden });
    return;
  }
  const decision = interpretarRespuesta(texto, charla?.opciones || []);
  if (decision.tipo === 'vacio') {
    if (mencionado && !charla) guardarCharla(jid, autor, []);
    return;
  }
  console.log('[wa] grupo responde', jid, autor || 'sin-autor');
  if (charla && decision.tipo === 'numero') {
    charla.ultimo = ahora;
    await enviarGraficaElegida(jid, autor, charla.opciones[decision.indice]);
    return;
  }
  const flota = await loadCurrentDispositivos().catch(() => []);
  const indice = indiceNombres();
  if (decision.tipo === 'pedido') {
    const guardadas = fichasAgregadas(flota, indice, jid);
    const fichas = unirFichas([charla?.opciones || [], guardadas]);
    if (!fichas.length) {
      const aviso = textoSinFichas(jid, flota);
      if (!aviso) return;
      responderGrupo(jid, aviso, autor);
      guardarCharla(jid, autor, []);
      return;
    }
    const exactos = decision.zgru ? exactosZgru(decision.zgru, fichas) : [];
    if (exactos.length === 1) {
      guardarCharla(jid, autor, exactos);
      await enviarGraficaElegida(jid, autor, exactos[0]);
      return;
    }
    const porCodigo = porCotizacion(decision.cotizaciones || [], fichas);
    if (porCodigo.length === 1 && exactos.length === 0) {
      guardarCharla(jid, autor, porCodigo);
      await enviarGraficaElegida(jid, autor, porCodigo[0]);
      return;
    }
    if (exactos.length > 1) {
      const lista = exactos.slice(0, 5).map((f, i) => lineaOpcion(f, i + 1)).join('\n');
      responderGrupo(
        jid,
        `${decision.zgru} está en más de un equipo:\n${lista}\n\nIndique el número del 1 al ${Math.min(exactos.length, 5)}.`,
        autor
      );
      guardarCharla(jid, autor, exactos.slice(0, 5));
      return;
    }
    if (porCodigo.length > 1) {
      const lista = porCodigo.map((f, i) => lineaOpcion(f, i + 1)).join('\n');
      responderGrupo(
        jid,
        `La cotización aparece en estos equipos:\n${lista}\n\nIndique el número del 1 al ${porCodigo.length}.`,
        autor
      );
      guardarCharla(jid, autor, porCodigo);
      return;
    }
    const parecidos = decision.zgru ? similaresZgru(decision.zgru, fichas) : [];
    if (parecidos.length) {
      const lista = parecidos.map((f, i) => lineaOpcion(f, i + 1)).join('\n');
      responderGrupo(
        jid,
        `No está *${decision.zgru}*. Tenemos estas opciones similares:\n${lista}\n\nIndique el número o el ZGRU.`,
        autor
      );
      guardarCharla(jid, autor, parecidos);
      return;
    }
    if (decision.zgru) {
      responderGrupo(
        jid,
        `No hay coincidencia aproximada de *${decision.zgru}*. Indique la cotización, el nombre u otro ZGRU.`,
        autor
      );
      guardarCharla(jid, autor, []);
      return;
    }
    const pedido = (decision.cotizaciones || []).join(', ');
    responderGrupo(
      jid,
      `No hay un equipo con la cotización ${pedido}. Indique la cotización, el nombre u otro ZGRU.`,
      autor
    );
    guardarCharla(jid, autor, []);
    return;
  }
  await abrirBusqueda(jid, autor, texto, flota, indice);
}

/**
 * Demo AVISO URGENTE: elige equipo del grupo, llama por API y manda gráfica/datos por DM.
 */
export async function demoAvisoUrgenteGrupo({
  jid,
  rowKey,
  mensaje = null,
  telefonosLlamada = null,
  telefonosDm = null,
  contactos = null,
  contactosLlamada = null,
  contactosDm = null,
  demoContactos = null,
  numeroRespaldo = null,
  duracionSeg = null,
  timbreSeg = null,
  enviarMensaje = null,
  soloLlamada = false,
  tipo = 'primera',
  numeroRecordatorio = 0,
} = {}) {
  const cfg = configDeGrupo(jid);
  if (!cfg || cfg.activo !== true) {
    const error = new Error('Elija un grupo de WhatsApp con alertas activas y guardado.');
    error.status = 400;
    throw error;
  }
  const clave = String(rowKey || '').trim();
  if (!clave) {
    const error = new Error('Seleccione un equipo del grupo.');
    error.status = 400;
    throw error;
  }
  const enGrupo =
    (cfg.rowKeys || []).includes(clave) || (cfg.alertasAutomaticas || []).includes(clave);
  if (!enGrupo) {
    const error = new Error('Ese equipo no está en el grupo seleccionado.');
    error.status = 400;
    throw error;
  }
  const flota = await loadCurrentDispositivos().catch(() => []);
  const porClave = new Map(flota.map((d) => [deviceRowKey(d), d]));
  const porImei = new Map(flota.filter((d) => d?.imei).map((d) => [String(d.imei), d]));
  const dispositivo = dispositivoGuardado(porClave, porImei, clave);
  if (!dispositivo) {
    const error = new Error('No hay telemetría actual de ese equipo en flota.');
    error.status = 404;
    throw error;
  }
  const indice = indiceNombres();
  const now = new Date();
  const condicion = condicionDe(dispositivo, now, indice);
  const kind = condicion?.kind || 'fuera_rango';
  const equipo = equipoParaGrafica(dispositivo, indice);
  const nombre = nombreVisible(equipo.nombre);
  const caja = cajaDe(dispositivo);
  const horas = condicion?.since ? horasEntre(condicion.since, now) : null;
  const sub = subgrupoDeEquipo(cfg, clave);
  const au = avisoUrgenteParaEquipo(cfg, clave);
  const mensajeDemo =
    String(mensaje || '').trim() ||
    mensajeUrgenteWebhook({
      nombre,
      kind,
      horas,
      tipo: tipo === 'recordatorio' ? 'recordatorio' : 'primera',
      numeroRecordatorio: Number(numeroRecordatorio) || 0,
    });
  return probarAvisoUrgenteCompleto({
    au,
    mensaje: mensajeDemo,
    telefonosLlamada,
    telefonosDm,
    contactos: contactos || contactosLlamada,
    contactosLlamada,
    contactosDm,
    demoContactos,
    numeroRespaldo,
    duracionSeg,
    timbreSeg,
    enviarMensaje,
    soloLlamada,
    equipo,
    nombre,
    kind,
    horas,
    caja,
    grupoNombre: cfg.nombre || '',
    jid: cfg.jid,
    imei: dispositivo.imei || null,
    rowKey: clave,
    codigo: dispositivo.codigo || null,
    tipo: tipo === 'recordatorio' ? 'recordatorio' : 'primera',
    numeroRecordatorio: Number(numeroRecordatorio) || 0,
  });
}

export function historialAvisoUrgenteApi(limit = 80) {
  return listarHistorialAvisoUrgente({ limit });
}
