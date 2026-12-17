import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchBuscarDatosOficiales } from '../api/datosOficiales';
import { fetchRegularizacion } from '../api/regularizacion';
import { fetchLecturasAsimilacion } from '../api/asimilacion';
import {
  claveLectura,
  fetchLecturasEnVivo,
  fetchLecturasRango,
  fetchLecturasRecientes,
  fusionarLecturas,
} from '../api/lecturasLocales';
import { parseTelemetryTimestampClient } from '../lib/telemetryTimezone';
import { puntosAlertaGrafica, tramosSombra } from '../lib/sombraGrafica';
import { fetchDeviceAlertConfigMap } from '../modules/correo/correoServerApi';
import type { DeviceAlertConfig } from '../modules/correo/types';
import type {
  BuscarDatosOficialesResponse,
  DatoOficialHistorial,
  DispositivoOrigenCodigo,
} from '../types';
import { Button } from './ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Input } from './ui/input';
import { Label } from './ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './ui/table';
import { cn } from './ui/utils';
import { ReporteInternoModal } from './ReporteInternoModal';
import { ReporteCaModal } from './ReporteCaModal';
import {
  ordenarTablaDesc,
  filtrarDatosPorRangoMs,
  datosCubrenRangoMs,
  claveFilaHistorial,
  tendenciaEnTablaDesc,
} from '../lib/historialOficial';
import type { HistorialExportRango } from '../lib/exportHistorial';
import {
  exportHistorialCsv,
  exportHistorialPdf,
  exportHistorialXlsx,
  exportHistorialJson,
} from '../lib/exportHistorial';
import {
  dateToDatetimeLocalInTz,
  formatDateInTz,
  formatDateTimeInTz,
  parseDatetimeLocalInTz,
  rangoUltimasHorasInTz,
  resolveDisplayTimeZone,
} from '../lib/telemetryTimezone';
import { normalizeTemperaturaUnidad } from '../lib/temperatureUnit';
import { TempConTendencia } from './TempConTendencia';
import { useAuth } from '../AuthContext';
import { useLocale, useT } from '../i18n';
import {
  historialFieldLabel,
  historialPresetLabel,
} from '../modules/historialVista/fieldLabels';
import { postAuditEvent, clampRangeToAccess, userAccessFromForImei } from '../modules/usuario';
import { AUDIT_ACTIONS } from '../modules/usuario/auditActions';
import {
  celdaVistaHistorial,
  datosAGraficaDinamica,
  defaultHistorialVistaPrefs,
  fetchHistorialVistaPrefs,
  fieldDefForTableKey,
  readVistaPrefsLocal,
  resolveTableColumnKeys,
  saveHistorialVistaPrefs,
  seriesFromChartKeys,
  tableColumnHeader,
  type HistorialVistaPrefs,
} from '../modules/historialVista';
import { toast } from 'sonner';
import { HistorialReeferChart } from './HistorialReeferChart';
import { OsoEspera } from './OsoEspera';
import { HistorialVistaConfigDialog } from './HistorialVistaConfigDialog';
import {
  RefreshCw,
  FileSpreadsheet,
  FileText,
  FileType2,
  Search,
  ChevronLeft,
  ChevronRight,
  FileBarChart2,
  Braces,
  FlaskConical,
  Settings2,
  Radio,
} from 'lucide-react';

const HORAS_DEFECTO = 12;
const PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const;

export type HistorialFocusRango = {
  token: number;
  desdeIso: string;
  hastaIso: string;
};

interface Props {
  imei: string;
  codigo: DispositivoOrigenCodigo;
  nombreContenedor: string;
  embedded?: boolean;
  /** @deprecated Se muestran gráfica y tabla juntas. */
  defaultTab?: 'datos' | 'grafica';
  focusRango?: HistorialFocusRango | null;
  sectionId?: string;
  /** zona_horaria del listado (ej. GMT-4 / GMT-5). */
  zonaHoraria?: string | null;
  /** Muestra oficial más reciente, para corregir un power_state falso. */
  onMuestraReciente?: (row: DatoOficialHistorial | null) => void;
  /** Sube cuando el superadmin guarda una regularización. */
  recargaLecturas?: number;
}

export function HistorialOficialDetalle({
  imei,
  codigo,
  nombreContenedor,
  embedded = false,
  focusRango = null,
  sectionId = 'historial-oficial',
  zonaHoraria = null,
  onMuestraReciente,
  recargaLecturas = 0,
}: Props) {
  const t = useT();
  const { intlLocale, locale } = useLocale();
  const { user } = useAuth();
  const esSuperUser = user?.superUser === true;
  const tempUnidad = normalizeTemperaturaUnidad(user?.temperaturaUnidad);
  const accessFrom = userAccessFromForImei(user, imei);
  const [accessNotice, setAccessNotice] = useState<string | null>(null);
  const displayTz = useMemo(
    () => resolveDisplayTimeZone(zonaHoraria),
    [zonaHoraria]
  );

  const [reporteInternoOpen, setReporteInternoOpen] = useState(false);
  const [reporteCaOpen, setReporteCaOpen] = useState(false);
  const initRango = rangoUltimasHorasInTz(HORAS_DEFECTO, displayTz);
  const [desdeStr, setDesdeStr] = useState(initRango.desde);
  const [hastaStr, setHastaStr] = useState(initRango.hasta);

  /** Última respuesta completa de la API (caché local). */
  const [respuesta, setRespuesta] = useState<BuscarDatosOficialesResponse | null>(
    null
  );
  const [puntosManuales, setPuntosManuales] = useState<DatoOficialHistorial[]>([]);
  const [puntosAsimilados, setPuntosAsimilados] = useState<DatoOficialHistorial[]>(
    []
  );
  useEffect(() => {
    if (!onMuestraReciente) return;
    const datos = respuesta?.data?.datos ?? [];
    let best: DatoOficialHistorial | null = null;
    let bestTs = -Infinity;
    for (const row of datos) {
      const ts = parseTelemetryTimestampClient(row.created_at ?? row.fecha ?? null);
      if (Number.isNaN(ts) || ts < bestTs) continue;
      bestTs = ts;
      best = row;
    }
    onMuestraReciente(best);
  }, [respuesta, onMuestraReciente]);
  /** Si hay foco/filtro sobre un subrango ya cargado, no se vuelve a pedir. */
  const [filtroVistaMs, setFiltroVistaMs] = useState<{
    desde: number;
    hasta: number;
  } | null>(null);
  const [cargando, setCargando] = useState(true);
  const [osoLecturas, setOsoLecturas] = useState(true);
  const osoDesdeRef = useRef(Date.now());
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(25);
  const [exportError, setExportError] = useState<string | null>(null);
  const [vistaPrefs, setVistaPrefs] = useState<HistorialVistaPrefs>(() => {
    const u = user?.username;
    if (u) {
      return readVistaPrefsLocal(u, imei) ?? defaultHistorialVistaPrefs();
    }
    return defaultHistorialVistaPrefs();
  });
  const [configOpen, setConfigOpen] = useState(false);
  const [configSaving, setConfigSaving] = useState(false);
  const respuestaRef = useRef(respuesta);
  respuestaRef.current = respuesta;
  const [enVivoCargando, setEnVivoCargando] = useState(false);
  const [marcarRango, setMarcarRango] = useState(true);
  const [cfgAlerta, setCfgAlerta] = useState<DeviceAlertConfig | null>(null);
  const [nuevasClaves, setNuevasClaves] = useState<Set<string>>(() => new Set());
  const seguimientoRef = useRef(true);
  const cursorRef = useRef<string | null>(null);
  const ultimoAvisoRef = useRef(0);
  const resalteTimer = useRef<number | null>(null);

  const recortarAcceso = useCallback(
    (datos: DatoOficialHistorial[]) => {
      if (!accessFrom) return datos;
      const limite = parseTelemetryTimestampClient(accessFrom);
      if (Number.isNaN(limite)) return datos;
      return datos.filter((row) => {
        const ts = parseTelemetryTimestampClient(row.created_at ?? row.fecha ?? null);
        return !Number.isNaN(ts) && ts >= limite;
      });
    },
    [accessFrom]
  );

  const aplicarVentana = useCallback(
    (
      datos: DatoOficialHistorial[],
      desdeIso: string | null,
      hastaIso: string | null,
      ultima: string | null,
      opts?: { seguir?: boolean; ajustarFechas?: boolean; marcarRango?: boolean }
    ) => {
      const recortados = recortarAcceso(datos);
      setRespuesta({
        code: 200,
        message: 'ok',
        data: {
          imei,
          fecha_inicial: desdeIso ?? '',
          fecha_final: hastaIso ?? '',
          total_datos: recortados.length,
          datos: recortados,
        },
      });
      setFiltroVistaMs(null);
      setError(null);
      if (opts?.ajustarFechas !== false) {
        if (desdeIso) {
          const desde = new Date(desdeIso);
          if (!Number.isNaN(desde.getTime())) {
            setDesdeStr(dateToDatetimeLocalInTz(desde, displayTz.iana));
          }
        }
        if (hastaIso) {
          const hasta = new Date(hastaIso);
          if (!Number.isNaN(hasta.getTime())) {
            setHastaStr(dateToDatetimeLocalInTz(hasta, displayTz.iana));
          }
        }
      }
      cursorRef.current = ultima ?? hastaIso;
      seguimientoRef.current = opts?.seguir !== false;
      setMarcarRango(opts?.marcarRango ?? opts?.seguir !== false);
      setPage(1);
    },
    [imei, displayTz.iana, recortarAcceso]
  );

  const incorporar = useCallback(
    (nuevos: DatoOficialHistorial[], opts?: { irAlInicio?: boolean }) => {
      const actuales = respuestaRef.current?.data.datos ?? [];
      const { datos, añadidos, reemplazos } = fusionarLecturas(actuales, recortarAcceso(nuevos));
      const ultimo = datos[datos.length - 1];
      const hastaIso = ultimo?.created_at ?? ultimo?.fecha ?? cursorRef.current;
      if (añadidos.length === 0 && reemplazos.length === 0) {
        return { nuevos: 0, actualizo: false, ultima: hastaIso };
      }
      setRespuesta({
        code: 200,
        message: 'ok',
        data: {
          imei,
          fecha_inicial: respuestaRef.current?.data.fecha_inicial ?? '',
          fecha_final: hastaIso ?? '',
          total_datos: datos.length,
          datos,
        },
      });
      if (hastaIso) {
        cursorRef.current = hastaIso;
        const hasta = new Date(hastaIso);
        if (!Number.isNaN(hasta.getTime())) {
          setHastaStr(dateToDatetimeLocalInTz(hasta, displayTz.iana));
        }
      }
      if (opts?.irAlInicio && añadidos.length > 0) setPage(1);
      setNuevasClaves(new Set([...añadidos, ...reemplazos]));
      if (resalteTimer.current != null) window.clearTimeout(resalteTimer.current);
      resalteTimer.current = window.setTimeout(() => setNuevasClaves(new Set()), 2500);
      return { nuevos: añadidos.length, actualizo: reemplazos.length > 0, ultima: hastaIso };
    },
    [imei, displayTz.iana, recortarAcceso]
  );

  useEffect(() => {
    let cancelled = false;
    const username = user?.username;
    if (!username) {
      setVistaPrefs(defaultHistorialVistaPrefs());
      return;
    }
    const local = readVistaPrefsLocal(username, imei);
    if (local) setVistaPrefs(local);
    void fetchHistorialVistaPrefs({ username, imei, codigo }).then((prefs) => {
      if (!cancelled) setVistaPrefs(prefs);
    });
    return () => {
      cancelled = true;
    };
  }, [user?.username, imei, codigo]);

  const cargarRango = useCallback(
    async (fi: Date, ff: Date, opts?: { usarCacheSiCubre?: boolean }) => {
      const clamped = clampRangeToAccess(
        user,
        imei,
        fi.toISOString(),
        ff.toISOString()
      );
      if (!clamped.ok) {
        setError(clamped.message ?? 'Sin acceso a ese periodo');
        setAccessNotice(clamped.message ?? null);
        setRespuesta(null);
        setFiltroVistaMs(null);
        setCargando(false);
        return false;
      }
      if (clamped.message) setAccessNotice(clamped.message);
      else setAccessNotice(null);

      const fiClamped = new Date(clamped.from);
      const ffClamped = new Date(clamped.to);
      const desdeMs = fiClamped.getTime();
      const hastaMs = ffClamped.getTime();
      const cache = respuestaRef.current?.data?.datos ?? [];

      if (
        opts?.usarCacheSiCubre &&
        datosCubrenRangoMs(cache, desdeMs, hastaMs)
      ) {
        setFiltroVistaMs({ desde: desdeMs, hasta: hastaMs });
        setDesdeStr(dateToDatetimeLocalInTz(fiClamped, displayTz.iana));
        setHastaStr(dateToDatetimeLocalInTz(ffClamped, displayTz.iana));
        setError(null);
        setPage(1);
        return true;
      }

      setError(null);
      setCargando(true);
      try {
        const r = await fetchBuscarDatosOficiales(codigo, imei, {
          fechaInicial: fiClamped,
          fechaFinal: ffClamped,
        });
        setRespuesta(r);
        setFiltroVistaMs(null);
        setDesdeStr(dateToDatetimeLocalInTz(fiClamped, displayTz.iana));
        setHastaStr(dateToDatetimeLocalInTz(ffClamped, displayTz.iana));
        setPage(1);
        return true;
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Error al cargar historial');
        setRespuesta(null);
        setFiltroVistaMs(null);
        return false;
      } finally {
        setCargando(false);
      }
    },
    [codigo, imei, displayTz.iana, user]
  );

  const ejecutarBusqueda = useCallback(async () => {
    const fi = parseDatetimeLocalInTz(desdeStr, displayTz);
    const ff = parseDatetimeLocalInTz(hastaStr, displayTz);
    if (fi == null || ff == null) {
      setError('Indique fechas válidas.');
      return false;
    }
    if (fi.getTime() >= ff.getTime()) {
      setError('La fecha inicial debe ser anterior a la fecha final.');
      return false;
    }
    setMarcarRango(false);
    osoDesdeRef.current = Date.now();
    setOsoLecturas(true);
    setCargando(true);
    const span = ff.getTime() - fi.getTime();
    if (span <= 24 * 60 * 60 * 1000) {
      try {
        const local = await fetchLecturasRango(codigo, imei, fi, ff);
        if (local.fuente === 'local') {
          aplicarVentana(local.datos, local.desde ?? fi.toISOString(), local.hasta ?? ff.toISOString(), local.ultima, {
            seguir: ff.getTime() >= Date.now() - 2 * 60 * 1000,
            ajustarFechas: false,
            marcarRango: false,
          });
          await new Promise((resolver) => window.setTimeout(resolver, 40));
          setCargando(false);
          return true;
        }
      } catch {
        // Una semana o un mes, o un fallo local, siguen en la API externa.
      }
    }
    seguimientoRef.current = false;
    return cargarRango(fi, ff, { usarCacheSiCubre: false });
  }, [desdeStr, hastaStr, displayTz, cargarRango, codigo, imei, aplicarVentana]);

  const cargarUltimasHoras = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const res = await fetchLecturasRecientes(codigo, imei);
      aplicarVentana(res.datos, res.desde, res.hasta, res.ultima, {
        seguir: true,
        ajustarFechas: true,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error al cargar historial');
      setRespuesta(null);
    } finally {
      setCargando(false);
    }
  }, [codigo, imei, aplicarVentana]);

  const horaDe = useCallback(
    (iso: string | null | undefined) => {
      if (!iso) return 'la última lectura';
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return 'la última lectura';
      return d.toLocaleTimeString('es-PE', {
        timeZone: displayTz.iana,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
      });
    },
    [displayTz.iana]
  );

  const avisarLecturas = useCallback(
    (cantidad: number, ultimaIso: string | null) => {
      const hora = horaDe(ultimaIso);
      const texto =
        cantidad <= 0
          ? `Aún sin datos nuevos desde las ${hora}.`
          : cantidad === 1
            ? `Se cargó 1 dato a las ${hora}.`
            : `Se cargaron ${cantidad} datos. El último es de las ${hora}.`;
      toast.message(texto, { duration: 5000 });
    },
    [horaDe]
  );

  const aplicarEnVivo = useCallback(
    (datos: DatoOficialHistorial[], ultima: string | null, opts?: { irAlInicio?: boolean }) => {
      const aplicado = incorporar(datos, opts);
      const hora = aplicado.ultima ?? ultima ?? cursorRef.current;
      if (aplicado.nuevos > 0) avisarLecturas(aplicado.nuevos, hora);
      else if (aplicado.actualizo) {
        toast.message(`Se actualizó el dato de las ${horaDe(hora)}.`, { duration: 5000 });
      } else avisarLecturas(0, hora);
      if (ultima) cursorRef.current = ultima;
    },
    [incorporar, avisarLecturas, horaDe]
  );

  const pedirEnVivo = useCallback(async () => {
    setEnVivoCargando(true);
    seguimientoRef.current = true;
    try {
      const res = await fetchLecturasEnVivo(codigo, imei, cursorRef.current);
      setError(null);
      aplicarEnVivo(res.datos, res.ultima, { irAlInicio: true });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo consultar la API externa', {
        duration: 5000,
      });
    } finally {
      setEnVivoCargando(false);
    }
  }, [codigo, imei, aplicarEnVivo]);

  const focusRef = useRef(focusRango);
  focusRef.current = focusRango;

  useEffect(() => {
    const forzar = recargaLecturas > 0;
    if (focusRef.current && !forzar) return;
    let cancelled = false;
    (async () => {
      const rango = rangoUltimasHorasInTz(HORAS_DEFECTO, displayTz);
      setDesdeStr(rango.desde);
      setHastaStr(rango.hasta);
      const fi = parseDatetimeLocalInTz(rango.desde, displayTz);
      const ff = parseDatetimeLocalInTz(rango.hasta, displayTz);
      if (fi == null || ff == null) return;

      setCargando(true);
      setError(null);
      try {
        const res = await fetchLecturasRecientes(codigo, imei);
        if (!cancelled && (forzar || !focusRef.current)) {
          aplicarVentana(res.datos, res.desde, res.hasta, res.ultima, {
            seguir: true,
            ajustarFechas: true,
          });
        }
      } catch (e) {
        if (!cancelled) {
          setError(
            e instanceof Error ? e.message : 'Error al cargar historial'
          );
          setRespuesta(null);
        }
      } finally {
        if (!cancelled) setCargando(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // Solo al cambiar equipo / zona de visualización, o al guardar una regularización
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codigo, imei, displayTz.iana, aplicarVentana, recargaLecturas]);

  useEffect(() => {
    let cancelado = false;
    void fetchRegularizacion(codigo, imei)
      .then((body) => {
        if (cancelado) return;
        setPuntosManuales(
          (body.puntos ?? []).map((punto) => ({
            ...punto.payload,
            created_at: punto.lectura_at,
            fecha: punto.lectura_at,
            regularizacion: true,
            regularizacion_id: punto.id,
          }))
        );
      })
      .catch(() => {
        if (!cancelado) setPuntosManuales([]);
      });
    return () => {
      cancelado = true;
    };
  }, [codigo, imei, recargaLecturas]);

  useEffect(() => {
    let cancelado = false;
    const desde =
      respuesta?.data?.fecha_inicial ||
      new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
    const hasta = respuesta?.data?.fecha_final || new Date().toISOString();
    void fetchLecturasAsimilacion(codigo, imei, desde, hasta)
      .then((puntos) => {
        if (cancelado) return;
        setPuntosAsimilados(
          (puntos ?? []).map((p) => ({
            ...(p as DatoOficialHistorial),
            asimilacion: true,
          }))
        );
      })
      .catch(() => {
        if (!cancelado) setPuntosAsimilados([]);
      });
    return () => {
      cancelado = true;
    };
  }, [
    codigo,
    imei,
    recargaLecturas,
    respuesta?.data?.fecha_inicial,
    respuesta?.data?.fecha_final,
  ]);

  useEffect(() => {
    if (focusRango == null) return;
    const fi = new Date(focusRango.desdeIso);
    const ff = new Date(focusRango.hastaIso);
    if (Number.isNaN(fi.getTime()) || Number.isNaN(ff.getTime())) return;
    if (fi.getTime() >= ff.getTime()) return;
    seguimientoRef.current = false;
    setMarcarRango(false);

    const span = ff.getTime() - fi.getTime();
    if (span <= 26 * 60 * 60 * 1000) {
      void fetchLecturasRango(codigo, imei, fi, ff)
        .then((local) => {
          if (focusRef.current?.token !== focusRango.token) return;
          if (
            local.fuente === 'local' &&
            local.datos.length > 0 &&
            datosCubrenRangoMs(local.datos, fi.getTime(), ff.getTime())
          ) {
            aplicarVentana(
              local.datos,
              local.desde ?? fi.toISOString(),
              local.hasta ?? ff.toISOString(),
              local.ultima,
              { seguir: false, ajustarFechas: true, marcarRango: false }
            );
            setCargando(false);
            return;
          }
          void cargarRango(fi, ff, { usarCacheSiCubre: true });
        })
        .catch(() => {
          void cargarRango(fi, ff, { usarCacheSiCubre: true });
        });
    } else {
      void cargarRango(fi, ff, { usarCacheSiCubre: true });
    }

    requestAnimationFrame(() => {
      document
        .getElementById(sectionId)
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }, [focusRango, cargarRango, sectionId, codigo, imei, aplicarVentana]);

  useEffect(() => {
    let stop = false;
    const tick = async () => {
      if (stop || !seguimientoRef.current) return;
      if (document.visibilityState === 'hidden') return;
      const ahora = Date.now();
      if (ahora - ultimoAvisoRef.current < 90_000) return;
      ultimoAvisoRef.current = ahora;
      try {
        const res = await fetchLecturasEnVivo(codigo, imei, cursorRef.current);
        if (stop) return;
        aplicarEnVivo(res.datos, res.ultima);
      } catch {
        // El siguiente ciclo vuelve a intentar sin tapar la gráfica.
      }
    };
    const id = window.setInterval(() => void tick(), 2 * 60 * 1000);
    const alVolver = () => {
      if (document.visibilityState === 'visible') void tick();
    };
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      stop = true;
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, [codigo, imei, aplicarEnVivo]);

  const datosBase: DatoOficialHistorial[] = respuesta?.data.datos ?? [];
  const datosCompletos = useMemo(() => {
    const base =
      filtroVistaMs == null
        ? datosBase
        : filtrarDatosPorRangoMs(datosBase, filtroVistaMs.desde, filtroVistaMs.hasta);
    const desde = Date.parse(respuesta?.data.fecha_inicial ?? '');
    const hasta = Date.parse(respuesta?.data.fecha_final ?? '');
    const ocupados = new Set(base.map((row) => claveLectura(row)));
    const enRango = (row: DatoOficialHistorial) => {
      const t = Date.parse(String(row.created_at ?? row.fecha ?? ''));
      if (Number.isNaN(t) || ocupados.has(claveLectura(row))) return false;
      if (!Number.isNaN(desde) && t < desde) return false;
      if (!Number.isNaN(hasta) && t > hasta) return false;
      return true;
    };
    // Oficial (base) gana; asimilado y regularización solo rellenan huecos.
    const extraAsim = puntosAsimilados.filter(enRango);
    for (const row of extraAsim) ocupados.add(claveLectura(row));
    const extraReg = puntosManuales.filter(enRango);
    const extra = [...extraAsim, ...extraReg];
    if (!extra.length) return base;
    return [...base, ...extra].sort(
      (a, b) =>
        Date.parse(String(a.created_at ?? a.fecha ?? '')) -
        Date.parse(String(b.created_at ?? b.fecha ?? ''))
    );
  }, [
    datosBase,
    filtroVistaMs,
    puntosManuales,
    puntosAsimilados,
    respuesta?.data.fecha_inicial,
    respuesta?.data.fecha_final,
  ]);
  const filasTabla = useMemo(
    () => ordenarTablaDesc(datosCompletos),
    [datosCompletos]
  );
  const totalFilas = filasTabla.length;
  const totalPaginas = Math.max(1, Math.ceil(totalFilas / pageSize) || 1);
  const paginaSegura = Math.min(page, totalPaginas);
  const inicioSlice = (paginaSegura - 1) * pageSize;
  const filasPagina = filasTabla.slice(inicioSlice, inicioSlice + pageSize);

  useEffect(() => {
    setPage(1);
  }, [pageSize]);

  const tableKeysResolved = useMemo(
    () => resolveTableColumnKeys(vistaPrefs.tableKeys),
    [vistaPrefs.tableKeys]
  );

  const chartSeries = useMemo(() => {
    const labelByKey: Record<string, string> = {};
    for (const key of vistaPrefs.chartKeys) {
      labelByKey[key] = historialFieldLabel(key, t);
    }
    return seriesFromChartKeys(vistaPrefs.chartKeys, {
      colorOverrides: vistaPrefs.chartColors,
      labelKeys: vistaPrefs.labelKeys,
      labelByKey,
      tempUnidad,
    });
  }, [
    vistaPrefs.chartKeys,
    vistaPrefs.chartColors,
    vistaPrefs.labelKeys,
    tempUnidad,
    t,
  ]);

  const chartData = useMemo(
    () =>
      datosAGraficaDinamica(
        datosCompletos,
        vistaPrefs.chartKeys,
        zonaHoraria,
        tempUnidad
      ),
    [datosCompletos, vistaPrefs.chartKeys, zonaHoraria, tempUnidad]
  );

  const capaAlerta = useMemo(() => {
    if (!marcarRango) {
      return { data: chartData, tramos: [] as ReturnType<typeof tramosSombra> };
    }
    const puntos = puntosAlertaGrafica(datosCompletos, codigo, cfgAlerta, tempUnidad);
    const fin = puntos.reduce((m, p) => Math.max(m, p.t), 0);
    const porTs = new Map(puntos.map((p) => [p.t, p]));
    return {
      tramos: tramosSombra(puntos, fin),
      data: chartData.map((row) => {
        const p = porTs.get(row.ts);
        return p ? { ...row, bandaBaja: p.bandaBaja, bandaAlta: p.bandaAlta } : row;
      }),
    };
  }, [marcarRango, chartData, datosCompletos, codigo, cfgAlerta, tempUnidad]);

  useEffect(() => {
    let vivo = true;
    void fetchDeviceAlertConfigMap()
      .then((map) => {
        if (vivo) setCfgAlerta(map[`${codigo}-${imei}`] ?? null);
      })
      .catch(() => {
        if (vivo) setCfgAlerta(null);
      });
    return () => {
      vivo = false;
    };
  }, [codigo, imei]);

  const presetLabel = historialPresetLabel(vistaPrefs.preset, t);

  const guardarVistaPrefs = useCallback(
    async (prefs: HistorialVistaPrefs) => {
      const username = user?.username;
      if (!username) return;
      setConfigSaving(true);
      try {
        const saved = await saveHistorialVistaPrefs({
          username,
          imei,
          codigo,
          prefs,
        });
        setVistaPrefs(saved);
        setConfigOpen(false);
      } catch (e) {
        setExportError(
          e instanceof Error
            ? e.message
            : 'No se pudo guardar la configuración de vista.'
        );
      } finally {
        setConfigSaving(false);
      }
    },
    [user?.username, imei, codigo]
  );

  const exportOpts = useMemo(
    () => ({ tableKeys: vistaPrefs.tableKeys, unidad: tempUnidad }),
    [vistaPrefs.tableKeys, tempUnidad]
  );

  const sinRegistrosApi =
    !cargando && respuesta != null && datosCompletos.length === 0;

  const rangoExport = useMemo((): HistorialExportRango | null => {
    const a = parseDatetimeLocalInTz(desdeStr, displayTz);
    const b = parseDatetimeLocalInTz(hastaStr, displayTz);
    if (a != null && b != null && a.getTime() < b.getTime()) {
      return { desde: a, hasta: b };
    }
    return null;
  }, [desdeStr, hastaStr, displayTz]);

  const rangoGraficaLabel = useMemo(() => {
    if (rangoExport == null) return null;
    return `${formatDateInTz(rangoExport.desde, displayTz.iana)} - ${formatDateInTz(rangoExport.hasta, displayTz.iana)} (${displayTz.label})`;
  }, [rangoExport, displayTz]);

  const exportacionDeshabilitada =
    cargando || datosCompletos.length === 0 || rangoExport == null;
  const rangoEscrito = rangoExport
    ? `${formatDateTimeInTz(rangoExport.desde, displayTz.iana)} — ${formatDateTimeInTz(rangoExport.hasta, displayTz.iana)}`
    : null;

  useEffect(() => {
    if (cargando) {
      osoDesdeRef.current = Date.now();
      setOsoLecturas(true);
      return;
    }
    const falta = 800 - (Date.now() - osoDesdeRef.current);
    if (falta <= 0) {
      setOsoLecturas(false);
      return;
    }
    const t = window.setTimeout(() => setOsoLecturas(false), falta);
    return () => window.clearTimeout(t);
  }, [cargando]);


  const ejecutarExportacion = (
    fn: () => void,
    meta?: { action: string; label: string }
  ) => {
    try {
      setExportError(null);
      fn();
      if (meta && user?.username) {
        void postAuditEvent(user.username, {
          action: meta.action,
          module: 'listado',
          summary: `${meta.label} del equipo ${imei}`,
          targetId: imei,
          detail: {
            imei,
            codigo,
            desde: rangoExport?.desde,
            hasta: rangoExport?.hasta,
          },
        });
      }
    } catch (e) {
      setExportError(
        e instanceof Error ? e.message : 'No se pudo generar el archivo.'
      );
    }
  };

  return (
    <>
      <Card
        id={sectionId}
        className={embedded ? 'shadow-sm h-full scroll-mt-20' : 'mt-8 scroll-mt-20'}
      >
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between space-y-0">
          <div>
            <CardTitle className="text-lg">
              {embedded
                ? t('equipo.monitoringAnalysis')
                : t('equipo.officialHistory')}
            </CardTitle>
            <p className="text-sm text-muted-foreground font-normal mt-1">
              {embedded
                ? `${t('equipo.last12h')} · ${nombreContenedor} · ${displayTz.label}`
                : (
                  <>
                    {t('equipo.telemetry')} ·{' '}
                    <span className="font-mono">{codigo}</span> · {displayTz.label}
                  </>
                )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setConfigOpen(true)}
              title={`Vista: ${presetLabel}`}
            >
              <Settings2 className="h-4 w-4 mr-1" />
              {t('equipo.configureView')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={cargando}
              onClick={() => void cargarUltimasHoras()}
              title={t('equipo.last12hTitle')}
            >
              <RefreshCw className={cn('h-4 w-4 mr-1', cargando && 'animate-spin')} />
              {t('equipo.last12h')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={enVivoCargando}
              onClick={() => void pedirEnVivo()}
              title="Pide a la API externa solo lo posterior a la última lectura guardada"
            >
              <Radio className={cn('h-4 w-4 mr-1', enVivoCargando && 'animate-pulse')} />
              {t('equipo.live')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setReporteInternoOpen(true)}
            >
              <FileBarChart2 className="h-4 w-4 mr-1" />
              {t('equipo.internalReport')}
            </Button>
            {esSuperUser && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setReporteCaOpen(true)}
              >
                <FlaskConical className="h-4 w-4 mr-1" />
                Reporte CA
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={exportacionDeshabilitada}
              onClick={() => {
                if (rangoExport == null) return;
                ejecutarExportacion(
                  () =>
                    exportHistorialCsv(
                      datosCompletos,
                      imei,
                      codigo,
                      rangoExport,
                      zonaHoraria,
                      exportOpts
                    ),
                  {
                    action: AUDIT_ACTIONS.DOWNLOAD_HISTORIAL_CSV,
                    label: 'Descargó historial CSV',
                  }
                );
              }}
            >
              <FileText className="h-4 w-4 mr-1.5 shrink-0" />
              CSV
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={exportacionDeshabilitada}
              onClick={() => {
                if (rangoExport == null) return;
                ejecutarExportacion(
                  () =>
                    exportHistorialXlsx(
                      datosCompletos,
                      imei,
                      codigo,
                      rangoExport,
                      zonaHoraria,
                      exportOpts
                    ),
                  {
                    action: AUDIT_ACTIONS.DOWNLOAD_HISTORIAL_XLSX,
                    label: 'Descargó historial Excel',
                  }
                );
              }}
            >
              <FileSpreadsheet className="h-4 w-4 mr-1.5 shrink-0" />
              Excel
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={exportacionDeshabilitada}
              onClick={() => {
                if (rangoExport == null) return;
                ejecutarExportacion(
                  () =>
                    exportHistorialPdf(
                      datosCompletos,
                      imei,
                      codigo,
                      nombreContenedor,
                      rangoExport,
                      zonaHoraria,
                      exportOpts
                    ),
                  {
                    action: AUDIT_ACTIONS.DOWNLOAD_HISTORIAL_PDF,
                    label: 'Descargó historial PDF',
                  }
                );
              }}
            >
              <FileType2 className="h-4 w-4 mr-1.5 shrink-0" />
              PDF
            </Button>
            {esSuperUser && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={exportacionDeshabilitada}
                onClick={() => {
                  if (rangoExport == null) return;
                  ejecutarExportacion(
                    () =>
                      exportHistorialJson(
                        datosCompletos,
                        imei,
                        codigo,
                        rangoExport,
                        zonaHoraria
                      ),
                    {
                      action: AUDIT_ACTIONS.DOWNLOAD_HISTORIAL_JSON,
                      label: 'Descargó historial JSON',
                    }
                  );
                }}
              >
                <Braces className="h-4 w-4 mr-1.5 shrink-0" />
                JSON
              </Button>
            )}
          </div>
          {exportError != null && (
            <p className="text-xs text-destructive text-right max-w-md w-full">
              {exportError}
            </p>
          )}
        </CardHeader>
        <CardContent className="space-y-6">
          <div
            className={cn('rounded-lg border bg-muted/30 p-4 space-y-4', embedded && 'p-3')}
          >
            <p className="text-sm font-medium">
              {t('historial.searchByDate', { tz: displayTz.label })}
            </p>
            <p className="text-xs text-muted-foreground">
              {t('historial.searchHint', { tz: displayTz.label })}
            </p>
            {accessFrom && (
              <p className="text-xs text-amber-700 dark:text-amber-400">
                {t('historial.accessFrom', { from: accessFrom })}
              </p>
            )}
            {accessNotice && (
              <p className="text-xs text-amber-700 dark:text-amber-400">{accessNotice}</p>
            )}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="hist-desde">{t('historial.dateFrom')}</Label>
                <Input
                  id="hist-desde"
                  type="datetime-local"
                  step="1"
                  value={desdeStr}
                  onChange={(e) => setDesdeStr(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="hist-hasta">{t('historial.dateTo')}</Label>
                <Input
                  id="hist-hasta"
                  type="datetime-local"
                  step="1"
                  value={hastaStr}
                  onChange={(e) => setHastaStr(e.target.value)}
                />
              </div>
              <div className="flex items-end gap-2">
                <Button
                  className="w-full sm:w-auto"
                  onClick={() => void ejecutarBusqueda()}
                  disabled={cargando}
                >
                  <Search className="h-4 w-4 mr-2" />
                  {t('historial.search')}
                </Button>
                {filtroVistaMs != null && (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={cargando}
                    onClick={() => {
                      setFiltroVistaMs(null);
                      setPage(1);
                    }}
                  >
                    {t('historial.viewAllLoaded')}
                  </Button>
                )}
              </div>
            </div>
          </div>

          {osoLecturas && (
            <section className="flex min-h-[420px] items-center justify-center rounded-md border bg-background">
              <OsoEspera
                tamano="md"
                mensaje={t('historial.loadingReadings')}
                detalle={rangoEscrito}
              />
            </section>
          )}

          {!osoLecturas && error != null && (
            <div className="rounded-md border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive">
              {error}
              <Button
                variant="link"
                className="px-2 h-auto text-destructive"
                onClick={() => void ejecutarBusqueda()}
              >
                {t('inicio.retry')}
              </Button>
            </div>
          )}

          {!osoLecturas && !error && respuesta != null && (
            <>
              {respuesta.data.total_datos != null && (
                <p className="text-xs text-muted-foreground">
                  {t('historial.window', {
                    from: formatDateTimeInTz(
                      parseDatetimeLocalInTz(desdeStr, displayTz),
                      displayTz.iana,
                      undefined,
                      intlLocale
                    ),
                    to: formatDateTimeInTz(
                      parseDatetimeLocalInTz(hastaStr, displayTz),
                      displayTz.iana,
                      undefined,
                      intlLocale
                    ),
                    tz: displayTz.label,
                  })}
                  {filtroVistaMs != null
                    ? ` ${t('historial.filterInMemory', { n: datosBase.length })}`
                    : ` ${t('historial.records', { n: respuesta.data.total_datos })}`}
                </p>
              )}

              {sinRegistrosApi ? (
                <p className="text-sm text-muted-foreground py-8 text-center">
                  {t('historial.noOfficialData')}
                </p>
              ) : (
                <div className="space-y-8">
                  <section className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-medium">
                        {t('historial.historicalChart')}
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        {t('historial.profile', { name: presetLabel })}
                      </p>
                    </div>
                    <HistorialReeferChart
                      data={capaAlerta.data}
                      series={chartSeries}
                      imei={imei}
                      nombreContenedor={nombreContenedor}
                      rangoLabel={rangoGraficaLabel}
                      zonaHoraria={zonaHoraria}
                      tempUnidad={tempUnidad}
                      mostrarRango={marcarRango}
                      tramos={capaAlerta.tramos}
                    />
                  </section>

                  <section className="space-y-4">
                    <h3 className="text-sm font-medium">{t('historial.tableData')}</h3>
                    <p className="text-xs text-muted-foreground">
                      {t('historial.tableHint', { tz: displayTz.label })}
                    </p>
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <p className="text-sm text-muted-foreground">
                        {totalFilas === 0
                          ? t('historial.noRecords')
                          : t('historial.showing', {
                              from: inicioSlice + 1,
                              to: Math.min(inicioSlice + pageSize, totalFilas),
                              total: totalFilas,
                            })}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs text-muted-foreground">
                          {t('historial.perPage')}
                        </span>
                        <Select
                          value={String(pageSize)}
                          onValueChange={(v) => {
                            setPageSize(Number(v));
                            setPage(1);
                          }}
                        >
                          <SelectTrigger className="w-[100px]" size="sm">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {PAGE_SIZE_OPTIONS.map((n) => (
                              <SelectItem key={n} value={String(n)}>
                                {n}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={paginaSegura <= 1}
                          onClick={() => setPage((p) => Math.max(1, p - 1))}
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </Button>
                        <span className="text-sm tabular-nums">
                          {paginaSegura} / {totalPaginas}
                        </span>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={paginaSegura >= totalPaginas}
                          onClick={() =>
                            setPage((p) => Math.min(totalPaginas, p + 1))
                          }
                        >
                          <ChevronRight className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>

                    <div className="rounded-md border overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="whitespace-nowrap text-xs sticky left-0 bg-card z-10">
                              {t('historial.date')}
                            </TableHead>
                            {tableKeysResolved.map((key) => (
                              <TableHead
                                key={key}
                                className="whitespace-nowrap text-xs"
                              >
                                {tableColumnHeader(
                                  key,
                                  tempUnidad,
                                  historialFieldLabel(key, t)
                                )}
                              </TableHead>
                            ))}
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {filasPagina.map((row, i) => {
                            const idxGlobal = inicioSlice + i;
                            return (
                            <TableRow
                              key={claveFilaHistorial(row, idxGlobal)}
                              className={cn(
                                nuevasClaves.has(claveLectura(row)) && 'bg-emerald-50',
                                row.regularizacion === true && 'bg-amber-50 dark:bg-amber-950/30',
                                row.asimilacion === true &&
                                  row.regularizacion !== true &&
                                  'bg-sky-50 dark:bg-sky-950/30'
                              )}
                            >
                              <TableCell className="text-xs tabular-nums whitespace-nowrap sticky left-0 bg-card z-10">
                                {celdaVistaHistorial(
                                  row,
                                  'fecha_registro',
                                  zonaHoraria,
                                  tempUnidad,
                                  codigo,
                                  intlLocale
                                )}
                                {row.regularizacion === true && (
                                  <span className="ml-2 text-[10px] uppercase tracking-wide text-amber-700 dark:text-amber-300">
                                    {t('historial.regularization')}
                                  </span>
                                )}
                                {row.asimilacion === true &&
                                  row.regularizacion !== true && (
                                  <span className="ml-2 text-[10px] uppercase tracking-wide text-sky-700 dark:text-sky-300">
                                    {t('historial.assimilated')}
                                  </span>
                                )}
                              </TableCell>
                              {tableKeysResolved.map((key) => {
                                const texto = celdaVistaHistorial(
                                  row,
                                  key,
                                  zonaHoraria,
                                  tempUnidad,
                                  codigo,
                                  intlLocale
                                );
                                const def = fieldDefForTableKey(key);
                                const tendencia =
                                  def?.conTendencia &&
                                  (key === 'return_air' ||
                                    key === 'temp_supply_1')
                                    ? tendenciaEnTablaDesc(
                                        filasTabla,
                                        idxGlobal,
                                        key
                                      )
                                    : undefined;
                                return (
                              <TableCell
                                key={key}
                                className="text-xs tabular-nums"
                              >
                                {tendencia ? (
                                  <TempConTendencia
                                    texto={texto}
                                    tendencia={tendencia}
                                  />
                                ) : (
                                  texto
                                )}
                              </TableCell>
                                );
                              })}
                            </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  </section>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
      <HistorialVistaConfigDialog
        open={configOpen}
        onOpenChange={setConfigOpen}
        initial={vistaPrefs}
        saving={configSaving}
        onSave={guardarVistaPrefs}
      />
      <ReporteInternoModal
        open={reporteInternoOpen}
        onOpenChange={setReporteInternoOpen}
        imei={imei}
        codigo={codigo}
        nombreContenedor={nombreContenedor}
      />
      <ReporteCaModal
        open={reporteCaOpen}
        onOpenChange={setReporteCaOpen}
        imei={imei}
        codigo={codigo}
        nombreContenedor={nombreContenedor}
      />
    </>
  );
}
