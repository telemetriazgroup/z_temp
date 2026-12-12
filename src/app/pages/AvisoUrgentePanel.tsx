import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';

const BASE = import.meta.env.VITE_CORREO_API_BASE ?? '/reefer/api/correo';

type ContactoAu = { nombre?: string; telefono: string };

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
    contactosLlamada?: ContactoAu[];
    contactosDm?: ContactoAu[];
    margenC?: number;
    duracionSeg?: number;
    horaDesde?: number;
    horaHasta?: number;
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
  mensajes?: string[];
  numerosLlamada?: string[];
  contactosLlamada?: ContactoAu[];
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

/** Misma limpieza que el servidor: sin ZGRU / 4G / números 9… / 100… */
function nombreParaAudio(value: string): string {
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

function textoContactos(lista: ContactoAu[] | undefined, legacyTels?: string[]): string {
  const base =
    lista && lista.length
      ? lista
      : (legacyTels || []).map((t) => ({ nombre: '', telefono: t }));
  return base
    .map((c) => (c.nombre ? `${c.nombre} ${c.telefono}` : c.telefono))
    .join('\n');
}

function parseContactos(texto: string): ContactoAu[] {
  const out: ContactoAu[] = [];
  const vistos = new Set<string>();
  for (const linea of String(texto || '').split(/\n+/)) {
    const raw = linea.trim();
    if (!raw) continue;
    const m = raw.match(/^(?:([^0-9+]+?)[\s,:;\-]+)?([+0-9][0-9\s\-.]{6,})$/);
    let nombre = '';
    let telRaw = raw;
    if (m) {
      nombre = String(m[1] || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 40);
      telRaw = m[2];
    }
    const telefono = telRaw.replace(/[^\d]/g, '');
    if (telefono.length < 8 || vistos.has(telefono)) continue;
    vistos.add(telefono);
    out.push({ nombre, telefono });
  }
  return out;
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
    contactosLlamada: [],
    contactosDm: [],
    margenC: 3,
    duracionSeg: 30,
    horaDesde: 6,
    horaHasta: 23,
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
      labelAudio: nombreParaAudio(mapaNombres.get(k) || k),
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
    setDemoLlamada(
      textoContactos(
        au.contactosLlamada,
        au.telefonosLlamada?.length
          ? au.telefonosLlamada
          : au.telefono
            ? [au.telefono]
            : []
      )
    );
    setDemoDm(
      textoContactos(
        au.contactosDm,
        au.telefonosDm?.length ? au.telefonosDm : au.telefonosLlamada || []
      )
    );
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
    const contactosLlamada = parseContactos(demoLlamada);
    if (!contactosLlamada.length) {
      toast.error('Indique al menos un contacto (ej. Luis 929467505)');
      return;
    }
    setEnviando(true);
    try {
      const contactosDm = parseContactos(demoDm);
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
          contactosLlamada,
          contactosDm: contactosDm.length ? contactosDm : contactosLlamada,
          telefonosLlamada: contactosLlamada.map((c) => c.telefono),
          telefonosDm: (contactosDm.length ? contactosDm : contactosLlamada).map((c) => c.telefono),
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

  function guardarContactosLlamada(texto: string) {
    const contactos = parseContactos(texto);
    actualizarAu({
      contactosLlamada: contactos,
      telefonosLlamada: contactos.map((c) => c.telefono),
      telefono: contactos[0]?.telefono || '',
    });
  }

  function guardarContactosDm(texto: string) {
    const contactos = parseContactos(texto);
    actualizarAu({
      contactosDm: contactos,
      telefonosDm: contactos.map((c) => c.telefono),
    });
  }

  return (
    <div className="space-y-4">
      <section className="rounded-lg border p-4 space-y-2">
        <h2 className="font-semibold text-red-900">AVISO URGENTE</h2>
        <p className="text-sm text-muted-foreground max-w-3xl">
          El audio usa nombre limpio del equipo (sin ZGRU ni códigos 9…/100…) y saluda por nombre
          (Luis, Mario…). Fuera del horario configurado no se llama: se espera a la ventana y se
          revalida si el evento sigue activo.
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
                Contactos llamada — nombre y número (uno por línea)
                <textarea
                  className="mt-1 w-full min-h-[88px] rounded-md border bg-background px-2 py-1.5 font-mono text-xs"
                  placeholder={'Luis 929467505\nMario 987654321'}
                  value={textoContactos(
                    grupo.avisoUrgente?.contactosLlamada,
                    grupo.avisoUrgente?.telefonosLlamada?.length
                      ? grupo.avisoUrgente.telefonosLlamada
                      : grupo.avisoUrgente?.telefono
                        ? [grupo.avisoUrgente.telefono]
                        : []
                  )}
                  onChange={(e) => guardarContactosLlamada(e.target.value)}
                />
              </label>
              <label className="block text-xs">
                Contactos WhatsApp DM gráfica/datos (uno por línea)
                <textarea
                  className="mt-1 w-full min-h-[88px] rounded-md border bg-background px-2 py-1.5 font-mono text-xs"
                  placeholder={'Luis 929467505\nMario 987654321'}
                  value={textoContactos(
                    grupo.avisoUrgente?.contactosDm,
                    grupo.avisoUrgente?.telefonosDm
                  )}
                  onChange={(e) => guardarContactosDm(e.target.value)}
                />
              </label>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-4 max-w-3xl">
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
              <label className="text-xs">
                Horario desde (Lima)
                <Input
                  type="number"
                  min={0}
                  max={23}
                  className="mt-1"
                  value={grupo.avisoUrgente?.horaDesde ?? 6}
                  onChange={(e) => actualizarAu({ horaDesde: Number(e.target.value) })}
                />
              </label>
              <label className="text-xs">
                Horario hasta (Lima)
                <Input
                  type="number"
                  min={1}
                  max={24}
                  className="mt-1"
                  value={grupo.avisoUrgente?.horaHasta ?? 23}
                  onChange={(e) => actualizarAu({ horaHasta: Number(e.target.value) })}
                />
              </label>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Ejemplo audio: «Hola Luis. Evento (APAGADO) DONOFRIO HELADOS S.A. METRO SAN MIGUEL.
              Revisar de inmediato.» Fuera de {grupo.avisoUrgente?.horaDesde ?? 6}:00–
              {grupo.avisoUrgente?.horaHasta ?? 23}:00 no se llama; al abrir horario se revalida el
              seguimiento del equipo.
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
            Elija un equipo. El mensaje se arma sin ZGRU ni códigos; cada contacto recibe «Hola
            Nombre…». La gráfica/datos van por DM.
          </p>
          <label className="block text-xs">
            Equipo del grupo
            <select
              className="mt-1 block h-9 w-full max-w-xl rounded-md border bg-background px-2 text-sm"
              value={demoRowKey}
              onChange={(e) => {
                setDemoRowKey(e.target.value);
                const eq = equiposGrupo.find((x) => x.rowKey === e.target.value);
                if (eq) {
                  setDemoMensaje(`Evento (FUERA DE RANGO) ${eq.labelAudio}. Revisar de inmediato.`);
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
          {demoRowKey && (
            <p className="text-[11px] text-muted-foreground">
              Nombre en audio:{' '}
              <span className="font-medium text-foreground">
                {equiposGrupo.find((x) => x.rowKey === demoRowKey)?.labelAudio || '—'}
              </span>
            </p>
          )}
          <label className="block text-xs">
            Mensaje base para el audio / API (editable; se antepone «Hola Nombre» por contacto)
            <textarea
              className="mt-1 w-full min-h-[72px] rounded-md border bg-background px-2 py-1.5 text-sm"
              value={demoMensaje}
              onChange={(e) => setDemoMensaje(e.target.value)}
              placeholder="Si lo deja vacío, se genera con el estado actual del equipo."
            />
          </label>
          <div className="grid gap-3 md:grid-cols-2">
            <label className="block text-xs">
              Contactos llamada (demo)
              <textarea
                className="mt-1 w-full min-h-[72px] rounded-md border bg-background px-2 py-1.5 font-mono text-xs"
                value={demoLlamada}
                onChange={(e) => setDemoLlamada(e.target.value)}
                placeholder={'Luis 929467505'}
              />
            </label>
            <label className="block text-xs">
              Contactos WhatsApp DM
              <textarea
                className="mt-1 w-full min-h-[72px] rounded-md border bg-background px-2 py-1.5 font-mono text-xs"
                value={demoDm}
                onChange={(e) => setDemoDm(e.target.value)}
                placeholder={'Luis 929467505'}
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
              {(h.mensajes || []).length > 1 && (
                <ul className="mt-1 text-[11px] text-muted-foreground list-disc pl-4">
                  {h.mensajes!.slice(1).map((m, i) => (
                    <li key={i}>{m}</li>
                  ))}
                </ul>
              )}
              <p className="mt-1 text-[11px]">
                Llamada:{' '}
                {(h.contactosLlamada || [])
                  .map((c) => (c.nombre ? `${c.nombre} ${c.telefono}` : c.telefono))
                  .join(', ') ||
                  (h.numerosLlamada || []).join(', ') ||
                  '—'}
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
