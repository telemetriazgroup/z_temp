import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';

const BASE = import.meta.env.VITE_CORREO_API_BASE ?? '/reefer/api/correo';

type ParticipanteWa = { jid: string; numero: string; nombre: string; admin: boolean };
type GrupoWa = {
  jid: string;
  nombre: string;
  activo: boolean;
  rowKeys: string[];
  alertasAutomaticas?: string[];
  participantes?: ParticipanteWa[];
  avisoUrgente?: {
    activo?: boolean;
    webhookUrl?: string;
    webhookKey?: string;
    telefono?: string;
    telefonosLlamada?: string[];
    telefonosDm?: string[];
    margenC?: number;
    duracionSeg?: number;
  };
};

type NombreEquipo = { rowKey: string; imei: string; codigo: string; nombre: string };

type HistItem = {
  id: string;
  at: string;
  origen?: string;
  grupo?: string | null;
  nombre?: string | null;
  imei?: string | null;
  kind?: string | null;
  mensaje?: string;
  numerosLlamada?: string[];
  numerosDm?: string[];
  duracionSeg?: number;
  webhookOk?: boolean;
  webhookError?: string | null;
  dmOk?: boolean;
  dmError?: string | null;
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

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}/whatsapp${path}`, {
    ...init,
    headers: { ...headers(), ...(init?.headers ?? {}) },
  });
  const body = (await res.json()) as T & { ok?: boolean; error?: string };
  if (!res.ok || body.ok === false) throw new Error(body.error || `Error ${res.status}`);
  return body;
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

function textoLista(nums: string[] | undefined): string {
  return (nums || []).join('\n');
}

function parseLista(texto: string): string[] {
  return String(texto || '')
    .split(/[\n,;]+/)
    .map((x) => x.trim())
    .filter(Boolean);
}

function patchAu(
  grupo: GrupoWa,
  patch: Partial<NonNullable<GrupoWa['avisoUrgente']>>
): NonNullable<GrupoWa['avisoUrgente']> {
  return {
    activo: false,
    webhookUrl: '',
    webhookKey: '',
    telefonosLlamada: [],
    telefonosDm: [],
    margenC: 3,
    duracionSeg: 30,
    ...(grupo.avisoUrgente || {}),
    ...patch,
  };
}

export function AvisoUrgentePanel({
  grupos,
  nombresEquipo,
  onGruposChange,
}: {
  grupos: GrupoWa[];
  nombresEquipo: NombreEquipo[];
  onGruposChange: (jid: string, patch: Partial<GrupoWa>) => void;
}) {
  const activos = useMemo(() => grupos.filter((g) => g.activo), [grupos]);
  const [jid, setJid] = useState('');
  const grupo = activos.find((g) => g.jid === jid) || null;

  const [hist, setHist] = useState<HistItem[]>([]);
  const [cargandoHist, setCargandoHist] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [guardando, setGuardando] = useState(false);

  const [demoRowKey, setDemoRowKey] = useState('');
  const [demoMensaje, setDemoMensaje] = useState('');
  const [demoLlamada, setDemoLlamada] = useState('');
  const [demoDm, setDemoDm] = useState('');
  const [demoSeg, setDemoSeg] = useState(30);

  const mapaNombres = useMemo(() => {
    const m = new Map<string, string>();
    for (const n of nombresEquipo) {
      if (n.rowKey) m.set(n.rowKey, n.nombre || n.imei || n.rowKey);
      if (n.imei) m.set(n.imei, n.nombre || n.imei);
    }
    return m;
  }, [nombresEquipo]);

  const equiposGrupo = useMemo(() => {
    if (!grupo) return [];
    const keys = [...new Set([...(grupo.rowKeys || []), ...(grupo.alertasAutomaticas || [])])];
    return keys.map((k) => ({
      rowKey: k,
      label: mapaNombres.get(k) || k,
    }));
  }, [grupo, mapaNombres]);

  const cargarHist = useCallback(async () => {
    setCargandoHist(true);
    try {
      const body = await api<{ data: HistItem[] }>('/aviso-urgente/historial?limit=100');
      setHist(body.data || []);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo cargar el historial');
    } finally {
      setCargandoHist(false);
    }
  }, []);

  useEffect(() => {
    void cargarHist();
  }, [cargarHist]);

  useEffect(() => {
    if (!jid && activos[0]) setJid(activos[0].jid);
  }, [activos, jid]);

  useEffect(() => {
    if (!grupo) return;
    const au = grupo.avisoUrgente || {};
    const llam = au.telefonosLlamada?.length
      ? au.telefonosLlamada
      : au.telefono
        ? [au.telefono]
        : [];
    const dm = au.telefonosDm?.length ? au.telefonosDm : llam;
    setDemoLlamada(textoLista(llam));
    setDemoDm(textoLista(dm));
    setDemoSeg(au.duracionSeg ?? 30);
    setDemoRowKey('');
    setDemoMensaje('');
  }, [grupo?.jid]); // eslint-disable-line react-hooks/exhaustive-deps

  async function guardarConfig() {
    if (!grupo) return;
    setGuardando(true);
    try {
      const body = await api<{ data: GrupoWa }>('/grupos', {
        method: 'PUT',
        body: JSON.stringify(grupo),
      });
      onGruposChange(grupo.jid, body.data);
      toast.success('Configuración de aviso urgente guardada');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo guardar');
    } finally {
      setGuardando(false);
    }
  }

  async function enviarDemo() {
    if (!grupo) {
      toast.error('Elija un grupo');
      return;
    }
    if (!demoRowKey) {
      toast.error('Seleccione un equipo del grupo');
      return;
    }
    const numsLlamada = parseLista(demoLlamada);
    if (!numsLlamada.length) {
      toast.error('Indique al menos un número para la API de llamadas');
      return;
    }
    setEnviando(true);
    try {
      const body = await api<{
        data: {
          mensaje?: string;
          webhook?: { ok?: boolean };
          dm?: { enviados?: string[] };
          historialId?: string;
        };
      }>('/aviso-urgente/demo', {
        method: 'POST',
        body: JSON.stringify({
          jid: grupo.jid,
          rowKey: demoRowKey,
          mensaje: demoMensaje.trim() || undefined,
          telefonosLlamada: numsLlamada,
          telefonosDm: parseLista(demoDm).length ? parseLista(demoDm) : numsLlamada,
          duracionSeg: demoSeg,
        }),
      });
      toast.success(
        `Demo OK · llamada + DM${body.data?.dm?.enviados?.length ? ` a ${body.data.dm.enviados.join(', ')}` : ''}`
      );
      await cargarHist();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Falló la demo');
      await cargarHist();
    } finally {
      setEnviando(false);
    }
  }

  function actualizarAu(patch: Partial<NonNullable<GrupoWa['avisoUrgente']>>) {
    if (!grupo) return;
    onGruposChange(grupo.jid, { avisoUrgente: patchAu(grupo, patch) });
  }

  return (
    <div className="space-y-4">
      <section className="rounded-lg border p-4 space-y-2">
        <h2 className="font-semibold text-red-900">AVISO URGENTE</h2>
        <p className="text-sm text-muted-foreground max-w-3xl">
          Configura la API de llamadas y los números que reciben el audio y la telemetría por chat
          directo. En la demo eliges un equipo del grupo: se arma el mensaje con el nombre y el
          problema (apagado / fuera de rango / cobertura), se dispara la llamada y se envía la
          gráfica de 12 h (y los datos si está fuera de rango) a los números de WhatsApp.
        </p>
      </section>

      <section className="rounded-lg border p-4 space-y-3">
        <label className="block text-sm font-medium">
          Grupo de WhatsApp
          <select
            className="mt-1 block h-9 w-full max-w-xl rounded-md border bg-background px-2 text-sm"
            value={jid}
            onChange={(e) => setJid(e.target.value)}
          >
            <option value="">Seleccione…</option>
            {activos.map((g) => (
              <option key={g.jid} value={g.jid}>
                {g.nombre}
              </option>
            ))}
          </select>
        </label>
        {activos.length === 0 && (
          <p className="text-sm text-amber-700">
            No hay grupos con alertas activas. Actívelos en la pestaña Configuración.
          </p>
        )}

        {grupo && (
          <>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={grupo.avisoUrgente?.activo === true}
                onChange={(e) => actualizarAu({ activo: e.target.checked })}
              />
              Activar disparo automático en seguimientos graves
            </label>
            <label className="block text-xs">
              URL del webhook (API de llamadas)
              <Input
                className="mt-1 font-mono text-xs"
                placeholder="https://api2.cursor.sh/automations/webhook/…"
                value={grupo.avisoUrgente?.webhookUrl || ''}
                onChange={(e) => actualizarAu({ webhookUrl: e.target.value })}
              />
            </label>
            <label className="block text-xs">
              Clave Bearer
              <Input
                className="mt-1 font-mono text-xs"
                type="password"
                autoComplete="off"
                value={grupo.avisoUrgente?.webhookKey || ''}
                onChange={(e) => actualizarAu({ webhookKey: e.target.value })}
              />
            </label>
            <div className="grid gap-3 md:grid-cols-2">
              <label className="block text-xs">
                Números para la API de llamadas (uno por línea)
                <textarea
                  className="mt-1 w-full min-h-[88px] rounded-md border bg-background px-2 py-1.5 font-mono text-xs"
                  placeholder={'929467505\n987654321'}
                  value={textoLista(
                    grupo.avisoUrgente?.telefonosLlamada?.length
                      ? grupo.avisoUrgente.telefonosLlamada
                      : grupo.avisoUrgente?.telefono
                        ? [grupo.avisoUrgente.telefono]
                        : []
                  )}
                  onChange={(e) =>
                    actualizarAu({
                      telefonosLlamada: parseLista(e.target.value),
                      telefono: parseLista(e.target.value)[0] || '',
                    })
                  }
                />
              </label>
              <label className="block text-xs">
                Números WhatsApp para gráfica / datos 12 h (uno por línea)
                <textarea
                  className="mt-1 w-full min-h-[88px] rounded-md border bg-background px-2 py-1.5 font-mono text-xs"
                  placeholder={'929467505\n987654321'}
                  value={textoLista(grupo.avisoUrgente?.telefonosDm || [])}
                  onChange={(e) => actualizarAu({ telefonosDm: parseLista(e.target.value) })}
                />
              </label>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 max-w-md">
              <label className="text-xs">
                Margen extendido (°C)
                <Input
                  type="number"
                  min={0}
                  max={20}
                  step={0.5}
                  className="mt-1"
                  value={grupo.avisoUrgente?.margenC ?? 3}
                  onChange={(e) => actualizarAu({ margenC: Number(e.target.value) })}
                />
              </label>
              <label className="text-xs">
                Duración llamada (seg)
                <Input
                  type="number"
                  min={10}
                  max={120}
                  className="mt-1"
                  value={grupo.avisoUrgente?.duracionSeg ?? 30}
                  onChange={(e) => actualizarAu({ duracionSeg: Number(e.target.value) })}
                />
              </label>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Automático: tras primer aviso + esperas, si el retorno sigue fuera del rango extendido
              (bordes ± margen), se llama a la API y se manda la telemetría por DM. Apagado/cobertura
              también disparan en el seguimiento.
            </p>
            <Button type="button" disabled={guardando} onClick={() => void guardarConfig()}>
              {guardando ? 'Guardando…' : 'Guardar aviso urgente'}
            </Button>
          </>
        )}
      </section>

      {grupo && (
        <section className="rounded-lg border border-dashed border-red-300 bg-red-50/30 p-4 space-y-3">
          <h3 className="font-semibold text-sm text-red-900">Demo</h3>
          <p className="text-xs text-muted-foreground">
            Seleccione un equipo del grupo. El audio nombrará el equipo y el tipo de problema. La
            gráfica (y datos si es fuera de rango) van al chat directo de los números DM, no solo al
            grupo.
          </p>
          <label className="block text-xs">
            Equipo del grupo
            <select
              className="mt-1 block h-9 w-full max-w-xl rounded-md border bg-background px-2 text-sm"
              value={demoRowKey}
              onChange={(e) => {
                setDemoRowKey(e.target.value);
                const eq = equiposGrupo.find((x) => x.rowKey === e.target.value);
                if (eq && !demoMensaje.trim()) {
                  setDemoMensaje(
                    `Alerta urgente ZTRACK. Hay un problema en el equipo ${eq.label}. Revisar de inmediato.`
                  );
                }
              }}
            >
              <option value="">Seleccione equipo…</option>
              {equiposGrupo.map((e) => (
                <option key={e.rowKey} value={e.rowKey}>
                  {e.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs">
            Mensaje para el audio / API (editable)
            <textarea
              className="mt-1 w-full min-h-[72px] rounded-md border bg-background px-2 py-1.5 text-sm"
              value={demoMensaje}
              onChange={(e) => setDemoMensaje(e.target.value)}
              placeholder="Si lo deja vacío, se genera con el nombre del equipo y el estado actual."
            />
          </label>
          <div className="grid gap-3 md:grid-cols-2">
            <label className="block text-xs">
              Números llamada (demo)
              <textarea
                className="mt-1 w-full min-h-[72px] rounded-md border bg-background px-2 py-1.5 font-mono text-xs"
                value={demoLlamada}
                onChange={(e) => setDemoLlamada(e.target.value)}
              />
            </label>
            <label className="block text-xs">
              Números WhatsApp DM gráfica/datos
              <textarea
                className="mt-1 w-full min-h-[72px] rounded-md border bg-background px-2 py-1.5 font-mono text-xs"
                value={demoDm}
                onChange={(e) => setDemoDm(e.target.value)}
              />
            </label>
          </div>
          <label className="block text-xs max-w-[12rem]">
            Tiempo (segundos)
            <Input
              type="number"
              min={10}
              max={120}
              className="mt-1"
              value={demoSeg}
              onChange={(e) => setDemoSeg(Number(e.target.value) || 30)}
            />
          </label>
          <Button type="button" disabled={enviando || !demoRowKey} onClick={() => void enviarDemo()}>
            {enviando ? 'Enviando demo…' : 'Ejecutar demo (llamada + telemetría DM)'}
          </Button>
        </section>
      )}

      <section className="rounded-lg border p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold text-sm">Historial de envíos a la API</h3>
          <Button type="button" variant="outline" size="sm" onClick={() => void cargarHist()}>
            {cargandoHist ? 'Cargando…' : 'Actualizar'}
          </Button>
        </div>
        {hist.length === 0 && !cargandoHist && (
          <p className="text-sm text-muted-foreground">Aún no hay envíos registrados.</p>
        )}
        <div className="max-h-[28rem] overflow-auto space-y-2">
          {hist.map((h) => (
            <article
              key={h.id}
              className={`rounded-md border px-3 py-2 text-sm ${
                h.webhookOk ? 'border-emerald-200 bg-emerald-50/40' : 'border-red-200 bg-red-50/40'
              }`}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-medium">
                  {h.origen === 'demo' ? 'Demo' : 'Automático'}
                  {h.nombre ? ` · ${h.nombre}` : ''}
                </span>
                <span className="text-xs text-muted-foreground">{momento(h.at)}</span>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                {h.grupo || '—'} · {h.kind || '—'} · IMEI {h.imei || '—'} · {h.duracionSeg ?? '—'}s
              </p>
              <p className="mt-1 text-xs whitespace-pre-wrap">{h.mensaje}</p>
              <p className="mt-1 text-[11px]">
                Llamada: {(h.numerosLlamada || []).join(', ') || '—'}
                {h.webhookOk ? ' · OK' : ` · error: ${h.webhookError || '—'}`}
              </p>
              <p className="text-[11px]">
                DM: {(h.numerosDm || []).join(', ') || '—'}
                {h.dmOk ? ' · OK' : h.dmError ? ` · ${h.dmError}` : ''}
              </p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
