import type { DatoOficialHistorial } from '../types';
import { parseTelemetryTimestampClient } from '../lib/telemetryTimezone';

const BASE = import.meta.env.VITE_CORREO_API_BASE ?? '/reefer/api/correo';

export type LecturasLocales = {
  ok: boolean;
  datos: DatoOficialHistorial[];
  desde: string | null;
  hasta: string | null;
  ultima: string | null;
  fuente: 'local' | 'api' | 'externa';
  completa?: boolean;
  error?: string;
};

function sessionHeaders(): HeadersInit {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  try {
    const raw = localStorage.getItem('ztrack_user');
    if (!raw) return h;
    const user = JSON.parse(raw) as {
      username?: string;
      superUser?: boolean;
      category?: string;
    };
    if (user.username?.trim()) h['X-ZTrack-User'] = user.username.trim();
    if (user.superUser === true || user.category === 'superadmin') {
      h['X-ZTrack-Super-User'] = 'true';
    }
  } catch {
    // sin sesión
  }
  return h;
}

async function leer(res: Response): Promise<LecturasLocales> {
  const body = (await res.json()) as Partial<LecturasLocales>;
  if (!res.ok || body.ok === false) {
    throw new Error(body.error || 'No se pudieron leer las lecturas locales');
  }
  return {
    ok: true,
    datos: Array.isArray(body.datos) ? body.datos : [],
    desde: body.desde ?? null,
    hasta: body.hasta ?? null,
    ultima: body.ultima ?? null,
    fuente: body.fuente ?? 'local',
    completa: body.completa,
  };
}

export function fetchLecturasRecientes(codigo: string, imei: string) {
  const q = new URLSearchParams({ codigo, imei });
  return fetch(`${BASE}/dashboard/lecturas/recientes?${q}`, {
    headers: sessionHeaders(),
  }).then(leer);
}

export function fetchLecturasDesde(codigo: string, imei: string, after: string) {
  const q = new URLSearchParams({ codigo, imei, after });
  return fetch(`${BASE}/dashboard/lecturas/desde?${q}`, {
    headers: sessionHeaders(),
  }).then(leer);
}

export function fetchLecturasRango(
  codigo: string,
  imei: string,
  desde: Date,
  hasta: Date
) {
  const q = new URLSearchParams({
    codigo,
    imei,
    desde: desde.toISOString(),
    hasta: hasta.toISOString(),
  });
  return fetch(`${BASE}/dashboard/lecturas/rango?${q}`, {
    headers: sessionHeaders(),
  }).then(leer);
}

export function claveLectura(row: DatoOficialHistorial): string {
  const ts = parseTelemetryTimestampClient(row.created_at ?? row.fecha ?? null);
  return Number.isNaN(ts) ? `${row.created_at ?? ''}|${row.fecha ?? ''}` : String(ts);
}

const CAMPOS_VIVOS = [
  'temp_supply_1',
  'return_air',
  'evaporation_coil',
  'set_point',
  'line_voltage',
  'line_frequency',
  'consumption_ph_1',
  'consumption_ph_2',
  'consumption_ph_3',
  'relative_humidity',
  'ambient_air',
  'power_state',
] as const;

function firmaLectura(row: DatoOficialHistorial): string {
  const dato = row as Record<string, unknown>;
  return CAMPOS_VIVOS.map((key) => dato[key] ?? '').join('|');
}

export function fusionarLecturas(
  actuales: DatoOficialHistorial[],
  nuevos: DatoOficialHistorial[]
) {
  const map = new Map<string, DatoOficialHistorial>();
  for (const row of actuales) map.set(claveLectura(row), row);
  const añadidos: string[] = [];
  const reemplazos: string[] = [];
  for (const row of nuevos) {
    const clave = claveLectura(row);
    const previo = map.get(clave);
    if (!previo) añadidos.push(clave);
    else if (firmaLectura(previo) !== firmaLectura(row)) reemplazos.push(clave);
    map.set(clave, row);
  }
  const datos = [...map.values()].sort((a, b) => {
    const ta = parseTelemetryTimestampClient(a.created_at ?? a.fecha ?? null);
    const tb = parseTelemetryTimestampClient(b.created_at ?? b.fecha ?? null);
    return (Number.isNaN(ta) ? 0 : ta) - (Number.isNaN(tb) ? 0 : tb);
  });
  return { datos, añadidos, reemplazos };
}

export function fetchLecturasEnVivo(
  codigo: string,
  imei: string,
  after?: string | null
) {
  return fetch(`${BASE}/dashboard/lecturas/en-vivo`, {
    method: 'POST',
    headers: sessionHeaders(),
    body: JSON.stringify({ codigo, imei, after: after ?? null }),
  }).then(leer);
}
