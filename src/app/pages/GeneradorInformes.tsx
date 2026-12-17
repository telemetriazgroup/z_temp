import React, { useEffect, useMemo, useState } from 'react';
import { FileDown, Loader2, Search } from 'lucide-react';
import { useAuth } from '../AuthContext';
import { useLocale, useT } from '../i18n';
import { displayNameForDevice, userMayAccessDispositivo } from '../modules/usuario';
import { imeisDuplicados } from '../modules/administracion/asignacionEquipo';
import { readDeviceLocalNames, refreshDeviceNamesFromServer } from '../lib/deviceLocalNames';
import {
  deltaCelsiusToDisplay,
  deltaDisplayToCelsius,
  formatTemperatura,
  normalizeTemperaturaUnidad,
  unidadSimbolo,
} from '../lib/temperatureUnit';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select';
import {
  descargarArchivoInforme,
  fetchEquiposInforme,
  fetchInformeJob,
  generarInforme,
  type EquipoInforme,
  type InformeJob,
} from '../modules/informe/informeApi';

const SIN_ASIGNAR = 'SIN ASIGNAR';
const DEFAULT_TOLERANCIA_C = 9;

function rowKeyOf(equipo: EquipoInforme): string {
  return equipo.codigo ? `${equipo.codigo}-${equipo.imei}` : equipo.imei;
}

function todayIso(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function daysAgo(n: number): string {
  const d = new Date(Date.now() - n * 86400000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

function defaultToleranceDisplay(unit: 'C' | 'F'): string {
  const v = deltaCelsiusToDisplay(DEFAULT_TOLERANCIA_C, unit);
  if (v == null) return String(DEFAULT_TOLERANCIA_C);
  return unit === 'F' ? String(Math.round(v * 10) / 10) : String(v);
}

export default function GeneradorInformes() {
  const t = useT();
  const { locale } = useLocale();
  const { user } = useAuth();
  const tempUnidad = normalizeTemperaturaUnidad(user?.temperaturaUnidad);
  const unassignedLabel = t('informes.unassigned');

  const [equipos, setEquipos] = useState<EquipoInforme[]>([]);
  const [flotaCargada, setFlotaCargada] = useState(false);
  const [nombresListos, setNombresListos] = useState(0);
  const [busqueda, setBusqueda] = useState('');
  const [equipoKey, setEquipoKey] = useState('');
  const [nombreLibre, setNombreLibre] = useState('');
  const [desde, setDesde] = useState(daysAgo(7));
  const [hasta, setHasta] = useState(todayIso());
  const [idioma, setIdioma] = useState(locale === 'en' ? 'en' : 'es');
  const [reconstruir, setReconstruir] = useState(true);
  const [tolerancia, setTolerancia] = useState(() =>
    defaultToleranceDisplay(tempUnidad)
  );
  const [job, setJob] = useState<InformeJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setIdioma((prev) => {
      if (prev === 'ambos') return prev;
      return locale === 'en' ? 'en' : 'es';
    });
  }, [locale]);

  useEffect(() => {
    setTolerancia(defaultToleranceDisplay(tempUnidad));
  }, [tempUnidad]);

  useEffect(() => {
    void fetchEquiposInforme()
      .then(setEquipos)
      .catch((e) =>
        setError(e instanceof Error ? e.message : t('informes.loadFleetError'))
      )
      .finally(() => setFlotaCargada(true));
    void refreshDeviceNamesFromServer()
      .catch(() => {})
      .finally(() => setNombresListos((n) => n + 1));
  }, [t]);

  useEffect(() => {
    if (!job || job.status === 'done' || job.status === 'error') return;
    const timer = window.setInterval(() => {
      void fetchInformeJob(job.id)
        .then(setJob)
        .catch((e) =>
          setError(e instanceof Error ? e.message : t('informes.pollError'))
        );
    }, 2000);
    return () => window.clearInterval(timer);
  }, [job?.id, job?.status, t]);

  const localNames = useMemo(() => readDeviceLocalNames(), [nombresListos, user]);
  const flota = useMemo(() => {
    const repetidos = imeisDuplicados(equipos);
    return equipos.filter((e) => userMayAccessDispositivo(user, e, repetidos));
  }, [equipos, user]);

  const nombreAsignado = (equipo: EquipoInforme): string | null => {
    const shown = displayNameForDevice(
      user,
      equipo.imei,
      rowKeyOf(equipo),
      localNames,
      SIN_ASIGNAR
    );
    if (shown !== SIN_ASIGNAR) return shown;
    return equipo.nombre;
  };

  const displayAssigned = (nombre: string | null | undefined): string =>
    !nombre || nombre === SIN_ASIGNAR ? unassignedLabel : nombre;

  const equipo = flota.find((e) => `${e.codigo}|${e.imei}` === equipoKey) ?? null;
  const nombreLigado = equipo ? nombreAsignado(equipo) : null;
  const nombreInforme = nombreLigado || nombreLibre.trim();

  const coincidencias = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (q.length < 1) return [];
    return flota
      .filter((e) => {
        const nombre = (nombreAsignado(e) ?? SIN_ASIGNAR).toLowerCase();
        return (
          e.imei.toLowerCase().includes(q) ||
          (e.codigo ?? '').toLowerCase().includes(q) ||
          nombre.includes(q)
        );
      })
      .slice(0, 20);
  }, [busqueda, flota, localNames, user]);

  const generar = async () => {
    if (!equipo) {
      setError(t('informes.pickEquipmentError'));
      return;
    }
    if (!nombreInforme) {
      setError(t('informes.nameRequiredError'));
      return;
    }
    const toleranciaC = deltaDisplayToCelsius(tolerancia, tempUnidad);
    if (toleranciaC == null || toleranciaC < 0) {
      setError(t('informes.generateError'));
      return;
    }
    setBusy(true);
    setError(null);
    setJob(null);
    try {
      const id = await generarInforme({
        imei: equipo.imei,
        codigo: equipo.codigo,
        nombre: nombreInforme,
        desde,
        hasta,
        idioma,
        tolerancia: toleranciaC,
        reconstruir,
      });
      setJob(await fetchInformeJob(id));
    } catch (e) {
      setError(e instanceof Error ? e.message : t('informes.generateError'));
    } finally {
      setBusy(false);
    }
  };

  const archivos = [
    ...(job?.result?.pdfs ?? []),
    job?.result?.datos,
    job?.result?.resumen,
    job?.result?.huecos_csv,
  ].filter((x): x is string => Boolean(x));

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <div>
        <h1 className="text-2xl font-semibold">{t('informes.title')}</h1>
        <p className="text-sm text-muted-foreground">{t('informes.subtitle')}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t('informes.equipmentPeriod')}</CardTitle>
          <CardDescription>{t('informes.bandHint')}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1 sm:col-span-2">
            <Label>{t('informes.equipment')}</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder={t('informes.searchPlaceholder')}
                className="pl-9"
                autoComplete="off"
              />
            </div>
            {equipo && (
              <p className="text-sm">
                <span className="font-medium">
                  {displayAssigned(nombreLigado)}
                </span>
                <span className="text-muted-foreground">
                  {' '}
                  · {equipo.codigo} · {equipo.imei}
                </span>
                <button
                  type="button"
                  className="ml-2 text-xs underline text-muted-foreground"
                  onClick={() => {
                    setEquipoKey('');
                    setNombreLibre('');
                  }}
                >
                  {t('informes.remove')}
                </button>
              </p>
            )}
            {equipos.length > 0 && flota.length === 0 && (
              <p className="text-sm text-muted-foreground">
                {t('informes.noFleetForAccount')}
              </p>
            )}
            {flotaCargada && equipos.length === 0 && (
              <p className="text-sm text-muted-foreground">
                {t('informes.noAssignedDevices')}
              </p>
            )}
            {busqueda.trim().length > 0 && (
              <ul className="max-h-52 overflow-y-auto rounded-md border divide-y">
                {coincidencias.length === 0 && (
                  <li className="p-3 text-sm text-muted-foreground">
                    {t('informes.noMatch')}
                  </li>
                )}
                {coincidencias.map((e) => {
                  const asignado = nombreAsignado(e);
                  const key = `${e.codigo}|${e.imei}`;
                  return (
                    <li key={key}>
                      <button
                        type="button"
                        className="w-full px-3 py-2 text-left text-sm hover:bg-accent"
                        onClick={() => {
                          setEquipoKey(key);
                          setNombreLibre('');
                          setBusqueda('');
                        }}
                      >
                        <span className="block truncate">
                          {displayAssigned(asignado)}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {e.codigo} · {e.imei}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          <div className="grid gap-1 sm:col-span-2">
            <Label>{t('informes.reportName')}</Label>
            <Input
              value={equipo ? (nombreLigado ?? nombreLibre) : ''}
              disabled={!equipo || nombreLigado != null}
              onChange={(e) => setNombreLibre(e.target.value)}
              placeholder={
                !equipo
                  ? t('informes.pickEquipment')
                  : nombreLigado
                    ? undefined
                    : t('informes.noTelemetryName')
              }
            />
            {equipo && (
              <p className="text-[11px] text-muted-foreground">
                {nombreLigado
                  ? t('informes.nameFromTelemetry')
                  : t('informes.nameWriteHint')}
              </p>
            )}
          </div>
          <div className="grid gap-1">
            <Label>{t('informes.from')}</Label>
            <Input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
          </div>
          <div className="grid gap-1">
            <Label>{t('informes.to')}</Label>
            <Input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
          </div>
          <div className="grid gap-1">
            <Label>{t('informes.language')}</Label>
            <Select value={idioma} onValueChange={setIdioma}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="es">{t('informes.langEs')}</SelectItem>
                <SelectItem value="en">{t('informes.langEn')}</SelectItem>
                <SelectItem value="ambos">{t('informes.langBoth')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1">
            <Label>
              {t('informes.tolerance', { unit: unidadSimbolo(tempUnidad) })}
            </Label>
            <Input
              type="number"
              min={0}
              step={0.5}
              value={tolerancia}
              onChange={(e) => setTolerancia(e.target.value)}
            />
          </div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input
              type="checkbox"
              checked={reconstruir}
              onChange={(e) => setReconstruir(e.target.checked)}
            />
            {t('informes.fillGaps')}
          </label>
          <div className="sm:col-span-2">
            <Button onClick={() => void generar()} disabled={busy || job?.status === 'running'}>
              {(busy || job?.status === 'running' || job?.status === 'queued') && (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              )}
              {t('informes.generate')}
            </Button>
          </div>
          {error && <p className="text-sm text-destructive sm:col-span-2">{error}</p>}
        </CardContent>
      </Card>

      {job && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {job.status === 'done'
                ? t('informes.ready')
                : job.status === 'error'
                  ? t('informes.failed')
                  : t('informes.generating')}
            </CardTitle>
            {job.result && (
              <CardDescription>
                {t('informes.resultSummary', {
                  days: job.result.dias,
                  samples: job.result.registros,
                  set: formatTemperatura(job.result.set_point, tempUnidad),
                  pct: job.result.cumplimiento?.toFixed(1),
                  hours: job.result.horas_en_rango_prom?.toFixed(1),
                })}
                {job.result.filas_reconstruidas
                  ? t('informes.trendSamples', {
                      n: job.result.filas_reconstruidas,
                    })
                  : ''}
              </CardDescription>
            )}
          </CardHeader>
          <CardContent className="space-y-3">
            {job.error && <p className="text-sm text-destructive">{job.error}</p>}
            <ul className="space-y-2">
              {archivos.map((nombreArchivo) => (
                <li key={nombreArchivo}>
                  <button
                    type="button"
                    className="inline-flex items-center gap-2 text-sm underline"
                    onClick={() =>
                      void descargarArchivoInforme(job.id, nombreArchivo).catch((e) =>
                        setError(
                          e instanceof Error ? e.message : t('informes.downloadError')
                        )
                      )
                    }
                  >
                    <FileDown className="h-4 w-4" />
                    {nombreArchivo}
                  </button>
                </li>
              ))}
            </ul>
            {job.log.length > 0 && (
              <pre className="max-h-48 overflow-auto rounded bg-muted p-3 text-xs">
                {job.log.join('\n')}
              </pre>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
