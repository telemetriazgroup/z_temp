import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';

const BASE = import.meta.env.VITE_CORREO_API_BASE ?? '/reefer/api/correo';

type EquipoOpcion = { rowKey: string; label: string; labelAudio: string };

/** Buscador tipo select2: filtra desde el 3.er carácter. */
function EquipoSelectBuscador({
  equipos,
  value,
  onChange,
}: {
  equipos: EquipoOpcion[];
  value: string;
  onChange: (eq: EquipoOpcion | null) => void;
}) {
  const seleccionado = equipos.find((e) => e.rowKey === value) || null;
  const [abierto, setAbierto] = useState(false);
  const [q, setQ] = useState('');
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!abierto) setQ('');
  }, [abierto]);

  useEffect(() => {
    function fuera(ev: MouseEvent) {
      if (!wrapRef.current?.contains(ev.target as Node)) setAbierto(false);
    }
    document.addEventListener('mousedown', fuera);
    return () => document.removeEventListener('mousedown', fuera);
  }, []);

  const filtro = q.trim().toLocaleLowerCase('es');
  const listos =
    filtro.length < 3
      ? []
      : equipos
          .filter((e) => e.label.toLocaleLowerCase('es').includes(filtro))
          .slice(0, 40);

  return (
    <div ref={wrapRef} className="relative mt-1 max-w-xl">
      <button
        type="button"
        className="flex h-9 w-full items-center justify-between rounded-md border bg-background px-2 text-left text-sm"
        onClick={() => setAbierto((v) => !v)}
      >
        <span className={seleccionado ? 'truncate' : 'text-muted-foreground'}>
          {seleccionado ? seleccionado.label : 'Buscar y seleccionar equipo…'}
        </span>
        <span className="ml-2 shrink-0 text-muted-foreground">{abierto ? '▴' : '▾'}</span>
      </button>
      {abierto && (
        <div className="absolute z-30 mt-1 w-full rounded-md border bg-background shadow-md">
          <div className="border-b p-2">
            <Input
              autoFocus
              className="h-8"
              placeholder="Escriba al menos 3 caracteres…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setAbierto(false);
              }}
            />
          </div>
          <div className="max-h-56 overflow-auto py-1">
            {seleccionado && (
              <button
                type="button"
                className="block w-full px-2 py-1.5 text-left text-xs text-muted-foreground hover:bg-muted"
                onClick={() => {
                  onChange(null);
                  setAbierto(false);
                }}
              >
                Quitar selección
              </button>
            )}
            {filtro.length < 3 ? (
              <p className="px-2 py-3 text-xs text-muted-foreground">
                Escriba 3 o más caracteres para buscar entre {equipos.length} equipos.
              </p>
            ) : listos.length === 0 ? (
              <p className="px-2 py-3 text-xs text-muted-foreground">Sin coincidencias.</p>
            ) : (
              listos.map((e) => (
                <button
                  key={e.rowKey}
                  type="button"
                  className={`block w-full truncate px-2 py-1.5 text-left text-sm hover:bg-muted ${
                    e.rowKey === value ? 'bg-muted font-medium' : ''
                  }`}
                  onClick={() => {
                    onChange(e);
                    setAbierto(false);
                  }}
                  title={e.label}
                >
                  {e.label}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

type Alcance = 'ambos' | 'apagado' | 'fuera_rango';
type ContactoAu = {
  /** Clave estable de fila en la UI (no se envía a la API). */
  id?: string;
  nombre?: string;
  telefono: string;
  alcance?: Alcance;
  /** Opcional por contacto; si vacío no se manda a la API. */
  numeroRespaldo?: string;
  /** Hasta 4 respaldos ordenados (contrato API `numeros_respaldo`). */
  numerosRespaldo?: string[];
};

let contactoUid = 0;
function nuevoContactoId() {
  contactoUid += 1;
  return `c-${Date.now()}-${contactoUid}`;
}

type SubgrupoWa = {
  id: string;
  nombre: string;
  etiqueta: string;
  rowKeys: string[];
  avisoUrgente?: {
    activo?: boolean;
    contactos?: ContactoAu[];
    contactosLlamada?: ContactoAu[];
    contactosDm?: ContactoAu[];
  };
};

type GrupoWa = {
  jid: string;
  nombre: string;
  activo: boolean;
  rowKeys: string[];
  alertasAutomaticas?: string[];
  umbralApagado?: number;
  umbralFueraRango?: number;
  umbralFueraLinea?: number;
  subgrupos?: SubgrupoWa[];
  avisoUrgente?: {
    activo?: boolean;
    webhookUrl?: string;
    webhookKey?: string;
    telefono?: string;
    telefonosLlamada?: string[];
    telefonosDm?: string[];
    contactos?: ContactoAu[];
    contactosLlamada?: ContactoAu[];
    contactosDm?: ContactoAu[];
    numeroRespaldo?: string;
    numerosRespaldo?: string[];
    margenC?: number;
    duracionSeg?: number;
    timbreSeg?: number;
    enviarMensaje?: boolean;
    horaDesde?: number;
    horaHasta?: number;
  };
};

function subgruposDe(g: GrupoWa | null | undefined): SubgrupoWa[] {
  return Array.isArray(g?.subgrupos) ? g!.subgrupos! : [];
}

function subgrupoDeRow(g: GrupoWa | null | undefined, rowKey: string): SubgrupoWa | null {
  return subgruposDe(g).find((s) => (s.rowKeys || []).includes(rowKey)) || null;
}

/** Cadena UI: principal + hasta 4 respaldos (API `numero` + `numeros_respaldo`). */
function cadenaDesdeContactos(contactos: ContactoAu[]): {
  nombre: string;
  principal: string;
  respaldos: string[];
  alcance: Alcance;
} {
  const c = contactos[0];
  if (!c) return { nombre: '', principal: '', respaldos: ['', '', '', ''], alcance: 'ambos' };
  const resp = [...(c.numerosRespaldo || [])];
  if (c.numeroRespaldo && !resp.includes(c.numeroRespaldo)) resp.unshift(c.numeroRespaldo);
  while (resp.length < 4) resp.push('');
  return {
    nombre: c.nombre || '',
    principal: c.telefono || '',
    respaldos: resp.slice(0, 4),
    alcance: (c.alcance || 'ambos') as Alcance,
  };
}

/** Conserva borrador al escribir (no exige 8 dígitos hasta Guardar / API). */
function contactosDesdeCadena(
  cadena: {
    nombre: string;
    principal: string;
    respaldos: string[];
    alcance: Alcance;
  },
  idEstable?: string
): ContactoAu[] {
  const principal = String(cadena.principal || '');
  const respaldos = [...(cadena.respaldos || []).map((r) => String(r || ''))];
  while (respaldos.length < 4) respaldos.push('');
  return [
    {
      id: idEstable || nuevoContactoId(),
      nombre: String(cadena.nombre || '').slice(0, 40),
      telefono: principal,
      alcance: cadena.alcance || 'ambos',
      numeroRespaldo: respaldos[0] || '',
      numerosRespaldo: respaldos.slice(0, 4),
    },
  ];
}

type NombreEquipo = { rowKey: string; imei: string; codigo: string; nombre: string };

type HistItem = {
  id: string;
  at: string;
  origen?: string;
  tipo?: string;
  numeroRecordatorio?: number;
  grupo?: string | null;
  nombre?: string | null;
  imei?: string | null;
  kind?: string | null;
  horas?: number | null;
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

function nombreParaAudio(value: string): string {
  const limpio = String(value || '')
    .replace(/\bZGRU\w*/gi, ' ')
    .replace(/\bMMAU\w*/gi, ' ')
    .replace(/\b4G\b/gi, ' ')
    .replace(/\bS\.?\s*A\.?\b/gi, ' ')
    .replace(/\b9\d+\b/g, ' ')
    .replace(/\b100\d*\b/g, ' ')
    .replace(/[|/]+/g, ' ')
    .replace(/\.(?=\s|$)/g, ' ')
    .replace(/\s*\.\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[\s.]+|[\s.]+$/g, '');
  return limpio || 'el equipo';
}

function etiquetaAlcance(a: Alcance | undefined): string {
  if (a === 'apagado') return 'Apagado / sin cobertura';
  if (a === 'fuera_rango') return 'Fuera de rango';
  return 'Ambos';
}

function conIdFila(c: ContactoAu): ContactoAu {
  return { ...c, id: c.id || nuevoContactoId() };
}

function contactosDeAu(
  au: NonNullable<GrupoWa['avisoUrgente']> | SubgrupoWa['avisoUrgente'] | undefined
): ContactoAu[] {
  if (!au) return [];
  const mapC = (c: ContactoAu) =>
    conIdFila({
      ...c,
      alcance: c.alcance || 'ambos',
      numeroRespaldo: c.numeroRespaldo || c.numerosRespaldo?.[0] || '',
      numerosRespaldo: c.numerosRespaldo || (c.numeroRespaldo ? [c.numeroRespaldo] : []),
    });
  if (au.contactos?.length) return au.contactos.map(mapC);
  if (au.contactosLlamada?.length) return au.contactosLlamada.map(mapC);
  const tels =
    'telefonosLlamada' in au && au.telefonosLlamada?.length
      ? au.telefonosLlamada
      : 'telefono' in au && au.telefono
        ? [au.telefono]
        : [];
  return tels.map((t) =>
    conIdFila({
      nombre: '',
      telefono: t,
      alcance: 'ambos' as Alcance,
      numeroRespaldo: '',
      numerosRespaldo: [],
    })
  );
}

function patchAu(
  grupo: GrupoWa,
  patch: Partial<NonNullable<GrupoWa['avisoUrgente']>>
): NonNullable<GrupoWa['avisoUrgente']> {
  return {
    activo: false,
    webhookUrl: '',
    webhookKey: '',
    contactos: [],
    contactosLlamada: [],
    contactosDm: [],
    telefonosLlamada: [],
    telefonosDm: [],
    margenC: 3,
    duracionSeg: 30,
    timbreSeg: 30,
    enviarMensaje: true,
    numeroRespaldo: '',
    horaDesde: 6,
    horaHasta: 23,
    ...(grupo.avisoUrgente || {}),
    ...patch,
  };
}

function syncContactos(lista: ContactoAu[]) {
  const editables = lista.map((c) => {
    // No limpiar en cada tecla: solo conservar texto; al guardar/API se normaliza.
    const resp = Array.isArray(c.numerosRespaldo)
      ? c.numerosRespaldo.map((x) => String(x || ''))
      : c.numeroRespaldo
        ? [String(c.numeroRespaldo)]
        : [];
    return {
      id: c.id || nuevoContactoId(),
      nombre: String(c.nombre || '').slice(0, 40),
      telefono: String(c.telefono || ''),
      alcance: (c.alcance || 'ambos') as Alcance,
      numeroRespaldo: String(c.numeroRespaldo || resp[0] || ''),
      numerosRespaldo: resp,
    };
  });
  const validos = editables
    .map((c) => {
      const telefono = c.telefono.replace(/[^\d]/g, '');
      const numerosRespaldo = (c.numerosRespaldo || [])
        .map((r) => String(r || '').replace(/[^\d]/g, ''))
        .filter((r) => r.length >= 8 && r !== telefono)
        .filter((r, i, arr) => arr.indexOf(r) === i)
        .slice(0, 4);
      return {
        ...c,
        telefono,
        numerosRespaldo,
        numeroRespaldo: numerosRespaldo[0] || '',
        nombre: c.nombre.trim(),
      };
    })
    .filter((c) => c.telefono.length >= 8)
    .map((c) => ({
      nombre: c.nombre,
      telefono: c.telefono,
      alcance: c.alcance,
      numeroRespaldo: c.numeroRespaldo,
      numerosRespaldo: c.numerosRespaldo,
    }));
  return {
    contactos: editables,
    contactosLlamada: validos,
    contactosDm: validos,
    telefonosLlamada: validos.map((c) => c.telefono),
    telefonosDm: validos.map((c) => c.telefono),
    telefono: validos[0]?.telefono || '',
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
  /** '' = contactos del grupo; si no, id de subgrupo. */
  const [ambitoId, setAmbitoId] = useState('');

  const [hist, setHist] = useState<HistItem[]>([]);
  const [cargandoHist, setCargandoHist] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [guardando, setGuardando] = useState(false);

  const [demoRowKey, setDemoRowKey] = useState('');
  const [demoMensaje, setDemoMensaje] = useState('');
  const [demoSeg, setDemoSeg] = useState(30);
  const [demoTimbre, setDemoTimbre] = useState(30);
  const [demoTipo, setDemoTipo] = useState<'primera' | 'recordatorio'>('primera');
  const [demoRecN, setDemoRecN] = useState(1);
  const [demoNombre, setDemoNombre] = useState('');
  const [demoNumero, setDemoNumero] = useState('');
  const [demoRespaldo, setDemoRespaldo] = useState('');
  const [demoSoloLlamada, setDemoSoloLlamada] = useState(false);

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

  const subActual = useMemo(
    () => (ambitoId ? subgruposDe(grupo).find((s) => s.id === ambitoId) || null : null),
    [grupo, ambitoId]
  );
  const contactosGrupo = contactosDeAu(grupo?.avisoUrgente);
  const contactosSub = contactosDeAu(subActual?.avisoUrgente);
  const contactos = subActual ? contactosSub : contactosGrupo;
  const cadenaSub = useMemo(() => cadenaDesdeContactos(contactosSub), [contactosSub]);
  const umbralAp = grupo?.umbralApagado ?? 2;
  const umbralRg = grupo?.umbralFueraRango ?? 2;

  const demoSub = useMemo(
    () => (demoRowKey && grupo ? subgrupoDeRow(grupo, demoRowKey) : null),
    [grupo, demoRowKey]
  );
  const demoCadenaPreview = useMemo(() => {
    if (!grupo || !demoRowKey) return null;
    const sub = demoSub;
    const lista = sub?.avisoUrgente?.contactos?.length
      ? contactosDeAu(sub.avisoUrgente)
      : contactosDeAu(grupo.avisoUrgente);
    const cad = cadenaDesdeContactos(lista);
    if (!cad.principal) return { origen: sub ? `subgrupo ${sub.etiqueta || sub.nombre}` : 'grupo', cadena: null as string[] | null };
    return {
      origen: sub ? `subgrupo «${sub.etiqueta || sub.nombre}»` : 'grupo',
      cadena: [cad.principal, ...cad.respaldos.filter(Boolean)],
    };
  }, [grupo, demoRowKey, demoSub]);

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
    setAmbitoId('');
    setDemoSeg(grupo.avisoUrgente?.duracionSeg ?? 30);
    setDemoTimbre(grupo.avisoUrgente?.timbreSeg ?? 30);
    setDemoRespaldo(grupo.avisoUrgente?.numeroRespaldo || '');
    setDemoRowKey('');
    setDemoMensaje('');
    setDemoNombre('');
    setDemoNumero('');
    setDemoTipo('primera');
    setDemoRecN(1);
    setDemoSoloLlamada(false);
  }, [grupo?.jid]); // eslint-disable-line react-hooks/exhaustive-deps

  function actualizarAu(patch: Partial<NonNullable<GrupoWa['avisoUrgente']>>) {
    if (!grupo) return;
    onGruposChange(grupo.jid, { avisoUrgente: patchAu(grupo, patch) });
  }

  function setContactos(next: ContactoAu[]) {
    if (!grupo) return;
    if (subActual) {
      const sync = syncContactos(next);
      // Persistir borradores (sync.contactos), no solo los válidos ≥8 dígitos.
      onGruposChange(grupo.jid, {
        subgrupos: subgruposDe(grupo).map((sg) =>
          sg.id === subActual.id
            ? {
                ...sg,
                avisoUrgente: {
                  activo:
                    sync.contactosLlamada.length > 0 ||
                    sync.contactos.some((c) => String(c.telefono || '').replace(/\D/g, '').length > 0),
                  contactos: sync.contactos,
                  contactosLlamada: sync.contactosLlamada,
                  contactosDm: sync.contactosDm,
                },
              }
            : sg
        ),
      });
      return;
    }
    actualizarAu(syncContactos(next));
  }

  function patchContacto(i: number, patch: Partial<ContactoAu>) {
    const next = contactos.map((c, idx) => (idx === i ? { ...c, ...patch } : c));
    setContactos(next);
  }

  function guardarCadenaSub(cadena: {
    nombre: string;
    principal: string;
    respaldos: string[];
    alcance: Alcance;
  }) {
    if (!grupo || !subActual) return;
    const idEstable = contactosSub[0]?.id || nuevoContactoId();
    const lista = contactosDesdeCadena(cadena, idEstable);
    const sync = syncContactos(lista);
    onGruposChange(grupo.jid, {
      subgrupos: subgruposDe(grupo).map((sg) =>
        sg.id === subActual.id
          ? {
              ...sg,
              avisoUrgente: {
                activo:
                  sync.contactosLlamada.length > 0 ||
                  String(cadena.principal || '').replace(/\D/g, '').length > 0,
                contactos: sync.contactos,
                contactosLlamada: sync.contactosLlamada,
                contactosDm: sync.contactosDm,
              },
            }
          : sg
      ),
    });
  }

  function limpiarCadenaSub() {
    if (!grupo || !subActual) return;
    onGruposChange(grupo.jid, {
      subgrupos: subgruposDe(grupo).map((sg) =>
        sg.id === subActual.id
          ? { ...sg, avisoUrgente: { activo: false, contactos: [], contactosLlamada: [], contactosDm: [] } }
          : sg
      ),
    });
  }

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
    const numDemo = demoNumero.replace(/[^\d]/g, '');
    const contactosEquipo = demoCadenaPreview?.cadena?.length
      ? contactosDesdeCadena({
          nombre: '',
          principal: demoCadenaPreview.cadena[0],
          respaldos: demoCadenaPreview.cadena.slice(1),
          alcance: 'ambos',
        })
      : contactos;
    if (
      !numDemo &&
      !contactosEquipo.some((c) => (c.telefono || '').replace(/\D/g, '').length >= 8)
    ) {
      toast.error('Indique un número de demo o configure contactos (grupo o subgrupo del equipo)');
      return;
    }
    setEnviando(true);
    try {
      const demoContactos = numDemo
        ? [
            {
              nombre: demoNombre.trim(),
              telefono: numDemo,
              alcance: 'ambos' as Alcance,
              numeroRespaldo: demoRespaldo.replace(/[^\d]/g, '') || '',
              numerosRespaldo: demoRespaldo.replace(/[^\d]/g, '')
                ? [demoRespaldo.replace(/[^\d]/g, '')]
                : [],
            },
          ]
        : undefined;
      const body = await api<{
        data: {
          mensaje?: string;
          webhook?: { ok?: boolean };
          dm?: { enviados?: string[] };
        };
      }>('/aviso-urgente/demo', {
        method: 'POST',
        body: JSON.stringify({
          jid: grupo.jid,
          rowKey: demoRowKey,
          mensaje: demoMensaje.trim() || undefined,
          contactos: demoContactos ? undefined : contactosEquipo,
          demoContactos,
          numeroRespaldo: demoRespaldo.replace(/[^\d]/g, '') || undefined,
          duracionSeg: demoSeg,
          timbreSeg: demoTimbre,
          enviarMensaje: grupo.avisoUrgente?.enviarMensaje !== false,
          soloLlamada: demoSoloLlamada,
          tipo: demoTipo,
          numeroRecordatorio: demoTipo === 'recordatorio' ? demoRecN : 0,
        }),
      });
      toast.success(
        `Demo OK${body.data?.dm?.enviados?.length ? ` · DM ${body.data.dm.enviados.join(', ')}` : ''}`
      );
      await cargarHist();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Falló la demo');
      await cargarHist();
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className="rounded-lg border p-4 space-y-2">
        <h2 className="font-semibold text-red-900">AVISO URGENTE</h2>
        <p className="text-sm text-muted-foreground max-w-3xl">
          Primero el aviso al grupo (umbral). La <span className="font-medium">primera llamada</span>{' '}
          recién a las <span className="font-medium">{umbralAp} h después de ese aviso</span> (ej.
          apagado {umbralAp} h → grupo, luego +{umbralAp} h → llamada). Después amable recordatorio 1
          a las +2 h y cada hora. Fuera de rango: misma cadencia + margen extendido.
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

        {grupo && (
          <>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={grupo.avisoUrgente?.activo === true}
                onChange={(e) => actualizarAu({ activo: e.target.checked })}
              />
              Activar disparo automático de llamadas urgentes
            </label>
            <label className="block text-xs">
              URL del webhook (API de llamadas)
              <Input
                className="mt-1 font-mono text-xs"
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

            <label className="block text-xs font-medium">
              Ámbito de contactos
              <select
                className="mt-1 block h-9 w-full max-w-xl rounded-md border bg-background px-2 text-sm"
                value={ambitoId}
                onChange={(e) => setAmbitoId(e.target.value)}
              >
                <option value="">Grupo completo (fallback)</option>
                {subgruposDe(grupo).map((sg) => (
                  <option key={sg.id} value={sg.id}>
                    Subgrupo · {sg.etiqueta || sg.nombre} ({(sg.rowKeys || []).length} eq.)
                  </option>
                ))}
              </select>
            </label>
            {subgruposDe(grupo).length === 0 && (
              <p className="text-[11px] text-muted-foreground">
                Cree subgrupos en Configuración para asignar cadenas de llamada distintas por partición.
              </p>
            )}

            {subActual ? (
              <div className="space-y-2 rounded-md border border-red-100 bg-red-50/40 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium text-red-900">
                    Cadena de llamada · {subActual.etiqueta || subActual.nombre}
                  </p>
                  <Button type="button" variant="outline" size="sm" onClick={limpiarCadenaSub}>
                    Usar contactos del grupo
                  </Button>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  1 número principal + hasta 4 respaldos (`numero` + `numeros_respaldo` en la API).
                  Si deja la cadena vacía, este subgrupo hereda los contactos del grupo.
                </p>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  <label className="text-[11px]">
                    Nombre (opcional)
                    <Input
                      className="mt-0.5 h-8"
                      value={cadenaSub.nombre}
                      onChange={(e) =>
                        guardarCadenaSub({ ...cadenaSub, nombre: e.target.value.slice(0, 40) })
                      }
                    />
                  </label>
                  <label className="text-[11px]">
                    Principal
                    <Input
                      className="mt-0.5 h-8 font-mono"
                      placeholder="519…"
                      value={cadenaSub.principal}
                      onChange={(e) =>
                        guardarCadenaSub({ ...cadenaSub, principal: e.target.value })
                      }
                    />
                  </label>
                  <label className="text-[11px]">
                    Avisa por
                    <select
                      className="mt-0.5 block h-8 w-full rounded-md border bg-background px-2 text-xs"
                      value={cadenaSub.alcance}
                      onChange={(e) =>
                        guardarCadenaSub({
                          ...cadenaSub,
                          alcance: e.target.value as Alcance,
                        })
                      }
                    >
                      <option value="ambos">Ambos</option>
                      <option value="apagado">Apagado / sin cobertura</option>
                      <option value="fuera_rango">Fuera de rango</option>
                    </select>
                  </label>
                  {[0, 1, 2, 3].map((i) => (
                    <label key={`resp-${i}`} className="text-[11px]">
                      Respaldo {i + 1}
                      <Input
                        className="mt-0.5 h-8 font-mono"
                        placeholder="opcional"
                        value={cadenaSub.respaldos[i] || ''}
                        onChange={(e) => {
                          const respaldos = [...cadenaSub.respaldos];
                          respaldos[i] = e.target.value;
                          guardarCadenaSub({ ...cadenaSub, respaldos });
                        }}
                      />
                    </label>
                  ))}
                </div>
              </div>
            ) : (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium">Contactos del grupo (llamada + gráfica DM)</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setContactos([
                      ...contactos,
                      {
                        id: nuevoContactoId(),
                        nombre: '',
                        telefono: '',
                        alcance: 'ambos',
                        numeroRespaldo: '',
                        numerosRespaldo: ['', '', '', ''],
                      },
                    ])
                  }
                >
                  Agregar contacto
                </Button>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Cada contacto envía un POST con su número principal y hasta 4 respaldos
                (`numero` + `numeros_respaldo`), igual que la API de llamadas.
              </p>
              {contactos.length === 0 && (
                <p className="text-xs text-amber-700">Aún no hay contactos. Agregue al menos uno.</p>
              )}
              <div className="space-y-2">
                {contactos.map((c, i) => {
                  const resp = [...(c.numerosRespaldo || [])];
                  if (c.numeroRespaldo && !resp.includes(c.numeroRespaldo)) resp.unshift(c.numeroRespaldo);
                  while (resp.length < 4) resp.push('');
                  const respaldosUi = resp.slice(0, 4);
                  return (
                    <div
                      key={c.id || `fila-${i}`}
                      className="space-y-2 rounded-md border bg-muted/20 p-2"
                    >
                      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,8rem)_minmax(0,10rem)_minmax(0,1fr)_auto]">
                        <label className="text-[11px]">
                          Nombre
                          <Input
                            className="mt-0.5 h-8"
                            placeholder="Luis"
                            value={c.nombre || ''}
                            onChange={(e) => patchContacto(i, { nombre: e.target.value })}
                          />
                        </label>
                        <label className="text-[11px]">
                          Número (principal)
                          <Input
                            className="mt-0.5 h-8 font-mono"
                            placeholder="51929467505"
                            value={c.telefono}
                            onChange={(e) => patchContacto(i, { telefono: e.target.value })}
                          />
                        </label>
                        <label className="text-[11px]">
                          Avisa por
                          <select
                            className="mt-0.5 block h-8 w-full rounded-md border bg-background px-2 text-sm"
                            value={c.alcance || 'ambos'}
                            onChange={(e) =>
                              patchContacto(i, { alcance: e.target.value as Alcance })
                            }
                          >
                            <option value="ambos">Ambos (rango + apagado/cobertura)</option>
                            <option value="apagado">Solo apagado / sin cobertura</option>
                            <option value="fuera_rango">Solo fuera de rango</option>
                          </select>
                        </label>
                        <div className="flex items-end">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setContactos(contactos.filter((_, j) => j !== i))}
                          >
                            Quitar
                          </Button>
                        </div>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                        {[0, 1, 2, 3].map((ri) => (
                          <label key={`r-${i}-${ri}`} className="text-[11px]">
                            Respaldo {ri + 1}
                            <Input
                              className="mt-0.5 h-8 font-mono"
                              placeholder="opcional"
                              value={respaldosUi[ri] || ''}
                              onChange={(e) => {
                                const next = [...respaldosUi];
                                next[ri] = e.target.value;
                                const limpios = next.map((x) => String(x || ''));
                                patchContacto(i, {
                                  numeroRespaldo: limpios[0] || '',
                                  numerosRespaldo: limpios,
                                });
                              }}
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            )}

            <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 max-w-5xl">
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
                  max={300}
                  className="mt-1"
                  value={grupo.avisoUrgente?.duracionSeg ?? 30}
                  onChange={(e) => actualizarAu({ duracionSeg: Number(e.target.value) })}
                />
              </label>
              <label className="text-xs">
                Timbre sin contestar (seg)
                <Input
                  type="number"
                  min={10}
                  max={90}
                  className="mt-1"
                  value={grupo.avisoUrgente?.timbreSeg ?? 30}
                  onChange={(e) => actualizarAu({ timbreSeg: Number(e.target.value) })}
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
              <label className="flex items-end gap-2 text-xs pb-2">
                <input
                  type="checkbox"
                  checked={grupo.avisoUrgente?.enviarMensaje !== false}
                  onChange={(e) => actualizarAu({ enviarMensaje: e.target.checked })}
                />
                Enviar texto WA tras llamada
              </label>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Umbrales del grupo: apagado {umbralAp} h · fuera de rango {umbralRg} h · sin cobertura{' '}
              {grupo.umbralFueraLinea ?? 3} h. Primera llamada = {umbralAp} h / {umbralRg} h{' '}
              <span className="font-medium">después del primer aviso al grupo</span>, no al detectar
              el evento.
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
            Puede probar con un <span className="font-medium">número aparte</span> (no tiene que ser
            uno de los contactos guardados). Si deja el número vacío, usa los contactos
            registrados.
          </p>
          <div className="block text-xs max-w-xl">
            Equipo del grupo
            <EquipoSelectBuscador
              equipos={equiposGrupo}
              value={demoRowKey}
              onChange={(eq) => {
                setDemoRowKey(eq?.rowKey || '');
                if (eq) {
                  const saludo = demoNombre.trim() ? `Hola ${demoNombre.trim()}. ` : '';
                  // Demo por defecto asume APAGADO → validar operaciones.
                  const cierre = 'Validar operaciones del cliente por favor.';
                  setDemoMensaje(
                    demoTipo === 'recordatorio'
                      ? `${saludo}Amable recordatorio ${demoRecN}. Evento (APAGADO) ${eq.labelAudio}. ${cierre}`
                      : `${saludo}Evento (APAGADO) ${eq.labelAudio}. ${cierre}`
                  );
                }
              }}
            />
          </div>
          {demoRowKey && (
            <div className="space-y-1 text-[11px] text-muted-foreground">
              <p>
                Nombre en audio:{' '}
                <span className="font-medium text-foreground">
                  {equiposGrupo.find((x) => x.rowKey === demoRowKey)?.labelAudio || '—'}
                </span>
              </p>
              {demoCadenaPreview && (
                <p>
                  Cadena ({demoCadenaPreview.origen}):{' '}
                  <span className="font-medium text-foreground">
                    {demoCadenaPreview.cadena?.length
                      ? demoCadenaPreview.cadena.join(' → ')
                      : 'sin números configurados'}
                  </span>
                </p>
              )}
            </div>
          )}
          <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-4 max-w-4xl">
            <label className="text-xs">
              Nombre saludo (demo)
              <Input
                className="mt-1"
                placeholder="Luis"
                value={demoNombre}
                onChange={(e) => setDemoNombre(e.target.value)}
              />
            </label>
            <label className="text-xs">
              Número a llamar (demo)
              <Input
                className="mt-1 font-mono"
                placeholder="929467505"
                value={demoNumero}
                onChange={(e) => setDemoNumero(e.target.value)}
              />
            </label>
            <label className="text-xs">
              Número respaldo (demo)
              <Input
                className="mt-1 font-mono"
                placeholder="929105967"
                value={demoRespaldo}
                onChange={(e) => setDemoRespaldo(e.target.value)}
              />
            </label>
            <label className="text-xs">
              Tipo de demo
              <select
                className="mt-1 block h-9 w-full rounded-md border bg-background px-2 text-sm"
                value={demoTipo}
                onChange={(e) => setDemoTipo(e.target.value as 'primera' | 'recordatorio')}
              >
                <option value="primera">Primera llamada</option>
                <option value="recordatorio">Amable recordatorio</option>
              </select>
            </label>
          </div>
          {demoTipo === 'recordatorio' && (
            <label className="text-xs max-w-[10rem] block">
              Nº recordatorio
              <Input
                type="number"
                min={1}
                max={20}
                className="mt-1"
                value={demoRecN}
                onChange={(e) => setDemoRecN(Math.max(1, Number(e.target.value) || 1))}
              />
            </label>
          )}
          <label className="block text-xs">
            Mensaje (API / audio)
            <textarea
              className="mt-1 w-full min-h-[72px] rounded-md border bg-background px-2 py-1.5 text-sm"
              value={demoMensaje}
              onChange={(e) => setDemoMensaje(e.target.value)}
            />
          </label>
          <div className="grid gap-2 sm:grid-cols-3 max-w-lg">
            <label className="text-xs">
              Duración (seg)
              <Input
                type="number"
                min={10}
                max={300}
                className="mt-1"
                value={demoSeg}
                onChange={(e) => setDemoSeg(Number(e.target.value) || 30)}
              />
            </label>
            <label className="text-xs">
              Timbre (seg)
              <Input
                type="number"
                min={10}
                max={90}
                className="mt-1"
                value={demoTimbre}
                onChange={(e) => setDemoTimbre(Number(e.target.value) || 30)}
              />
            </label>
            <label className="flex items-end gap-2 text-xs pb-2">
              <input
                type="checkbox"
                checked={demoSoloLlamada}
                onChange={(e) => setDemoSoloLlamada(e.target.checked)}
              />
              Solo llamada (sin gráfica DM)
            </label>
          </div>
          <Button type="button" disabled={enviando || !demoRowKey} onClick={() => void enviarDemo()}>
            {enviando ? 'Enviando demo…' : 'Ejecutar demo'}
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
                  {h.tipo === 'recordatorio'
                    ? ` · Recordatorio ${h.numeroRecordatorio ?? ''}`
                    : ' · Primera'}
                  {h.nombre ? ` · ${h.nombre}` : ''}
                </span>
                <span className="text-xs text-muted-foreground">{momento(h.at)}</span>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                {h.grupo || '—'} · {h.kind || '—'}
                {h.horas != null ? ` · ${h.horas} h` : ''} · IMEI {h.imei || '—'}
              </p>
              <p className="mt-1 text-xs whitespace-pre-wrap">{h.mensaje}</p>
              <p className="mt-1 text-[11px]">
                Llamada:{' '}
                {(h.contactosLlamada || [])
                  .map((c) => {
                    const n = c.nombre ? `${c.nombre} ` : '';
                    return `${n}${c.telefono}${c.alcance ? ` (${etiquetaAlcance(c.alcance)})` : ''}`;
                  })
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
