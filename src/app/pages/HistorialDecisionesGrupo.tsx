import React, { useEffect, useMemo, useState } from 'react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';

type AccionLogica = { id: string; label: string; detalle: string };
type TipoLogica = { id: string; nombre: string; puntos: string[] };
type ResumenLogica = {
  titulo: string;
  objetivo: string;
  tipos: TipoLogica[];
  accionesEnHistorial: AccionLogica[];
  afinado: string;
  avisoUrgente?: string;
};

type Decision = {
  id: string;
  at: string;
  username: string;
  accion: string;
  accionLabel: string;
  texto: string;
};

type EquipoDecision = {
  id: string;
  rowKey: string;
  imei: string | null;
  codigo: string | null;
  nombre: string | null;
  estado: string;
  solucion: string | null;
  creadoEn: string;
  cerradoEn: string | null;
  alertaSuspendida: boolean;
  vivo: {
    prealerta: { etapa?: number; distancia?: number; proximaRevision?: string } | null;
    episodio: { kind?: string; since?: string } | null;
    abierto: string | null;
    grave: boolean;
  };
  decisiones: Decision[];
};

type Payload = {
  resumen: ResumenLogica;
  equipos: EquipoDecision[];
  aviso?: string;
};

function headers(): HeadersInit {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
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

function momento(iso: string | null | undefined): string {
  if (!iso) return '—';
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return '—';
  return new Intl.DateTimeFormat('es-PE', {
    timeZone: 'America/Lima',
    hourCycle: 'h23',
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(fecha);
}

function tonoAccion(accion: string): string {
  if (accion === 'envio' || accion === 'grave') return 'bg-red-50 text-red-800 border-red-200';
  if (accion === 'prealerta' || accion === 'espera') return 'bg-amber-50 text-amber-900 border-amber-200';
  if (accion === 'cierre') return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  if (accion === 'atencion_grupo') return 'bg-sky-50 text-sky-900 border-sky-200';
  if (accion === 'seguimiento') return 'bg-violet-50 text-violet-900 border-violet-200';
  return 'bg-muted/40 text-foreground border-border';
}

const FILTROS_ESTADO = [
  { id: 'todos', label: 'Todos' },
  { id: 'seguimiento', label: 'Abiertos' },
  { id: 'cerrado', label: 'Cerrados' },
] as const;

export function HistorialDecisionesGrupo() {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [busca, setBusca] = useState('');
  const [buscaAplicada, setBuscaAplicada] = useState('');
  const [estado, setEstado] = useState<(typeof FILTROS_ESTADO)[number]['id']>('todos');
  const [abierto, setAbierto] = useState<string | null>(null);
  const [verLogica, setVerLogica] = useState(true);

  async function cargar(q = buscaAplicada, est = estado) {
    setCargando(true);
    setError(null);
    try {
      const params = new URLSearchParams({ estado: est, limit: '100' });
      if (q.trim()) params.set('q', q.trim());
      const res = await fetch(`/reefer/api/correo/whatsapp/decisiones-historial?${params}`, {
        headers: headers(),
      });
      const body = await res.json();
      if (!res.ok || body.ok === false) throw new Error(body.error || `Error ${res.status}`);
      setData(body.data);
      const primero = body.data?.equipos?.[0]?.id;
      setAbierto((prev) => {
        if (prev && body.data?.equipos?.some((e: EquipoDecision) => e.id === prev)) return prev;
        return primero || null;
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cargar el historial');
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    void cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estado, buscaAplicada]);

  const equipos = data?.equipos || [];
  const seleccionado = useMemo(
    () => equipos.find((e) => e.id === abierto) || null,
    [equipos, abierto]
  );

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border p-4">
        <div className="max-w-3xl">
          <h2 className="font-semibold">Trazabilidad de alertas del grupo</h2>
          <p className="text-sm text-muted-foreground">
            Historial de decisiones por equipo (IMEI y nombre): por qué se envió, se diferió o se calló.
            Sirve para afinar la lógica y hacerla más humana, no tan automática.
          </p>
        </div>
        <Button variant="outline" onClick={() => void cargar()}>
          Actualizar
        </Button>
      </div>

      {data?.resumen && (
        <div className="rounded-lg border p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold text-sm">{data.resumen.titulo}</h3>
            <Button type="button" variant="ghost" size="sm" onClick={() => setVerLogica((v) => !v)}>
              {verLogica ? 'Ocultar resumen' : 'Ver resumen de lógica'}
            </Button>
          </div>
          {verLogica && (
            <div className="space-y-3 text-sm">
              <p className="text-muted-foreground">{data.resumen.objetivo}</p>
              <p className="rounded-md bg-muted/50 px-3 py-2">{data.resumen.afinado}</p>
              {data.resumen.avisoUrgente && (
                <p className="rounded-md border border-red-200 bg-red-50/50 px-3 py-2 text-red-950">
                  {data.resumen.avisoUrgente}
                </p>
              )}
              <div className="grid gap-3 md:grid-cols-3">
                {data.resumen.tipos.map((tipo) => (
                  <div key={tipo.id} className="rounded-md border p-3 space-y-2">
                    <div className="font-medium">{tipo.nombre}</div>
                    <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                      {tipo.puntos.map((p) => (
                        <li key={p.slice(0, 40)}>{p}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                {data.resumen.accionesEnHistorial.map((a) => (
                  <span
                    key={a.id}
                    className={`inline-flex max-w-full flex-col rounded-md border px-2 py-1 text-xs ${tonoAccion(a.id)}`}
                    title={a.detalle}
                  >
                    <span className="font-medium">{a.label}</span>
                    <span className="opacity-80">{a.detalle}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="w-72"
          placeholder="Buscar IMEI, nombre, ZGRU…"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') setBuscaAplicada(busca);
          }}
        />
        <Button type="button" variant="outline" onClick={() => setBuscaAplicada(busca)}>
          Buscar
        </Button>
        {FILTROS_ESTADO.map((op) => (
          <Button
            key={op.id}
            type="button"
            variant={estado === op.id ? 'default' : 'outline'}
            onClick={() => setEstado(op.id)}
          >
            {op.label}
          </Button>
        ))}
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {data?.aviso && <p className="text-sm text-amber-700">{data.aviso}</p>}
      {cargando && <p className="text-sm text-muted-foreground">Cargando…</p>}

      {!cargando && equipos.length === 0 && (
        <p className="text-sm text-muted-foreground rounded-lg border p-4">
          Aún no hay incidentes automáticos registrados. Cuando el asistente diferirá, avise o cierre un
          caso, aparecerán aquí con IMEI, nombre y el criterio anotado.
        </p>
      )}

      {equipos.length > 0 && (
        <div className="grid gap-3 lg:grid-cols-[320px_1fr]">
          <div className="rounded-lg border max-h-[40rem] overflow-auto">
            {equipos.map((eq) => {
              const activo = eq.id === abierto;
              return (
                <button
                  key={eq.id}
                  type="button"
                  className={`block w-full border-b px-3 py-2.5 text-left text-sm ${activo ? 'bg-muted' : 'hover:bg-muted/40'}`}
                  onClick={() => setAbierto(eq.id)}
                >
                  <div className="font-medium leading-snug">{eq.nombre || eq.rowKey}</div>
                  <div className="font-mono text-xs text-muted-foreground">{eq.imei || 'sin IMEI'}</div>
                  <div className="mt-1 flex flex-wrap gap-1 text-[11px]">
                    <span
                      className={
                        eq.estado === 'seguimiento'
                          ? 'text-amber-700'
                          : 'text-emerald-700'
                      }
                    >
                      {eq.estado === 'seguimiento' ? 'Abierto' : 'Cerrado'}
                    </span>
                    {eq.vivo.prealerta && <span className="text-amber-700">· prealerta</span>}
                    {eq.vivo.abierto && <span className="text-red-700">· aviso vivo</span>}
                    {eq.vivo.grave && <span className="text-red-700">· grave</span>}
                    <span className="text-muted-foreground">· {eq.decisiones.length} hitos</span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="rounded-lg border p-4 space-y-3 min-h-[16rem]">
            {!seleccionado && (
              <p className="text-sm text-muted-foreground">Elija un equipo a la izquierda.</p>
            )}
            {seleccionado && (
              <>
                <div>
                  <h3 className="font-semibold text-base">
                    {seleccionado.nombre || seleccionado.rowKey}
                  </h3>
                  <p className="text-sm text-muted-foreground font-mono">
                    IMEI {seleccionado.imei || '—'}
                    {seleccionado.codigo ? ` · ${seleccionado.codigo}` : ''}
                    {` · ${seleccionado.rowKey}`}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Abierto {momento(seleccionado.creadoEn)}
                    {seleccionado.cerradoEn ? ` · cerrado ${momento(seleccionado.cerradoEn)}` : ''}
                    {seleccionado.alertaSuspendida ? ' · alerta suspendida' : ''}
                  </p>
                  {seleccionado.vivo.prealerta && (
                    <p className="text-xs text-amber-800 mt-1">
                      Prealerta viva: etapa {seleccionado.vivo.prealerta.etapa ?? '—'}
                      {seleccionado.vivo.prealerta.distancia != null
                        ? ` · ${seleccionado.vivo.prealerta.distancia} °C del borde`
                        : ''}
                      {seleccionado.vivo.prealerta.proximaRevision
                        ? ` · próxima ${momento(seleccionado.vivo.prealerta.proximaRevision)}`
                        : ''}
                    </p>
                  )}
                  {seleccionado.vivo.episodio && (
                    <p className="text-xs text-muted-foreground">
                      Episodio {seleccionado.vivo.episodio.kind || '—'} desde{' '}
                      {momento(seleccionado.vivo.episodio.since)}
                    </p>
                  )}
                </div>

                <ol className="space-y-2">
                  {seleccionado.decisiones.map((d) => (
                    <li
                      key={d.id}
                      className={`rounded-md border px-3 py-2 text-sm ${tonoAccion(d.accion)}`}
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="font-medium">{d.accionLabel}</span>
                        <span className="text-xs opacity-80">{momento(d.at)}</span>
                      </div>
                      <p className="mt-1 whitespace-pre-wrap leading-snug">{d.texto}</p>
                      <p className="mt-1 text-[11px] opacity-70">{d.username}</p>
                    </li>
                  ))}
                </ol>

                {seleccionado.solucion && seleccionado.estado === 'cerrado' && (
                  <p className="text-sm rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-900">
                    Solución: {seleccionado.solucion}
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
