const BASE = import.meta.env.VITE_CORREO_API_BASE ?? '/reefer/api/correo';

export type PuntoRegularizacion = {
  id: string;
  imei: string;
  codigo: string;
  lectura_at: string;
  payload: Record<string, number>;
  nota: string | null;
  actor: string | null;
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

async function leer(res: Response) {
  const body = (await res.json()) as { ok?: boolean; error?: string; puntos?: PuntoRegularizacion[]; punto?: PuntoRegularizacion };
  if (!res.ok || body.ok === false) {
    throw new Error(body.error || 'No se pudo regularizar el equipo');
  }
  return body;
}

export function fetchRegularizacion(codigo: string, imei: string) {
  const q = new URLSearchParams({ codigo, imei });
  return fetch(`${BASE}/dashboard/regularizacion?${q}`, { headers: sessionHeaders() }).then(leer);
}

export function crearRegularizacion(body: Record<string, unknown>) {
  return fetch(`${BASE}/dashboard/regularizacion`, {
    method: 'POST',
    headers: sessionHeaders(),
    body: JSON.stringify(body),
  }).then(leer);
}

export function quitarRegularizacion(id: string) {
  return fetch(`${BASE}/dashboard/regularizacion/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: sessionHeaders(),
  }).then(leer);
}
