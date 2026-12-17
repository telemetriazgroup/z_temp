import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { dispositivoTieneHistorialOficial } from '../api/datosOficiales';
import { HistorialOficialDetalle } from '../components/HistorialOficialDetalle';
import { OsoVelo } from '../components/OsoEspera';
import { AnalisisTelemetriaPanel } from '../components/AnalisisTelemetriaPanel';
import type {
  DatoOficialHistorial,
  DispositivoUltimoEstado,
  Proyecto,
  UltimoDatoDispositivo,
} from '../types';
import { useAuth } from '../AuthContext';
import { useDispositivosFleet } from '../DispositivosFleetContext';
import { readDeviceLocalNames } from '../lib/deviceLocalNames';
import {
  userMayAccessDispositivo,
  displayNameForDevice,
  postAuditEvent,
  userMayControlTemperatura,
  userMayAnalisisTelemetria,
  userMayIncidentes,
} from '../modules/usuario';
import { imeisDuplicados } from '../modules/administracion/asignacionEquipo';
import {
  fetchProyectos,
  buildUbicacionIndex,
  lookupUbicacion,
  type UbicacionEnProyecto,
} from '../modules/proyectos';
import { ProyectoUbicacionBtn } from '../components/proyectos/ProyectoUbicacionBtn';
import { PlanoUbicacionModal } from '../components/proyectos/PlanoUbicacionModal';
import { AUDIT_ACTIONS } from '../modules/usuario/auditActions';
import {
  nivelCo2O2Valido,
  textoEstadoPowerState,
  formatearNumero,
  telemetriaComparablePayload,
} from '../lib/telemetriaDetalle';
import { powerStateEfectivo } from '../lib/powerEfectivo';
import {
  formatDateTimeInTz,
  resolveDisplayTimeZone,
} from '../lib/telemetryTimezone';
import {
  ensureAlarmCatalog,
  resolveAlarmDisplayLabel,
  extractActiveAlarmCodes,
  syncDeviceAlarmsFromTelemetry,
} from '../modules/alarma';
import { DeviceAlarmasPanel } from '../components/DeviceAlarmasPanel';
import { EquipoDetalleIffLayout } from '../components/EquipoDetalleIffLayout';
import {
  MarcaRegularizacion,
  RegularizacionEquipo,
} from '../components/RegularizacionEquipo';
import { IncidentePanel } from '../components/FlotaEquipoAcciones';
import { Tabs, TabsList, TabsTrigger } from '../components/ui/tabs';
import { esEquipoConControlTemperatura } from '../modules/control';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { Card, CardContent } from '../components/ui/card';
import { cn } from '../components/ui/utils';
import { useT } from '../i18n';
import {
  formatTemperatura,
  normalizeTemperaturaUnidad,
} from '../lib/temperatureUnit';
import {
  ArrowLeft,
  Thermometer,
  Wind,
  Snowflake,
  Droplets,
  Flame,
  Leaf,
  Activity,
  Cpu,
  Zap,
  Bell,
  Settings2,
  Power,
  Percent,
  Target,
  Radio,
  Container,
  MapPin,
  RefreshCw,
  AlertCircle,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

const SIN_ASIGNAR = 'SIN ASIGNAR';

function deviceRowKey(d: DispositivoUltimoEstado): string {
  return d.codigo != null ? `${d.codigo}-${d.imei}` : d.imei;
}

type IconLucide = React.ComponentType<{ className?: string }>;

interface DetalleItem {
  id: string;
  label: string;
  Icon: IconLucide;
  iconClass: string;
  value: string;
}

function tempFiltrada(v: number | null | undefined, opts: { min?: number; max?: number }) {
  const n = Number(v);
  if (!Number.isFinite(n)) return formatearNumero(v, ' °C');
  if (opts.min != null && n < opts.min) return '—';
  if (opts.max != null && n > opts.max) return '—';
  return formatearNumero(n, ' °C');
}

function buildDetalleItems(
  d: UltimoDatoDispositivo,
  codigo?: string | null,
  muestra?: DatoOficialHistorial | null
): DetalleItem[] {
  const co2 = nivelCo2O2Valido(d.co2_reading);
  const o2 = nivelCo2O2Valido(d.o2_reading);

  const items: DetalleItem[] = [
    {
      id: 'set_point',
      label: 'Set Temperatura',
      Icon: Target,
      iconClass: 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300',
      value: formatearNumero(d.set_point, ' °C'),
    },
    {
      id: 'temp_supply_1',
      label: 'T. Suministro',
      Icon: Thermometer,
      iconClass: 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300',
      value: formatearNumero(d.temp_supply_1, ' °C'),
    },
    {
      id: 'return_air',
      label: 'T. Retorno',
      Icon: Wind,
      iconClass: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-950 dark:text-cyan-300',
      value: formatearNumero(d.return_air, ' °C'),
    },
    {
      id: 'evaporation_coil',
      label: 'Evaporador',
      Icon: Snowflake,
      iconClass: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300',
      value: tempFiltrada(d.evaporation_coil, { min: -70, max: 99 }),
    },
    {
      id: 'condensation_coil',
      label: 'Condensador',
      Icon: Droplets,
      iconClass: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
      value: formatearNumero(d.condensation_coil, ' °C'),
    },
    {
      id: 'compress_coil_1',
      label: 'T. Compresor',
      Icon: Flame,
      iconClass: 'bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-300',
      value: formatearNumero(d.compress_coil_1, ' °C'),
    },
    {
      id: 'co2_reading',
      label: 'Nivel de CO₂',
      Icon: Leaf,
      iconClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
      value: co2 == null ? 'Nulo' : String(co2),
    },
    {
      id: 'o2_reading',
      label: 'Nivel de oxígeno',
      Icon: Activity,
      iconClass: 'bg-teal-100 text-teal-700 dark:bg-teal-950 dark:text-teal-300',
      value: o2 == null ? 'Nulo' : String(o2),
    },
    {
      id: 'cargo_1_temp',
      label: 'Sensor 1',
      Icon: Cpu,
      iconClass: 'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300',
      value: tempFiltrada(d.cargo_1_temp, { min: -30 }),
    },
    {
      id: 'cargo_2_temp',
      label: 'Sensor 2',
      Icon: Cpu,
      iconClass: 'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300',
      value: tempFiltrada(d.cargo_2_temp, { min: -30 }),
    },
    {
      id: 'cargo_3_temp',
      label: 'Sensor 3',
      Icon: Cpu,
      iconClass: 'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300',
      value: tempFiltrada(d.cargo_3_temp, { min: -30 }),
    },
    {
      id: 'cargo_4_temp',
      label: 'Sensor 4',
      Icon: Cpu,
      iconClass: 'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300',
      value: tempFiltrada(d.cargo_4_temp, { min: -30 }),
    },
    {
      id: 'power_kwh',
      label: 'Consumo',
      Icon: Zap,
      iconClass: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
      value: formatearNumero(d.power_kwh, ' kWh'),
    },
    {
      id: 'numero_alarma',
      label: 'Alarmas',
      Icon: Bell,
      iconClass: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300',
      value: (() => {
        const slots = extractActiveAlarmCodes(d);
        if (slots.length === 0) {
          return d.numero_alarma == null || Number.isNaN(d.numero_alarma) || d.numero_alarma === 0
            ? '—'
            : '0';
        }
        if (slots.length === 1) {
          return `${slots[0].code} — ${resolveAlarmDisplayLabel(null, slots[0].code, { technical: false })}`;
        }
        return `${slots.length} activas (${slots.map((s) => s.code).join(', ')})`;
      })(),
    },
    {
      id: 'sp_ethyleno',
      label: 'Set etileno',
      Icon: Settings2,
      iconClass: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200',
      value: formatearNumero(d.sp_ethyleno),
    },
    {
      id: 'set_point_o2',
      label: 'Set de O₂',
      Icon: Settings2,
      iconClass: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200',
      value: formatearNumero(d.set_point_o2),
    },
    {
      id: 'set_point_co2',
      label: 'Set de CO₂',
      Icon: Settings2,
      iconClass: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200',
      value: formatearNumero(d.set_point_co2),
    },
    {
      id: 'power_state',
      label: 'Estado',
      Icon: Power,
      iconClass: 'bg-lime-100 text-lime-800 dark:bg-lime-950 dark:text-lime-300',
      value: textoEstadoPowerState(
        powerStateEfectivo(
          {
            power_state: muestra?.power_state ?? d.power_state,
            consumption_ph_1: muestra?.consumption_ph_1,
            consumption_ph_2: muestra?.consumption_ph_2,
            consumption_ph_3: muestra?.consumption_ph_3,
            set_point: muestra?.set_point ?? d.set_point,
            temp_supply_1: muestra?.temp_supply_1 ?? d.temp_supply_1,
            return_air: muestra?.return_air ?? d.return_air,
          },
          codigo
        )
      ),
    },
    {
      id: 'capacity_load',
      label: 'Potencia',
      Icon: Percent,
      iconClass: 'bg-fuchsia-100 text-fuchsia-700 dark:bg-fuchsia-950 dark:text-fuchsia-300',
      value:
        d.capacity_load == null || Number.isNaN(d.capacity_load)
          ? '—'
          : `${d.capacity_load} %`,
    },
  ];

  return items;
}

const PRINCIPAL_IDS_ORDER = [
  'set_point',
  'temp_supply_1',
  'return_air',
  'evaporation_coil',
  'compress_coil_1',
  'capacity_load',
] as const;

function partitionDetalleItems(
  d: UltimoDatoDispositivo,
  codigo?: string | null,
  muestra?: DatoOficialHistorial | null
): {
  principal: DetalleItem[];
  extra: DetalleItem[];
} {
  const all = buildDetalleItems(d, codigo, muestra);
  const orderIdx = new Map<string, number>(
    PRINCIPAL_IDS_ORDER.map((id, i) => [id, i])
  );
  const principal = all
    .filter((i) => orderIdx.has(i.id))
    .sort((a, b) => orderIdx.get(a.id)! - orderIdx.get(b.id)!);
  const extra = all.filter((i) => !orderIdx.has(i.id));
  return { principal, extra };
}

function matchPassedDevice(
  state: unknown,
  imei: string,
  codigoParam: string
): DispositivoUltimoEstado | null {
  if (!imei) return null;
  const d = (state as { dispositivo?: DispositivoUltimoEstado } | null)
    ?.dispositivo;
  if (!d || d.imei !== imei) return null;
  if (codigoParam && d.codigo !== codigoParam) return null;
  return d;
}

export default function EquipoDetalle() {
  const t = useT();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const imei = searchParams.get('imei') ?? '';
  const codigoParam = searchParams.get('codigo') ?? '';
  const navigate = useNavigate();
  const { user } = useAuth();
  const tempUnidad = normalizeTemperaturaUnidad(user?.temperaturaUnidad);
  const [proyectos, setProyectos] = useState<Proyecto[]>([]);
  const [planoOpen, setPlanoOpen] = useState(false);
  const {
    findDispositivo,
    refreshFleet,
    upsertDispositivo,
    data: flotaData,
  } = useDispositivosFleet();
  const localNames = useMemo(() => readDeviceLocalNames(), []);
  const [muestraOficial, setMuestraOficial] = useState<DatoOficialHistorial | null>(null);
  const onMuestraReciente = useCallback((row: DatoOficialHistorial | null) => {
    setMuestraOficial(row);
  }, []);

  const passedDevice = useMemo(
    () => matchPassedDevice(location.state, imei, codigoParam),
    [location.state, imei, codigoParam]
  );

  const semilla =
    passedDevice ?? findDispositivo(imei, codigoParam || null);
  const [dispositivo, setDispositivo] = useState<DispositivoUltimoEstado | null>(
    semilla
  );
  const [loading, setLoading] = useState(semilla == null);
  const [conectado, setConectado] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshMensaje, setRefreshMensaje] = useState<string | null>(null);
  const [verMasAbierto, setVerMasAbierto] = useState(false);
  const [pestana, setPestana] = useState<'equipo' | 'incidentes'>('equipo');
  const [historialFocus, setHistorialFocus] = useState<{
    token: number;
    desdeIso: string;
    hastaIso: string;
  } | null>(null);
  const [recargaLecturas, setRecargaLecturas] = useState(0);

  const verEventoEnGraficaPrincipal = useCallback(
    (rango: { since: string; until: string }) => {
      setHistorialFocus({
        token: Date.now(),
        desdeIso: rango.since,
        hastaIso: rango.until,
      });
    },
    []
  );

  useEffect(() => {
    const desde = searchParams.get('desde');
    const hasta = searchParams.get('hasta');
    if (!desde || !hasta) return;
    const inicio = new Date(desde).getTime();
    const fin = new Date(hasta).getTime();
    if (Number.isNaN(inicio) || Number.isNaN(fin)) return;
    const hastaIso = fin <= inicio ? new Date(inicio + 60_000).toISOString() : hasta;
    setHistorialFocus({ token: Date.now(), desdeIso: desde, hastaIso });
  }, [searchParams]);

  const fetchDispositivoActual = useCallback(async (): Promise<DispositivoUltimoEstado | null> => {
    // Al abrir un equipo, recargamos la flota completa (actualiza listado en caché)
    // y devolvemos el dispositivo seleccionado.
    const response = await refreshFleet();
    if (response == null) return findDispositivo(imei, codigoParam || null);
    const matches = response.data.dispositivos.filter((row) => row.imei === imei);
    const found = codigoParam
      ? matches.find((row) => row.codigo === codigoParam) ?? null
      : matches.length === 1
        ? matches[0]
        : null;
    if (found) upsertDispositivo(found);
    return found;
  }, [refreshFleet, findDispositivo, upsertDispositivo, imei, codigoParam]);

  useEffect(() => {
    if (!user?.username || !imei) return;
    void postAuditEvent(user.username, {
      action: AUDIT_ACTIONS.DEVICE_VIEW_DETAIL,
      module: 'listado',
      summary: `Abrió detalle del equipo ${imei}`,
      targetId: imei,
      detail: { imei, codigo: codigoParam || undefined },
    });
  }, [user?.username, imei, codigoParam]);

  useEffect(() => {
    setConectado(false);
    const espera = window.setTimeout(() => setConectado(true), 1000);
    return () => window.clearTimeout(espera);
  }, [imei, codigoParam]);

  useEffect(() => {
    if (!imei) {
      setError('Falta el parámetro IMEI');
      setLoading(false);
      return;
    }

    const initial = passedDevice ?? findDispositivo(imei, codigoParam || null);
    if (initial) {
      setDispositivo(initial);
      setLoading(false);
      setError(null);
    } else {
      setLoading(true);
      setError(null);
    }

    let cancelled = false;
    (async () => {
      try {
        const found = await fetchDispositivoActual();
        if (cancelled) return;
        if (found) {
          syncDeviceAlarmsFromTelemetry([found]);
          setDispositivo(found);
          setError(null);
        } else if (!initial) {
          setError('No se encontró el equipo con ese IMEI y origen.');
          setDispositivo(null);
        }
      } catch (e) {
        if (!cancelled && !initial) {
          setError(e instanceof Error ? e.message : 'Error al cargar');
          setDispositivo(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
    // Solo al cambiar de equipo: refresca flota en vivo sin re-disparar por updates de caché
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imei, codigoParam]);

  const consultarActualizacion = useCallback(
    async (pantallaCompleta = false) => {
      if (!imei) return;
      setRefreshMensaje(null);
      if (pantallaCompleta) {
        setLoading(true);
        setError(null);
      } else {
        setRefreshing(true);
      }
      try {
        const found = await fetchDispositivoActual();
        if (!found) {
          setError('No se encontró el equipo con ese IMEI y origen.');
          return;
        }
        syncDeviceAlarmsFromTelemetry([found]);
        let sinCambios = false;
        setDispositivo((prev) => {
          if (
            prev != null &&
            telemetriaComparablePayload(prev) ===
              telemetriaComparablePayload(found)
          ) {
            sinCambios = true;
            return prev;
          }
          return found;
        });
        setRefreshMensaje(
          sinCambios ? 'Sin cambios respecto a la última lectura.' : null
        );
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Error al actualizar');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [imei, fetchDispositivoActual]
  );

  const alRegularizar = useCallback(() => {
    setRecargaLecturas((n) => n + 1);
    void consultarActualizacion(false);
  }, [consultarActualizacion]);

  const imeisRepetidos = useMemo(
    () => imeisDuplicados(flotaData?.data?.dispositivos ?? []),
    [flotaData]
  );

  useEffect(() => {
    if (!user?.username) return;
    let cancelled = false;
    void fetchProyectos(user.username)
      .then((list) => {
        if (!cancelled) setProyectos(list);
      })
      .catch(() => {
        if (!cancelled) setProyectos([]);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.username]);

  const ubicacionEquipo = useMemo(() => {
    if (!dispositivo) return undefined as UbicacionEnProyecto | undefined;
    const index = buildUbicacionIndex(
      proyectos,
      flotaData?.data?.dispositivos ?? []
    );
    return lookupUbicacion(index, dispositivo, imeisRepetidos);
  }, [proyectos, flotaData?.data?.dispositivos, dispositivo, imeisRepetidos]);
  const sinAcceso =
    dispositivo != null &&
    user != null &&
    !userMayAccessDispositivo(user, dispositivo, imeisRepetidos);

  const nombreMostrado = useMemo(() => {
    if (dispositivo == null) return '';
    const rk = deviceRowKey(dispositivo);
    return displayNameForDevice(
      user,
      dispositivo.imei,
      rk,
      localNames,
      SIN_ASIGNAR,
      imeisRepetidos.has(dispositivo.imei)
    );
  }, [dispositivo, user, localNames, imeisRepetidos]);

  const { principal: detallePrincipal, extra: detalleExtra } = useMemo(() => {
    if (dispositivo == null) return { principal: [], extra: [] };
    return partitionDetalleItems(
      dispositivo.ultimo_dato,
      dispositivo.codigo,
      muestraOficial
    );
  }, [dispositivo, muestraOficial]);

  const esLayoutReeferControl =
    dispositivo != null &&
    esEquipoConControlTemperatura(dispositivo.imei, dispositivo.codigo);
  const puedeMostrarControl = userMayControlTemperatura(user);
  const puedeMostrarAnalisis = userMayAnalisisTelemetria(user);
  const puedeIncidentes = userMayIncidentes(user);

  if (!imei) {
    return (
      <div className="space-y-4">
        <Button variant="outline" asChild>
          <Link to="/listado">
            <ArrowLeft className="h-4 w-4 mr-2" />
            {t('equipo.backToList')}
          </Link>
        </Button>
        <p className="text-muted-foreground">{t('equipo.invalidImei')}</p>
      </div>
    );
  }

  const mostrarOso = !conectado || (loading && dispositivo == null);

  if (!mostrarOso && (error || dispositivo == null)) {
    return (
      <div className="space-y-6">
        <Button variant="outline" asChild>
          <Link to="/listado">
            <ArrowLeft className="h-4 w-4 mr-2" />
            {t('equipo.backToList')}
          </Link>
        </Button>
        <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-6 flex items-start gap-3">
          <AlertCircle className="h-6 w-6 text-destructive shrink-0 mt-0.5" />
          <div>
            <p className="font-medium text-destructive">{error ?? t('equipo.notFound')}</p>
            <Button
              variant="link"
              className="px-0 h-auto mt-2"
              onClick={() => consultarActualizacion(true)}
            >
              {t('inicio.retry')}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (!mostrarOso && sinAcceso) {
    return (
      <div className="space-y-4">
        <Button variant="outline" asChild>
          <Link to="/listado">
            <ArrowLeft className="h-4 w-4 mr-2" />
            {t('equipo.backToList')}
          </Link>
        </Button>
        <p className="text-muted-foreground">{t('equipo.notFound')}</p>
      </div>
    );
  }

  if (dispositivo == null || sinAcceso) {
    return (
      <>
        <OsoVelo mensaje="Conectando con el dispositivo ..." />
        <div className="flex min-h-[40vh] items-center justify-center text-sm text-muted-foreground">
          {sinAcceso
            ? 'No tiene permiso para ver este equipo.'
            : 'Preparando el equipo…'}
        </div>
      </>
    );
  }

  const tituloPrincipal =
    nombreMostrado === SIN_ASIGNAR ? dispositivo.imei : nombreMostrado;
  const mostrarImeiSecundario =
    nombreMostrado !== SIN_ASIGNAR && nombreMostrado !== dispositivo.imei;
  const ud = dispositivo.ultimo_dato;
  const tieneUbicacion =
    ud.latitud != null &&
    ud.longitud != null &&
    !(ud.latitud === 0 && ud.longitud === 0);

  return (
    <>
      {mostrarOso && <OsoVelo mensaje="Conectando con el dispositivo ..." />}
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <Button variant="outline" asChild className="w-fit">
          <Link to="/listado">
            <ArrowLeft className="h-4 w-4 mr-2" />
            {t('equipo.backToList')}
          </Link>
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => consultarActualizacion(false)}
          disabled={refreshing}
          className="w-fit sm:ml-auto"
        >
          <RefreshCw
            className={cn('h-4 w-4 mr-2', refreshing && 'animate-spin')}
          />
          {t('equipo.refresh')}
        </Button>
      </div>

      {puedeIncidentes && (
        <Tabs value={pestana} onValueChange={(v) => setPestana(v as 'equipo' | 'incidentes')}>
          <TabsList>
            <TabsTrigger value="equipo">Equipo</TabsTrigger>
            <TabsTrigger value="incidentes">Incidentes</TabsTrigger>
          </TabsList>
        </Tabs>
      )}

      <div className={puedeIncidentes && pestana === 'incidentes' ? 'hidden' : 'contents'}>
      {ubicacionEquipo && (
        <div className="rounded-lg border bg-card px-4 py-3 flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted-foreground">{t('proyectos.project')}:</span>
          <ProyectoUbicacionBtn
            ubicacion={ubicacionEquipo}
            onOpen={() => setPlanoOpen(true)}
          />
        </div>
      )}
      {!esLayoutReeferControl && (
      <div className="rounded-xl border bg-card p-6 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-start gap-6">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Container className="h-8 w-8" />
          </div>
          <div className="flex-1 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight">{tituloPrincipal}</h1>
              {mostrarImeiSecundario && (
                <span className="text-sm text-muted-foreground font-mono">
                  IMEI {dispositivo.imei}
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-2 items-center text-sm">
              {dispositivo.codigo != null && (
                <Badge variant="outline" className="font-mono">
                  <Radio className="h-3 w-3 mr-1" />
                  {dispositivo.codigo}
                </Badge>
              )}
              <Badge
                className={cn(
                  dispositivo.estado_conexion === 'online' && 'bg-green-600',
                  dispositivo.estado_conexion === 'wait' && 'bg-yellow-600',
                  dispositivo.estado_conexion === 'offline' && 'bg-red-600'
                )}
              >
                {dispositivo.estado_conexion.toUpperCase()}
              </Badge>
              {dispositivo.en_defrost === true && (
                <Badge variant="secondary">Defrost</Badge>
              )}
              <MarcaRegularizacion at={dispositivo.regularizacion?.at} />
              <RegularizacionEquipo dispositivo={dispositivo} onActualizado={alRegularizar} />
              {tieneUbicacion && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2"
                  onClick={() =>
                    navigate(`/ubicanos?lat=${ud.latitud}&lng=${ud.longitud}`)
                  }
                >
                  <MapPin className="h-4 w-4 mr-1" />
                  Mapa
                </Button>
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              Última actualización:{' '}
              {dispositivo.ultima_actualizacion
                ? formatDateTimeInTz(
                    dispositivo.ultima_actualizacion,
                    resolveDisplayTimeZone(dispositivo.zona_horaria).iana
                  )
                : '—'}
              {dispositivo.minutos_desde_ultimo_dato != null && (
                <> · hace {dispositivo.minutos_desde_ultimo_dato} min</>
              )}
            </p>
            {refreshMensaje != null && (
              <p className="text-sm text-muted-foreground italic">{refreshMensaje}</p>
            )}
          </div>
        </div>
      </div>
      )}

      {esLayoutReeferControl ? (
        <EquipoDetalleIffLayout
          dispositivo={dispositivo}
          tituloPrincipal={tituloPrincipal}
          refreshMensaje={refreshMensaje}
          tieneUbicacion={tieneUbicacion}
          onMapa={() => navigate(`/ubicanos?lat=${ud.latitud}&lng=${ud.longitud}`)}
          onRefresh={() => void consultarActualizacion(false)}
          historialFocus={historialFocus}
          onVerEventoEnGrafica={verEventoEnGraficaPrincipal}
          mostrarControl={puedeMostrarControl}
          mostrarAnalisis={puedeMostrarAnalisis}
          recargaLecturas={recargaLecturas}
          onRegularizado={alRegularizar}
        />
      ) : (
        <>
      {extractActiveAlarmCodes(ud).length > 0 && (
        <DeviceAlarmasPanel ultimoDato={ud} />
      )}

      <div>
        <h2 className="text-lg font-semibold mb-2">Telemetría principal</h2>
        <p className="text-sm text-muted-foreground mb-4">
          Set temperatura, suministro, retorno, evaporador, compresor y potencia.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {detallePrincipal.map((item) => (
            <Card
              key={item.id}
              className="overflow-hidden transition-shadow hover:shadow-md border-primary/15"
            >
              <CardContent className="p-5 flex gap-4 items-start">
                <div
                  className={cn(
                    'flex h-16 w-16 shrink-0 items-center justify-center rounded-xl',
                    item.iconClass
                  )}
                >
                  <item.Icon className="h-8 w-8" />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    {item.label}
                  </p>
                  <p className="text-2xl font-semibold tabular-nums leading-tight break-words">
                    {item.value}
                  </p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {detalleExtra.length > 0 && (
          <div className="mt-6 space-y-4">
            <Button
              variant="outline"
              className="w-full sm:w-auto"
              onClick={() => setVerMasAbierto((v) => !v)}
            >
              {verMasAbierto ? (
                <>
                  <ChevronUp className="h-4 w-4 mr-2" />
                  Ver menos
                </>
              ) : (
                <>
                  <ChevronDown className="h-4 w-4 mr-2" />
                  Ver más datos
                </>
              )}
            </Button>
            {verMasAbierto && (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 pt-2">
                {detalleExtra.map((item) => (
                  <Card
                    key={item.id}
                    className="overflow-hidden transition-shadow hover:shadow-md"
                  >
                    <CardContent className="p-4 flex gap-4 items-start">
                      <div
                        className={cn(
                          'flex h-14 w-14 shrink-0 items-center justify-center rounded-xl',
                          item.iconClass
                        )}
                      >
                        <item.Icon className="h-7 w-7" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                          {item.label}
                        </p>
                        <p className="text-xl font-semibold tabular-nums leading-tight break-words">
                          {item.value}
                        </p>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {dispositivoTieneHistorialOficial(dispositivo.codigo) && (
        <>
          <HistorialOficialDetalle
            imei={dispositivo.imei}
            codigo={dispositivo.codigo}
            nombreContenedor={tituloPrincipal}
            focusRango={historialFocus}
            zonaHoraria={dispositivo.zona_horaria}
            onMuestraReciente={onMuestraReciente}
            recargaLecturas={recargaLecturas}
          />
          {puedeMostrarAnalisis && dispositivo.codigo != null && (
            <AnalisisTelemetriaPanel
              imei={dispositivo.imei}
              codigo={dispositivo.codigo}
              nombreContenedor={tituloPrincipal}
              setPointInicial={dispositivo.ultimo_dato?.set_point ?? null}
              onVerEnGraficaPrincipal={verEventoEnGraficaPrincipal}
            />
          )}
        </>
      )}
        </>
      )}
      </div>
      {puedeIncidentes && pestana === 'incidentes' && (
        <IncidentePanel
          device={{
            rowKey: deviceRowKey(dispositivo),
            imei: dispositivo.imei,
            codigo: String(dispositivo.codigo ?? ''),
            nombreAsignado: tituloPrincipal,
          }}
        />
      )}
      <PlanoUbicacionModal
        open={planoOpen && ubicacionEquipo != null}
        onOpenChange={setPlanoOpen}
        ubicacion={ubicacionEquipo ?? null}
        dispositivos={flotaData?.data?.dispositivos ?? [dispositivo]}
        tempUnidad={tempUnidad}
        deviceLabel={tituloPrincipal}
      />
    </div>
    </>
  );
}
