import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { useAuth } from '../AuthContext';
import { useDispositivosFleet } from '../DispositivosFleetContext';
import { fetchDeviceAlertConfigMap } from '../modules/correo/correoServerApi';
import { nombrePlataformaForDevice } from '../modules/correo/deviceNamesSync';
import {
  evaluarEstadoRangoListado,
  isEquipoApagado,
  isEquipoEncendido,
} from '../modules/correo/rangoTemperatura';
import type { DeviceAlertConfig } from '../modules/correo/types';
import type { DispositivoUltimoEstado } from '../types';
import { userIsSuperAdmin } from '../modules/usuario/userPermissions';
import { readDeviceLocalNames } from '../lib/deviceLocalNames';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table';
import { Power, Thermometer, TrendingDown, WifiOff } from 'lucide-react';
import { useT } from '../i18n';

type FiltroVivo = 'all' | 'off' | 'on' | 'fuera_rango' | 'cobertura';
type FiltroEvento = 'todos' | 'fuera_rango' | 'apagado' | 'cobertura_inestable' | 'cambio_set';

interface EventoFlota {
  id: number;
  rowKey: string;
  imei: string;
  codigo: string | null;
  nombre: string;
  tipo: FiltroEvento | string;
  desde: string;
  hasta: string;
  abierto: boolean;
  setPoint: number | null;
  setAnterior: number | null;
  margenBajo: number | null;
  margenAlto: number | null;
  lectura: string | null;
}

const COBERTURA_MIN = 120;
const PAGE_SIZE = 30;

function Paginador({
  pagina,
  total,
  onChange,
}: {
  pagina: number;
  total: number;
  onChange: (n: number) => void;
}) {
  const paginas = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const segura = Math.min(Math.max(pagina, 1), paginas);
  const desde = total === 0 ? 0 : (segura - 1) * PAGE_SIZE + 1;
  const hasta = Math.min(segura * PAGE_SIZE, total);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
      <span className="text-muted-foreground">
        Mostrando {desde}–{hasta} de {total}
      </span>
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" size="sm" disabled={segura <= 1} onClick={() => onChange(segura - 1)}>
          Anterior
        </Button>
        <span className="tabular-nums">{segura} / {paginas}</span>
        <Button type="button" variant="outline" size="sm" disabled={segura >= paginas} onClick={() => onChange(segura + 1)}>
          Siguiente
        </Button>
      </div>
    </div>
  );
}

const FILTROS_EVENTO: { id: FiltroEvento; label: string }[] = [
  { id: 'todos', label: 'Todos' },
  { id: 'fuera_rango', label: 'Fuera de rango' },
  { id: 'apagado', label: 'Apagado' },
  { id: 'cobertura_inestable', label: 'Cobertura inestable' },
  { id: 'cambio_set', label: 'Cambio de set' },
];

function sessionHeaders(): HeadersInit {
  const h: Record<string, string> = {};
  try {
    const raw = localStorage.getItem('ztrack_user');
    if (!raw) return h;
    const user = JSON.parse(raw) as { username?: string; superUser?: boolean; category?: string };
    if (user.username?.trim()) h['X-ZTrack-User'] = user.username.trim();
    if (user.superUser === true || user.category === 'superadmin') h['X-ZTrack-Super-User'] = 'true';
  } catch {
    /* sin sesión */
  }
  return h;
}

function filaKey(d: DispositivoUltimoEstado): string {
  return d.codigo != null ? `${d.codigo}-${d.imei}` : d.imei;
}

function edadMinutos(d: DispositivoUltimoEstado): number | null {
  if (d.minutos_desde_ultimo_dato != null && Number.isFinite(d.minutos_desde_ultimo_dato)) {
    return d.minutos_desde_ultimo_dato;
  }
  if (!d.ultima_actualizacion) return null;
  const ms = new Date(d.ultima_actualizacion).getTime();
  if (Number.isNaN(ms)) return null;
  return (Date.now() - ms) / 60000;
}

function coberturaInestable(d: DispositivoUltimoEstado): boolean {
  const min = edadMinutos(d);
  return min == null || min > COBERTURA_MIN;
}

function numTexto(value: number | null | undefined, decimales = 1): string {
  if (value == null || Number.isNaN(Number(value))) return '-';
  return Number(value).toFixed(decimales);
}

function cuando(iso: string | null | undefined): string {
  if (!iso) return '-';
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return '-';
  return fecha.toLocaleString('es-PE', { timeZone: 'America/Lima', hourCycle: 'h23' });
}

function tonoEvento(tipo: string): string {
  if (tipo === 'cobertura_inestable') return 'bg-orange-50 text-orange-900';
  if (tipo === 'cambio_set') return 'bg-sky-50 text-sky-900';
  if (tipo === 'apagado' || tipo === 'fuera_rango') return 'bg-red-50 text-red-900';
  return '';
}

function tituloEvento(tipo: string): string {
  if (tipo === 'fuera_rango') return 'Fuera de rango';
  if (tipo === 'apagado') return 'Apagado';
  if (tipo === 'cobertura_inestable') return 'Cobertura inestable';
  if (tipo === 'cambio_set') return 'Cambio de set';
  return tipo;
}

export default function Monitoreo() {
  const t = useT();
  const navigate = useNavigate();
  const { user } = useAuth();
  const esSuper = userIsSuperAdmin(user);
  const { data, loading, error, ensureFleet } = useDispositivosFleet();
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<FiltroVivo>('all');
  const [configs, setConfigs] = useState<Record<string, DeviceAlertConfig>>({});
  const [eventos, setEventos] = useState<EventoFlota[]>([]);
  const [periodoEventos, setPeriodoEventos] = useState<'ultimos-60' | '7-dias' | 'fechas'>('ultimos-60');
  const [filtroEvento, setFiltroEvento] = useState<FiltroEvento>('todos');
  const [buscaEvento, setBuscaEvento] = useState('');
  const [desdeFecha, setDesdeFecha] = useState('');
  const [hastaFecha, setHastaFecha] = useState('');
  const [fechasAplicadas, setFechasAplicadas] = useState<{ desde: string; hasta: string } | null>(null);
  const [eventosError, setEventosError] = useState<string | null>(null);
  const [paginaEquipos, setPaginaEquipos] = useState(1);
  const [paginaEventos, setPaginaEventos] = useState(1);

  useEffect(() => {
    void ensureFleet();
  }, [ensureFleet]);

  useEffect(() => {
    void fetchDeviceAlertConfigMap()
      .then(setConfigs)
      .catch(() => setConfigs({}));
  }, []);

  useEffect(() => {
    if (!esSuper) return;
    const q = buscaEvento.trim();
    const tipo = filtroEvento === 'todos' ? '' : filtroEvento;
    const params = new URLSearchParams();
    if (tipo) params.set('tipo', tipo);
    if (q) params.set('q', q);
    if (fechasAplicadas?.desde) params.set('desde', fechasAplicadas.desde);
    if (fechasAplicadas?.hasta) params.set('hasta', fechasAplicadas.hasta);
    params.set('limite', fechasAplicadas || q ? '500' : '60');
    const timer = window.setTimeout(() => {
      void fetch(`/reefer/api/correo/dashboard/monitoreo/eventos?${params}`, { headers: sessionHeaders() })
        .then(async (res) => {
          const text = await res.text();
          let body: {
            ok?: boolean;
            error?: string;
            data?: { eventos?: EventoFlota[]; periodo?: 'ultimos-60' | '7-dias' | 'fechas' };
          } = {};
          try {
            body = text ? JSON.parse(text) : {};
          } catch {
            throw new Error(res.ok ? 'Respuesta inválida' : `Error ${res.status}`);
          }
          if (!res.ok || body.ok === false) throw new Error(body.error || `Error ${res.status}`);
          setEventos(body.data?.eventos ?? []);
          setPeriodoEventos(body.data?.periodo === '7-dias' || body.data?.periodo === 'fechas' ? body.data.periodo : 'ultimos-60');
          setPaginaEventos(1);
          setEventosError(null);
        })
        .catch((e: unknown) => {
          setEventosError(e instanceof Error ? e.message : 'No se pudieron leer los eventos');
        });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [esSuper, filtroEvento, buscaEvento, fechasAplicadas]);

  useEffect(() => {
    setPaginaEquipos(1);
  }, [busca, filtro]);

  const nombres = useMemo(() => readDeviceLocalNames(), [data]);
  const equipos = data?.data.dispositivos ?? [];

  const filas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return equipos
      .map((d) => {
        const nombre = nombrePlataformaForDevice(user, d, nombres);
        const estado = evaluarEstadoRangoListado(d, configs[filaKey(d)]);
        const cobertura = coberturaInestable(d);
        return { d, nombre, estado, cobertura };
      })
      .filter((fila) => {
        if (filtro === 'off' && isEquipoApagado(fila.d) !== true) return false;
        if (filtro === 'on' && isEquipoEncendido(fila.d) !== true) return false;
        if (filtro === 'fuera_rango' && fila.estado !== 'fuera') return false;
        if (filtro === 'cobertura' && !fila.cobertura) return false;
        if (!q) return true;
        const texto = `${fila.nombre} ${fila.d.imei} ${fila.d.codigo ?? ''}`.toLowerCase();
        return texto.includes(q);
      });
  }, [equipos, busca, filtro, configs, nombres, user]);

  const paginasEquipos = Math.max(1, Math.ceil(filas.length / PAGE_SIZE));
  const paginaEquiposSegura = Math.min(paginaEquipos, paginasEquipos);
  const filasPagina = filas.slice((paginaEquiposSegura - 1) * PAGE_SIZE, paginaEquiposSegura * PAGE_SIZE);
  const paginasEventos = Math.max(1, Math.ceil(eventos.length / PAGE_SIZE));
  const paginaEventosSegura = Math.min(paginaEventos, paginasEventos);
  const eventosPagina = eventos.slice((paginaEventosSegura - 1) * PAGE_SIZE, paginaEventosSegura * PAGE_SIZE);

  function aplicarFechas() {
    if (desdeFecha && hastaFecha && desdeFecha > hastaFecha) {
      setEventosError('La fecha inicial tiene que ser anterior a la final.');
      return;
    }
    if (!desdeFecha && !hastaFecha) {
      setFechasAplicadas(null);
      return;
    }
    setEventosError(null);
    setFechasAplicadas({ desde: desdeFecha, hasta: hastaFecha });
  }

  const totales = useMemo(() => {
    let off = 0;
    let on = 0;
    let fuera = 0;
    let cobertura = 0;
    for (const d of equipos) {
      if (isEquipoApagado(d) === true) off += 1;
      if (isEquipoEncendido(d) === true) on += 1;
      if (evaluarEstadoRangoListado(d, configs[filaKey(d)]) === 'fuera') fuera += 1;
      if (coberturaInestable(d)) cobertura += 1;
    }
    return { total: equipos.length, off, on, fuera, cobertura };
  }, [equipos, configs]);

  function abrirEquipo(d: DispositivoUltimoEstado, rango?: { desde: string; hasta: string }) {
    const params = new URLSearchParams({ imei: d.imei });
    if (d.codigo) params.set('codigo', d.codigo);
    if (rango) {
      params.set('desde', rango.desde);
      params.set('hasta', rango.hasta);
    }
    navigate(`/listado/detalle?${params}`);
  }

  function abrirEvento(ev: EventoFlota) {
    const fin = new Date(ev.hasta).getTime();
    const ini = new Date(ev.desde).getTime();
    const desde =
      Number.isFinite(fin) && Number.isFinite(ini) && fin - ini < 30 * 60_000
        ? new Date(fin - 30 * 60_000).toISOString()
        : ev.desde;
    const params = new URLSearchParams({ imei: ev.imei, desde, hasta: ev.hasta });
    if (ev.codigo) params.set('codigo', ev.codigo);
    navigate(`/listado/detalle?${params}`);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">{t('monitoreo.title')}</h1>
        <p className="text-muted-foreground mt-1">
          Última lectura de la flota y, para superadmin, los eventos detectados desde que este registro está activo.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
        <Card className={filtro === 'all' ? 'ring-2 ring-blue-600' : 'cursor-pointer'} onClick={() => setFiltro('all')}>
          <CardHeader className="pb-2"><CardTitle className="text-sm font-medium">Total equipos</CardTitle></CardHeader>
          <CardContent><div className="text-2xl font-bold">{totales.total}</div></CardContent>
        </Card>
        <Card className={`cursor-pointer ${filtro === 'off' ? 'ring-2 ring-blue-600' : ''}`} onClick={() => setFiltro('off')}>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Apagados</CardTitle>
            <Power className="h-4 w-4" />
          </CardHeader>
          <CardContent><div className="text-2xl font-bold">{totales.off}</div></CardContent>
        </Card>
        <Card className={`cursor-pointer ${filtro === 'on' ? 'ring-2 ring-blue-600' : ''}`} onClick={() => setFiltro('on')}>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Encendidos</CardTitle>
            <Power className="h-4 w-4 text-emerald-600" />
          </CardHeader>
          <CardContent><div className="text-2xl font-bold">{totales.on}</div></CardContent>
        </Card>
        <Card className={`cursor-pointer ${filtro === 'fuera_rango' ? 'ring-2 ring-blue-600' : ''}`} onClick={() => setFiltro('fuera_rango')}>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Fuera de rango</CardTitle>
            <TrendingDown className="h-4 w-4 text-red-600" />
          </CardHeader>
          <CardContent><div className="text-2xl font-bold">{totales.fuera}</div></CardContent>
        </Card>
        <Card className={`cursor-pointer ${filtro === 'cobertura' ? 'ring-2 ring-blue-600' : ''}`} onClick={() => setFiltro('cobertura')}>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Cobertura inestable</CardTitle>
            <WifiOff className="h-4 w-4 text-orange-600" />
          </CardHeader>
          <CardContent><div className="text-2xl font-bold">{totales.cobertura}</div></CardContent>
        </Card>
      </div>

      <Input
        className="max-w-md"
        placeholder="Buscar por nombre o IMEI"
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
      />
      {loading && <p className="text-sm text-muted-foreground">Cargando flota…</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}

      <Paginador pagina={paginaEquiposSegura} total={filas.length} onChange={setPaginaEquipos} />
      <div className="border rounded-lg overflow-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Equipo</TableHead>
              <TableHead>Origen</TableHead>
              <TableHead>Set</TableHead>
              <TableHead>Suministro</TableHead>
              <TableHead>Retorno</TableHead>
              <TableHead>Evaporador</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead>Última conexión</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filasPagina.map(({ d, nombre, estado, cobertura }) => (
              <TableRow key={filaKey(d)} className="cursor-pointer" onClick={() => abrirEquipo(d)}>
                <TableCell>
                  <div className="font-medium">{nombre}</div>
                  <div className="font-mono text-xs text-muted-foreground">{d.imei}</div>
                </TableCell>
                <TableCell>{d.codigo ?? '-'}</TableCell>
                <TableCell>{numTexto(d.ultimo_dato?.set_point)}</TableCell>
                <TableCell>{numTexto(d.ultimo_dato?.temp_supply_1)}</TableCell>
                <TableCell>{numTexto(d.ultimo_dato?.return_air)}</TableCell>
                <TableCell>{numTexto(d.ultimo_dato?.evaporation_coil)}</TableCell>
                <TableCell>
                  {cobertura ? (
                    <Badge className="bg-orange-600">Cobertura inestable</Badge>
                  ) : estado === 'apagado' ? (
                    <Badge variant="destructive">Apagado</Badge>
                  ) : estado === 'fuera' ? (
                    <Badge variant="destructive">Fuera de rango</Badge>
                  ) : estado === 'normal' ? (
                    <Badge className="bg-emerald-600">En rango</Badge>
                  ) : (
                    <Badge variant="outline">-</Badge>
                  )}
                </TableCell>
                <TableCell className="text-sm">{cuando(d.ultima_actualizacion)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {esSuper && (
        <section className="space-y-3">
          <div>
            <h2 className="text-xl font-semibold flex items-center gap-2">
              <Thermometer className="h-5 w-5" />
              Eventos detectados
            </h2>
            <p className="text-sm text-muted-foreground">
              {periodoEventos === 'fechas'
                ? 'Eventos del rango de fechas indicado.'
                : periodoEventos === '7-dias'
                  ? 'Al buscar un equipo se cargan sus eventos de los últimos 7 días.'
                  : 'Se cargan solo los últimos 60 eventos. Para ver más atrás, busque por fecha.'}
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <Input
              className="w-64"
              placeholder="Buscar equipo"
              value={buscaEvento}
              onChange={(e) => setBuscaEvento(e.target.value)}
            />
            <label className="text-xs text-muted-foreground">
              Desde
              <Input type="date" value={desdeFecha} onChange={(e) => setDesdeFecha(e.target.value)} />
            </label>
            <label className="text-xs text-muted-foreground">
              Hasta
              <Input type="date" value={hastaFecha} onChange={(e) => setHastaFecha(e.target.value)} />
            </label>
            <Button type="button" variant="outline" onClick={aplicarFechas}>
              Buscar por fecha
            </Button>
            {fechasAplicadas && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setFechasAplicadas(null);
                  setDesdeFecha('');
                  setHastaFecha('');
                }}
              >
                Quitar fechas
              </Button>
            )}
            {FILTROS_EVENTO.map((op) => (
              <Button
                key={op.id}
                type="button"
                variant={filtroEvento === op.id ? 'default' : 'outline'}
                onClick={() => setFiltroEvento(op.id)}
              >
                {op.label}
              </Button>
            ))}
          </div>
          {eventosError && <p className="text-sm text-red-600">{eventosError}</p>}
          {eventos.length === 0 && !eventosError && (
            <p className="text-sm text-muted-foreground">
              Todavía no hay eventos. Aparecen cuando la sincronización vuelva a leer la flota.
            </p>
          )}
          {eventos.length > 0 && (
            <>
            <Paginador pagina={paginaEventosSegura} total={eventos.length} onChange={setPaginaEventos} />
            <div className="border rounded-lg overflow-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Equipo</TableHead>
                    <TableHead>Evento</TableHead>
                    <TableHead>Desde</TableHead>
                    <TableHead>Hasta</TableHead>
                    <TableHead>Set</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {eventosPagina.map((ev) => (
                    <TableRow
                      key={ev.id}
                      className={`cursor-pointer ${tonoEvento(ev.tipo)}`}
                      onClick={() => abrirEvento(ev)}
                    >
                      <TableCell>
                        <div className="font-medium">{ev.nombre}</div>
                        <div className="font-mono text-xs opacity-70">{ev.codigo ?? '-'} · {ev.imei}</div>
                      </TableCell>
                      <TableCell className="font-semibold">
                        {tituloEvento(ev.tipo)}
                        {ev.abierto ? ' · sigue' : ''}
                      </TableCell>
                      <TableCell className="text-sm">{cuando(ev.desde)}</TableCell>
                      <TableCell className="text-sm">{cuando(ev.hasta)}</TableCell>
                      <TableCell className="text-sm">
                        {ev.tipo === 'cambio_set'
                          ? `${numTexto(ev.setAnterior)} → ${numTexto(ev.setPoint)}`
                          : numTexto(ev.setPoint)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
