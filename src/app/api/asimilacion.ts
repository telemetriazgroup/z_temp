const BASE = import.meta.env.VITE_CORREO_API_BASE ?? '/reefer/api/correo';

export type CampoAsimilacionMeta = {
  key: string;
  label: string;
  unit?: string;
};

export type FormatoFechaMeta = {
  id: string;
  label: string;
  example: string;
};

export type LoteAsimilacion = {
  id: string;
  row_key: string;
  imei: string;
  codigo: string;
  actor: string;
  campos: string[];
  formato_fecha: string;
  zona: string;
  filas_ok: number;
  filas_error: number;
  filas_omitidas: number;
  rango_desde: string | null;
  rango_hasta: string | null;
  nota: string | null;
  created_at: string;
};

export type PreviewAsimilacion = {
  campos: string[];
  formatoFecha: string;
  filasLeidas: number;
  filasOk: number;
  filasError: number;
  filasOmitidas: number;
  rango_desde: string | null;
  rango_hasta: string | null;
  erroresMuestra: Array<{ fila: number; error: string; valor: string }>;
};

export type PuntoAsimilacion = Record<string, unknown> & {
  created_at: string;
  fecha?: string;
  asimilacion?: boolean;
  asimilacion_id?: string;
  asimilacion_lote_id?: string;
};

function sessionHeaders(json = true): HeadersInit {
  const h: Record<string, string> = {};
  if (json) h['Content-Type'] = 'application/json';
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
    /* sin sesión */
  }
  return h;
}

async function leerJson<T>(res: Response): Promise<T> {
  const body = (await res.json()) as {
    ok?: boolean;
    error?: string;
    data?: T;
    lotes?: LoteAsimilacion[];
    puntos?: PuntoAsimilacion[];
  };
  if (!res.ok || body.ok === false) {
    throw new Error(body.error || `Error ${res.status}`);
  }
  return (body.data ?? body) as T;
}

export async function fetchAsimilacionMeta(): Promise<{
  campos: CampoAsimilacionMeta[];
  formatosFecha: FormatoFechaMeta[];
  zona: string;
  maxFilas: number;
}> {
  const res = await fetch(`${BASE}/dashboard/asimilacion/meta`, {
    headers: sessionHeaders(),
  });
  return leerJson(res);
}

export async function descargarPlantillaAsimilacion(
  campos: string[],
  formatoFecha: string
): Promise<Blob> {
  const res = await fetch(`${BASE}/dashboard/asimilacion/plantilla`, {
    method: 'POST',
    headers: sessionHeaders(),
    body: JSON.stringify({ campos, formatoFecha }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error || `Error ${res.status}`);
  }
  return res.blob();
}

export async function previewAsimilacion(body: {
  codigo: string;
  imei: string;
  campos: string[];
  formatoFecha: string;
  fileBase64: string;
}): Promise<PreviewAsimilacion> {
  const res = await fetch(`${BASE}/dashboard/asimilacion/preview`, {
    method: 'POST',
    headers: sessionHeaders(),
    body: JSON.stringify(body),
  });
  return leerJson(res);
}

export async function commitAsimilacion(body: {
  codigo: string;
  imei: string;
  campos: string[];
  formatoFecha: string;
  fileBase64: string;
  nota?: string;
}): Promise<{
  id: string;
  filas_ok: number;
  rango_desde: string | null;
  rango_hasta: string | null;
}> {
  const res = await fetch(`${BASE}/dashboard/asimilacion/commit`, {
    method: 'POST',
    headers: sessionHeaders(),
    body: JSON.stringify(body),
  });
  return leerJson(res);
}

export async function fetchLotesAsimilacion(codigo: string, imei: string) {
  const q = new URLSearchParams({ codigo, imei });
  const res = await fetch(`${BASE}/dashboard/asimilacion/lotes?${q}`, {
    headers: sessionHeaders(),
  });
  const body = (await res.json()) as {
    ok?: boolean;
    error?: string;
    lotes?: LoteAsimilacion[];
  };
  if (!res.ok || body.ok === false) {
    throw new Error(body.error || `Error ${res.status}`);
  }
  return body.lotes ?? [];
}

export async function borrarLoteAsimilacion(id: string) {
  const res = await fetch(
    `${BASE}/dashboard/asimilacion/lotes/${encodeURIComponent(id)}`,
    { method: 'DELETE', headers: sessionHeaders() }
  );
  return leerJson(res);
}

export async function fetchLecturasAsimilacion(
  codigo: string,
  imei: string,
  desde: string,
  hasta: string
): Promise<PuntoAsimilacion[]> {
  const q = new URLSearchParams({ codigo, imei, desde, hasta });
  const res = await fetch(`${BASE}/dashboard/asimilacion/lecturas?${q}`, {
    headers: sessionHeaders(),
  });
  const body = (await res.json()) as {
    ok?: boolean;
    error?: string;
    puntos?: PuntoAsimilacion[];
  };
  if (!res.ok || body.ok === false) {
    throw new Error(body.error || `Error ${res.status}`);
  }
  return body.puntos ?? [];
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const r = String(reader.result ?? '');
      const b64 = r.includes(',') ? r.split(',')[1] : r;
      resolve(b64 || '');
    };
    reader.onerror = () => reject(new Error('No se pudo leer el archivo'));
    reader.readAsDataURL(file);
  });
}
