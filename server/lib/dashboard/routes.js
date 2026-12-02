import express from 'express';
import { ensureDashboardSchema } from '../db.js';
import { getEnvios, getIncidentes } from '../alertEngine.js';
import { getUserByUsername, isSuperAdminUser } from '../usersRepository.js';
import { getDeviceNameByRowKey } from '../deviceNamesRepository.js';
import { deviceRowKey, MS_CICLO_ORIGEN, MS_ENTRE_ORIGENES } from '../telemetry.js';
import { dispositivoPermitido, imeisDuplicadosEn } from '../asignacionEquipo.js';
import {
  getPeriodAverages,
  getDailySeries,
  getLatestFleetSnapshot,
} from './repository.js';
import {
  computeFleetCounts,
  filterDispositivosForUser,
  captureDashboardSnapshotSafe,
} from './snapshot.js';
import { getSyncState, loadCurrentDispositivos } from './fleetStore.js';
import { listarEventosMonitoreo } from '../monitoreo/store.js';
import {
  lecturasDesde,
  lecturasEnVivo,
  lecturasRango,
  lecturasRecientes,
} from '../lecturas/recientes.js';
import { getLinkStatuses, getLinkProbeHistory } from './linkHealth.js';
import {
  listDevicesPendingReview,
  markDeviceReviewed,
} from './deviceRegistry.js';
import { listRecentLogins, getUserConnectionDetail } from './userActivity.js';
import { appendAuditEvent } from '../auditLogRepository.js';
import { resolveUserEffectiveImeis } from '../gruposEquiposRepository.js';
import { eventAtOnOrAfterAccess } from '../deviceAccessPeriod.js';
import {
  aplicarSobreFlota,
  borrarRegularizacion,
  crearRegularizacion,
  leerCamposRegularizacion,
  listarRegularizacion,
  validarMomentoRegularizacion,
} from '../regularizacion.js';
import {
  CAMPOS_ASIMILACION,
  FORMATOS_FECHA,
  borrarLote,
  commitAsimilacion,
  construirPlantillaBuffer,
  decodeUploadBase64,
  listarLotes,
  normalizarCamposSeleccion,
  parsearYValidarAsimilacion,
  puntosAsimilacion,
  timestampsOcupadosAsimilacion,
} from '../asimilacion/index.js';

function resolveAccessUser(req) {
  const username = String(req.headers['x-ztrack-user'] ?? '').trim();
  if (!username) return null;
  return getUserByUsername(username);
}

function isSuper(req, user) {
  return (
    req.headers['x-ztrack-super-user'] === 'true' ||
    user?.superUser === true
  );
}

function restrictedImeis(user) {
  const tokens = resolveUserEffectiveImeis(user);
  if (tokens == null) return null;
  return [
    ...new Set(
      tokens
        .map((token) => {
          const s = String(token ?? '').trim();
          const cut = s.lastIndexOf('|');
          return (cut >= 0 ? s.slice(cut + 1) : s).trim();
        })
        .filter((imei) => imei && imei !== 'all')
    ),
  ];
}

async function equipoVisible(req, codigo, imei) {
  const user = resolveAccessUser(req);
  if (isSuper(req, user)) return true;
  let dispositivos = [];
  try {
    dispositivos = await loadCurrentDispositivos();
  } catch {
    return false;
  }
  return filterDispositivosForUser(dispositivos, user).some(
    (d) =>
      String(d.imei) === String(imei) &&
      String(d.codigo).toUpperCase() === String(codigo).toUpperCase()
  );
}

function parametrosEquipo(origen) {
  const codigo = String(origen?.codigo ?? '').trim();
  const imei = String(origen?.imei ?? '').trim();
  if (!codigo || !imei) return null;
  return { codigo, imei };
}

function nombreDeEquipo(device) {
  const rowKey = device?.rowKey || deviceRowKey(device);
  return getDeviceNameByRowKey(rowKey) || null;
}

function weekStatusFromSeries(series, averages) {
  const cur = averages?.semana ?? null;
  if (!cur || cur.samples === 0) {
    return {
      label: 'Sin histórico aún',
      detalle: 'Los promedios semanales aparecerán cuando haya snapshots registrados.',
      tendencia: 'neutral',
      pct_online: 0,
      pct_en_rango: 0,
      delta_pct_online: null,
      delta_pct_en_rango: null,
    };
  }

  if (series && series.length >= 4) {
    const half = Math.floor(series.length / 2);
    const older = series.slice(0, half);
    const newer = series.slice(half);
    const avg = (arr, key) =>
      arr.length
        ? arr.reduce((s, x) => s + (Number(x[key]) || 0), 0) / arr.length
        : 0;
    const prevOnline = avg(older, 'pct_online');
    const newOnline = avg(newer, 'pct_online');
    const prevRango = avg(older, 'pct_en_rango');
    const newRango = avg(newer, 'pct_en_rango');
    const dOnline = Math.round((newOnline - prevOnline) * 10) / 10;
    const dRango = Math.round((newRango - prevRango) * 10) / 10;
    let tendencia = 'stable';
    if (dOnline >= 2 || dRango >= 2) tendencia = 'up';
    else if (dOnline <= -2 || dRango <= -2) tendencia = 'down';
    return {
      label:
        tendencia === 'up'
          ? 'Semana en mejora'
          : tendencia === 'down'
            ? 'Semana a vigilar'
            : 'Semana estable',
      detalle: `Promedio online ${cur.pct_online}% · en rango ${cur.pct_en_rango}%`,
      tendencia,
      pct_online: cur.pct_online,
      pct_en_rango: cur.pct_en_rango,
      delta_pct_online: dOnline,
      delta_pct_en_rango: dRango,
    };
  }

  return {
    label: 'Estatus semanal',
    detalle: `Promedio online ${cur.pct_online}% · en rango ${cur.pct_en_rango}%`,
    tendencia: 'neutral',
    pct_online: cur.pct_online,
    pct_en_rango: cur.pct_en_rango,
    delta_pct_online: null,
    delta_pct_en_rango: null,
  };
}

function buildUrgent(dispositivosVisibles, imeisFilter, limit = 5, accessUser = null) {
  const tokens =
    Array.isArray(imeisFilter) && imeisFilter.length > 0
      ? imeisFilter.map(String)
      : null;
  const duplicados = imeisDuplicadosEn(dispositivosVisibles);
  const permitido = (ev) =>
    !tokens || dispositivoPermitido({ imei: ev.imei, codigo: ev.codigo }, tokens, duplicados);

  const withinAccess = (imei, atIso) =>
    !accessUser || eventAtOnOrAfterAccess(accessUser, imei, atIso);

  const envios = getEnvios()
    .filter((e) => permitido(e))
    .filter((e) => withinAccess(e.imei, e.sentAt))
    .slice(0, limit)
    .map((e) => ({
      id: e.id,
      subject: e.subject,
      imei: e.imei,
      descripcionEquipo: e.descripcionEquipo,
      umbralHoras: e.umbralHoras,
      sentAt: e.sentAt,
      success: e.success,
      grupoNombre: e.grupoNombre,
    }));

  const alarmas = getIncidentes()
    .filter((i) => i.archivado !== true && i.estado === 'pendiente')
    .filter((i) => permitido(i))
    .filter((i) => withinAccess(i.imei, i.enviadoAt || i.createdAt || i.diaCalendario))
    .slice(0, limit)
    .map((i) => ({
      id: i.id,
      imei: i.imei,
      codigo: i.codigo,
      descripcionEquipo: i.descripcionEquipo,
      alertKind: i.alertKind ?? null,
      umbralHoras: i.umbralHoras ?? null,
      horasFueraRango: i.horasFueraRango ?? null,
      enviadoAt: i.enviadoAt,
      estado: i.estado,
      subject: i.subject ?? null,
    }));

  const conectados = dispositivosVisibles
    .filter((d) => String(d.estado_conexion).toLowerCase() === 'online')
    .filter((d) => withinAccess(d.imei, d.ultima_actualizacion))
    .slice(0, limit)
    .map((d) => {
      const nombre =
        nombreDeEquipo(d) ||
        d.ultimo_dato?.nombre_contenedor ||
        d.imei;
      return {
        imei: d.imei,
        codigo: d.codigo ?? null,
        rowKey: deviceRowKey(d),
        nombre,
        power_state_texto: d.power_state_texto,
        en_rango: d.en_rango,
        en_defrost: d.en_defrost,
        ultima_actualizacion: d.ultima_actualizacion,
      };
    });

  const fueraRango = dispositivosVisibles
    .filter(
      (d) =>
        String(d.estado_conexion).toLowerCase() === 'online' &&
        d.en_rango === false
    )
    .filter((d) => withinAccess(d.imei, d.ultima_actualizacion))
    .slice(0, limit)
    .map((d) => ({
      imei: d.imei,
      codigo: d.codigo ?? null,
      rowKey: deviceRowKey(d),
      nombre: nombreDeEquipo(d) || d.imei,
      en_rango: false,
      ultima_actualizacion: d.ultima_actualizacion,
    }));

  return { envios, alarmas, conectados, fueraRango };
}

/** Equipos fuera de línea (offline/wait) con más minutos sin dato, descendente. */
function buildLongestOffline(dispositivosVisibles, limit = 5) {
  return dispositivosVisibles
    .filter((d) => {
      const s = String(d.estado_conexion ?? '').toLowerCase();
      return s === 'offline' || s === 'wait';
    })
    .map((d) => {
      const minutos =
        d.minutos_desde_ultimo_dato != null &&
        Number.isFinite(Number(d.minutos_desde_ultimo_dato))
          ? Number(d.minutos_desde_ultimo_dato)
          : null;
      return {
        imei: d.imei,
        codigo: d.codigo ?? null,
        rowKey: deviceRowKey(d),
        nombre:
          nombreDeEquipo(d) ||
          d.ultimo_dato?.nombre_contenedor ||
          d.imei,
        estado_conexion: String(d.estado_conexion ?? 'offline').toLowerCase(),
        minutos_desde_ultimo_dato: minutos,
        ultima_actualizacion: d.ultima_actualizacion ?? null,
      };
    })
    .sort((a, b) => {
      const ma = a.minutos_desde_ultimo_dato;
      const mb = b.minutos_desde_ultimo_dato;
      if (ma == null && mb == null) return 0;
      if (ma == null) return 1;
      if (mb == null) return -1;
      return mb - ma;
    })
    .slice(0, limit);
}

function emptyLive() {
  return {
    total: 0,
    online: 0,
    wait: 0,
    offline: 0,
    power_on: 0,
    power_off: 0,
    en_defrost: 0,
    en_rango: 0,
    fuera_rango: 0,
    apagado: 0,
    indeterminado: 0,
    pct_online: 0,
    pct_en_rango: null,
    by_codigo: {},
    captured_at: new Date().toISOString(),
  };
}

export function createDashboardRouter() {
  const router = express.Router();

  router.get('/health', async (_req, res) => {
    try {
      await ensureDashboardSchema();
      res.json({ ok: true });
    } catch (e) {
      res.status(503).json({ ok: false, error: e.message });
    }
  });

  router.post('/snapshot', async (req, res) => {
    if (req.headers['x-ztrack-super-user'] !== 'true') {
      return res.status(403).json({ ok: false, error: 'Solo el superadmin puede sincronizar' });
    }
    try {
      await ensureDashboardSchema();
      const data = await captureDashboardSnapshotSafe({ trigger: 'manual' });
      if (data?.skipped === 'busy') {
        return res.status(409).json({
          ok: false,
          error: 'Ya hay una sincronización en curso',
        });
      }
      res.json({ ok: true, data });
    } catch (e) {
      res.status(500).json({ ok: false, error: e.message });
    }
  });

  router.get('/sync', async (req, res) => {
    try {
      const user = resolveAccessUser(req);
      if (!isSuper(req, user)) {
        return res.status(403).json({ ok: false, error: 'Solo superusuario' });
      }
      await ensureDashboardSchema();
      const [state, counts, links] = await Promise.all([
        getSyncState(),
        loadCurrentDispositivos().then((list) => {
          const ausentes = list.filter((d) => d.ausente_api === true).length;
          return { total: list.length, presentes: list.length - ausentes, ausentes };
        }),
        getLinkStatuses(),
      ]);
      const intervalMs = MS_CICLO_ORIGEN;
      const origenMs = MS_ENTRE_ORIGENES;
      res.json({
        ok: true,
        data: { state, counts, links, intervalMs, origenMs },
      });
    } catch (e) {
      res.status(500).json({ ok: false, error: e.message });
    }
  });

  router.get('/monitoreo/eventos', async (req, res) => {
    try {
      const user = resolveAccessUser(req);
      if (!isSuper(req, user)) {
        return res.status(403).json({ ok: false, error: 'Solo superusuario' });
      }
      const data = await listarEventosMonitoreo({
        tipo: req.query.tipo,
        q: req.query.q,
        desde: req.query.desde,
        hasta: req.query.hasta,
        limite: req.query.limite,
      });
      res.json({ ok: true, data });
    } catch (e) {
      res.status(500).json({ ok: false, error: e.message });
    }
  });

  router.get('/fleet', async (req, res) => {
    try {
      await ensureDashboardSchema();
      const user = resolveAccessUser(req);
      let dispositivos = [];
      let telemetryError = null;
      try {
        dispositivos = await aplicarSobreFlota(await loadCurrentDispositivos());
      } catch (e) {
        telemetryError = e.message;
      }
      const visibles = filterDispositivosForUser(dispositivos, user);
      if (!telemetryError && visibles.length === 0) {
        telemetryError =
          'La flota todavía no está en base. El sistema consulta un origen por minuto.';
      }
      const sync = await getSyncState().catch(() => null);
      res.json({
        ok: true,
        data: {
          dispositivos: visibles,
          zona_horaria: 'GMT-5',
          captured_at: sync?.finishedAt ?? null,
          syncedAt: sync?.finishedAt ?? null,
          telemetryError,
        },
      });
    } catch (e) {
      res.status(500).json({ ok: false, error: e.message });
    }
  });

  async function conEquipo(req, res, origen, fn) {
    const params = parametrosEquipo(origen);
    if (!params) {
      res.status(400).json({ ok: false, error: 'Falta codigo o imei' });
      return;
    }
    if (!(await equipoVisible(req, params.codigo, params.imei))) {
      res.status(403).json({ ok: false, error: 'Sin acceso a ese equipo' });
      return;
    }
    try {
      const data = await fn(params);
      res.json({ ok: true, ...data });
    } catch (e) {
      res.status(e.status || 500).json({ ok: false, error: e.message });
    }
  }

  router.get('/lecturas/recientes', async (req, res) => {
    await conEquipo(req, res, req.query, (params) => lecturasRecientes(params));
  });

  router.get('/lecturas/desde', async (req, res) => {
    await conEquipo(req, res, req.query, (params) =>
      lecturasDesde({ ...params, after: req.query.after })
    );
  });

  router.get('/lecturas/rango', async (req, res) => {
    await conEquipo(req, res, req.query, (params) =>
      lecturasRango({ ...params, desde: req.query.desde, hasta: req.query.hasta })
    );
  });

  router.post('/lecturas/en-vivo', async (req, res) => {
    await conEquipo(req, res, req.body ?? {}, (params) =>
      lecturasEnVivo({ ...params, after: req.body?.after })
    );
  });

  function superadminDe(req, res) {
    const user = resolveAccessUser(req);
    if (!user || !isSuperAdminUser(user)) {
      res.status(403).json({ ok: false, error: 'Solo el superadmin regulariza un equipo' });
      return null;
    }
    return user;
  }

  router.get('/regularizacion', async (req, res) => {
    await conEquipo(req, res, req.query, async (params) => {
      const puntos = await listarRegularizacion(`${params.codigo}-${params.imei}`);
      return { puntos };
    });
  });

  router.post('/regularizacion', async (req, res) => {
    const actor = superadminDe(req, res);
    if (!actor) return;
    const codigo = String(req.body?.codigo ?? '').trim();
    const imei = String(req.body?.imei ?? '').trim();
    if (!codigo || !imei) {
      return res.status(400).json({ ok: false, error: 'Falta codigo o imei' });
    }
    try {
      const flota = await loadCurrentDispositivos();
      const dispositivo = flota.find(
        (d) =>
          String(d.imei) === imei &&
          String(d.codigo ?? '').toUpperCase() === codigo.toUpperCase()
      );
      if (!dispositivo) {
        return res.status(404).json({ ok: false, error: 'Equipo no encontrado' });
      }
      if (String(dispositivo.estado_conexion).toLowerCase() === 'online') {
        return res.status(409).json({
          ok: false,
          error: 'El equipo está online. La regularización es solo mientras no hay conexión.',
        });
      }
      const { payload, errores } = leerCamposRegularizacion(req.body ?? {});
      if (errores.length) {
        return res.status(400).json({ ok: false, error: errores[0] });
      }
      const lecturaAt = req.body?.lectura_at || new Date().toISOString();
      const fechaError = validarMomentoRegularizacion(lecturaAt);
      if (fechaError) return res.status(400).json({ ok: false, error: fechaError });
      const punto = await crearRegularizacion({
        codigo: dispositivo.codigo,
        imei: dispositivo.imei,
        lecturaAt,
        payload,
        nota: req.body?.nota,
        actor: actor.username,
      });
      appendAuditEvent({
        actorUsername: actor.username,
        actorId: actor.id,
        action: 'device.regularizacion',
        module: 'listado',
        summary: `Regularizó ${dispositivo.codigo} ${dispositivo.imei}`,
        detail: { imei: dispositivo.imei, codigo: dispositivo.codigo, lectura_at: punto.lectura_at },
      });
      res.json({ ok: true, punto });
    } catch (e) {
      res.status(500).json({ ok: false, error: e.message });
    }
  });

  router.delete('/regularizacion/:id', async (req, res) => {
    const actor = superadminDe(req, res);
    if (!actor) return;
    try {
      const borrado = await borrarRegularizacion(String(req.params.id || ''));
      if (!borrado) return res.status(404).json({ ok: false, error: 'No está esa regularización' });
      appendAuditEvent({
        actorUsername: actor.username,
        actorId: actor.id,
        action: 'device.regularizacion.quitar',
        module: 'listado',
        summary: `Quitó la regularización de ${borrado.codigo} ${borrado.imei}`,
        detail: { id: borrado.id, imei: borrado.imei, codigo: borrado.codigo },
      });
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({ ok: false, error: e.message });
    }
  });

  function superadminAsimilacion(req, res) {
    const user = resolveAccessUser(req);
    if (!user || !isSuperAdminUser(user)) {
      res.status(403).json({ ok: false, error: 'Solo el superadmin asimila datalogger' });
      return null;
    }
    return user;
  }

  router.get('/asimilacion/meta', (_req, res) => {
    res.json({
      ok: true,
      data: {
        campos: CAMPOS_ASIMILACION,
        formatosFecha: FORMATOS_FECHA,
        zona: 'GMT-5',
        maxFilas: 100000,
      },
    });
  });

  router.post('/asimilacion/plantilla', async (req, res) => {
    const actor = superadminAsimilacion(req, res);
    if (!actor) return;
    try {
      const campos = normalizarCamposSeleccion(req.body?.campos);
      const formatoFecha = String(req.body?.formatoFecha || 'YYYY-MM-DD HH:mm:ss');
      const buf = construirPlantillaBuffer(campos, formatoFecha);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="plantilla_asimilacion_datalogger.xlsx"'
      );
      res.send(buf);
    } catch (e) {
      res.status(400).json({ ok: false, error: e.message });
    }
  });

  router.get('/asimilacion/lotes', async (req, res) => {
    const actor = superadminAsimilacion(req, res);
    if (!actor) return;
    await conEquipo(req, res, req.query, async (params) => {
      const lotes = await listarLotes(`${params.codigo}-${params.imei}`);
      return { lotes };
    });
  });

  router.get('/asimilacion/lecturas', async (req, res) => {
    await conEquipo(req, res, req.query, async (params) => {
      const desde = req.query.desde ? new Date(String(req.query.desde)) : new Date(0);
      const hasta = req.query.hasta ? new Date(String(req.query.hasta)) : new Date();
      if (Number.isNaN(desde.getTime()) || Number.isNaN(hasta.getTime())) {
        const err = new Error('Rango de fechas inválido');
        err.status = 400;
        throw err;
      }
      const puntos = await puntosAsimilacion(
        `${params.codigo}-${params.imei}`,
        desde,
        hasta
      );
      return { puntos };
    });
  });

  router.post('/asimilacion/preview', async (req, res) => {
    const actor = superadminAsimilacion(req, res);
    if (!actor) return;
    try {
      const codigo = String(req.body?.codigo ?? '').trim();
      const imei = String(req.body?.imei ?? '').trim();
      if (!codigo || !imei) {
        return res.status(400).json({ ok: false, error: 'Falta codigo o imei' });
      }
      const campos = normalizarCamposSeleccion(req.body?.campos);
      const formatoFecha = String(req.body?.formatoFecha || 'YYYY-MM-DD HH:mm:ss');
      const buffer = decodeUploadBase64(req.body?.fileBase64);
      const rowKey = `${codigo}-${imei}`;

      // Ocupados = asimilaciones previas (API gana al mostrar; aquí evitamos duplicar DB)
      let ocupadosMs = new Set();
      try {
        const parsedTmp = parsearYValidarAsimilacion({
          buffer,
          campos,
          formatoFecha,
          ocupadosMs: new Set(),
        });
        if (parsedTmp.rango_desde && parsedTmp.rango_hasta) {
          ocupadosMs = await timestampsOcupadosAsimilacion(
            rowKey,
            parsedTmp.rango_desde,
            parsedTmp.rango_hasta
          );
        }
      } catch {
        ocupadosMs = new Set();
      }

      const result = parsearYValidarAsimilacion({
        buffer,
        campos,
        formatoFecha,
        ocupadosMs,
      });
      appendAuditEvent({
        actorUsername: actor.username,
        actorId: actor.id,
        action: 'device.asimilacion.preview',
        module: 'administracion',
        summary: `Preview asimilación ${codigo} ${imei}: ${result.filasOk} ok`,
        detail: {
          imei,
          codigo,
          filasOk: result.filasOk,
          rango_desde: result.rango_desde,
          rango_hasta: result.rango_hasta,
        },
      });
      res.json({
        ok: true,
        data: {
          campos: result.campos,
          formatoFecha: result.formatoFecha,
          filasLeidas: result.filasLeidas,
          filasOk: result.filasOk,
          filasError: result.filasError,
          filasOmitidas: result.filasOmitidas,
          rango_desde: result.rango_desde,
          rango_hasta: result.rango_hasta,
          erroresMuestra: result.erroresMuestra,
          // No devolver todos los puntos en preview (peso); commit re-parsea
        },
      });
    } catch (e) {
      res.status(400).json({ ok: false, error: e.message });
    }
  });

  router.post('/asimilacion/commit', async (req, res) => {
    const actor = superadminAsimilacion(req, res);
    if (!actor) return;
    try {
      const codigo = String(req.body?.codigo ?? '').trim();
      const imei = String(req.body?.imei ?? '').trim();
      if (!codigo || !imei) {
        return res.status(400).json({ ok: false, error: 'Falta codigo o imei' });
      }
      const flota = await loadCurrentDispositivos();
      const dispositivo = flota.find(
        (d) =>
          String(d.imei) === imei &&
          String(d.codigo ?? '').toUpperCase() === codigo.toUpperCase()
      );
      if (!dispositivo) {
        return res.status(404).json({ ok: false, error: 'Equipo no encontrado en flota' });
      }
      const campos = normalizarCamposSeleccion(req.body?.campos);
      const formatoFecha = String(req.body?.formatoFecha || 'YYYY-MM-DD HH:mm:ss');
      const buffer = decodeUploadBase64(req.body?.fileBase64);
      const rowKey = `${dispositivo.codigo}-${dispositivo.imei}`;

      let ocupadosMs = new Set();
      const firstPass = parsearYValidarAsimilacion({
        buffer,
        campos,
        formatoFecha,
        ocupadosMs: new Set(),
      });
      if (firstPass.rango_desde && firstPass.rango_hasta) {
        ocupadosMs = await timestampsOcupadosAsimilacion(
          rowKey,
          firstPass.rango_desde,
          firstPass.rango_hasta
        );
      }
      const result = parsearYValidarAsimilacion({
        buffer,
        campos,
        formatoFecha,
        ocupadosMs,
      });
      if (!result.puntos.length) {
        return res.status(400).json({
          ok: false,
          error: 'No hay filas válidas para asimilar',
          data: {
            filasOk: 0,
            filasOmitidas: result.filasOmitidas,
            filasError: result.filasError,
            erroresMuestra: result.erroresMuestra,
          },
        });
      }
      const lote = await commitAsimilacion({
        codigo: dispositivo.codigo,
        imei: dispositivo.imei,
        actor: actor.username,
        campos: result.campos,
        formatoFecha,
        puntos: result.puntos,
        filasError: result.filasError,
        filasOmitidas: result.filasOmitidas,
        nota: req.body?.nota ? String(req.body.nota).slice(0, 500) : null,
      });
      appendAuditEvent({
        actorUsername: actor.username,
        actorId: actor.id,
        action: 'device.asimilacion.commit',
        module: 'administracion',
        summary: `Asimiló ${lote.filas_ok} puntos en ${dispositivo.codigo} ${dispositivo.imei}`,
        detail: {
          loteId: lote.id,
          imei: dispositivo.imei,
          codigo: dispositivo.codigo,
          rango_desde: lote.rango_desde,
          rango_hasta: lote.rango_hasta,
        },
      });
      res.json({ ok: true, data: lote });
    } catch (e) {
      res.status(400).json({ ok: false, error: e.message });
    }
  });

  router.delete('/asimilacion/lotes/:id', async (req, res) => {
    const actor = superadminAsimilacion(req, res);
    if (!actor) return;
    try {
      const borrado = await borrarLote(String(req.params.id || ''));
      if (!borrado) {
        return res.status(404).json({ ok: false, error: 'Lote no encontrado' });
      }
      appendAuditEvent({
        actorUsername: actor.username,
        actorId: actor.id,
        action: 'device.asimilacion.borrar',
        module: 'administracion',
        summary: `Borró lote asimilación ${borrado.codigo} ${borrado.imei}`,
        detail: { id: borrado.id, imei: borrado.imei, codigo: borrado.codigo },
      });
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({ ok: false, error: e.message });
    }
  });

  router.post('/devices/:rowKey/review', async (req, res) => {
    try {
      const user = resolveAccessUser(req);
      if (!isSuper(req, user)) {
        return res.status(403).json({ ok: false, error: 'Solo superusuario' });
      }
      await ensureDashboardSchema();
      const status = String(req.body?.status ?? 'revisado');
      const data = await markDeviceReviewed(req.params.rowKey, {
        status,
        by: user?.username ?? 'admin',
      });
      if (!data) {
        return res.status(404).json({ ok: false, error: 'Equipo no encontrado' });
      }
      try {
        appendAuditEvent({
          actorUsername: user?.username ?? 'admin',
          actorId: user?.id,
          action: 'dashboard.device_review',
          module: 'dashboard',
          summary: `Marcó revisión ${status} en ${req.params.rowKey}`,
          targetId: req.params.rowKey,
          detail: { status },
        });
      } catch {
        // no bloquear
      }
      res.json({ ok: true, data });
    } catch (e) {
      res.status(500).json({ ok: false, error: e.message });
    }
  });

  router.get('/overview', async (req, res) => {
    try {
      await ensureDashboardSchema();
      const user = resolveAccessUser(req);
      const imeis = restrictedImeis(user);
      const superUser = isSuper(req, user);

      let dispositivos = [];
      let telemetryError = null;
      let sync = null;
      try {
        dispositivos = await aplicarSobreFlota(await loadCurrentDispositivos());
        sync = await getSyncState();
        if (dispositivos.length === 0) {
          telemetryError =
            'La flota todavía no está en base. El sistema consulta un origen por minuto.';
          if (sync == null) {
            void captureDashboardSnapshotSafe({ trigger: 'boot' });
          }
        }
      } catch (e) {
        telemetryError = e.message;
      }

      const visibles = filterDispositivosForUser(dispositivos, user);
      const { fleet: liveCounts } =
        visibles.length > 0
          ? computeFleetCounts(visibles)
          : { fleet: emptyLive() };

      const [
        averages,
        weekSeries,
        prevWeekSeries,
        linkStatuses,
        linkProbes,
        pendingReview,
        recentLogins,
        latest,
      ] = await Promise.all([
        getPeriodAverages({ imeis }),
        getDailySeries({ days: 7, imeis }),
        getDailySeries({ days: 14, imeis }),
        getLinkStatuses(),
        getLinkProbeHistory({ hours: 3 }),
        superUser ? listDevicesPendingReview({ limit: 5 }) : Promise.resolve([]),
        superUser ? listRecentLogins({ limit: 8 }) : Promise.resolve([]),
        imeis ? Promise.resolve(null) : getLatestFleetSnapshot(),
      ]);

      const weekStatus = weekStatusFromSeries(prevWeekSeries, averages);
      const urgent = buildUrgent(visibles, imeis, 5, superUser ? null : user);
      const longestOffline = buildLongestOffline(visibles, 5);

      const linksDown = linkStatuses.filter((l) => !l.ok);
      const linkAlert =
        superUser && linksDown.length > 0
          ? {
              active: true,
              message: `Sin conexión en ${linksDown.map((l) => l.codigo).join(', ')}. Se muestra el último estatus OK guardado.`,
              codigos: linksDown.map((l) => l.codigo),
            }
          : { active: false, message: null, codigos: [] };

      res.json({
        ok: true,
        data: {
          live: {
            total: liveCounts.total,
            online: liveCounts.online,
            wait: liveCounts.wait,
            offline: liveCounts.offline,
            power_on: liveCounts.power_on,
            power_off: liveCounts.power_off,
            en_defrost: liveCounts.en_defrost,
            en_rango: liveCounts.en_rango,
            fuera_rango: liveCounts.fuera_rango,
            apagado: liveCounts.apagado,
            indeterminado: liveCounts.indeterminado,
            pct_online: liveCounts.pct_online,
            pct_en_rango: liveCounts.pct_en_rango,
            by_codigo: liveCounts.by_codigo,
            captured_at: liveCounts.captured_at,
          },
          averages,
          weekSeries,
          weekStatus,
          latestSnapshotAt: latest?.captured_at ?? sync?.finishedAt ?? null,
          syncedAt: sync?.finishedAt ?? null,
          telemetryError,
          urgent,
          links: {
            current: linkStatuses,
            liveCheck: Array.isArray(sync?.detail?.links) ? sync.detail.links : [],
            probes3h: linkProbes,
            alert: linkAlert,
          },
          devices: {
            pendingReview: superUser ? pendingReview : [],
            /** @deprecated alias — usar longestOffline */
            recentlyRegistered: longestOffline,
            longestOffline,
          },
          /** Flota completa ya cargada para hidratar listado sin reconsultar. */
          fleet: {
            dispositivos: visibles,
            zona_horaria: 'GMT-5',
            captured_at: liveCounts.captured_at ?? new Date().toISOString(),
          },
          users: {
            recentLogins: superUser ? recentLogins : [],
          },
        },
      });
    } catch (e) {
      res.status(500).json({ ok: false, error: e.message });
    }
  });

  router.get('/history', async (req, res) => {
    try {
      await ensureDashboardSchema();
      const user = resolveAccessUser(req);
      const imeis = restrictedImeis(user);
      const days = Math.min(Math.max(Number(req.query.days ?? 7) || 7, 1), 90);
      const series = await getDailySeries({ days, imeis });
      const averages = await getPeriodAverages({ imeis });
      res.json({ ok: true, data: { series, averages } });
    } catch (e) {
      res.status(500).json({ ok: false, error: e.message });
    }
  });

  /** Historial de accesos y acciones de un usuario (solo super). */
  router.get('/users/:username/activity', async (req, res) => {
    try {
      await ensureDashboardSchema();
      const user = resolveAccessUser(req);
      if (!isSuper(req, user)) {
        return res.status(403).json({ ok: false, error: 'Solo superusuario' });
      }
      const username = String(req.params.username ?? '').trim();
      if (!username) {
        return res.status(400).json({ ok: false, error: 'username requerido' });
      }
      const limit = Math.min(Math.max(Number(req.query.limit ?? 80) || 80, 1), 200);
      const detail = await getUserConnectionDetail(username, { limit });
      res.json({ ok: true, data: detail });
    } catch (e) {
      res.status(500).json({ ok: false, error: e.message });
    }
  });

  return router;
}
