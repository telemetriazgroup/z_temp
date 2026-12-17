import type { Proyecto } from '../../types';

const BASE = import.meta.env.VITE_CORREO_API_BASE ?? '/reefer/api/correo';

function headers(username?: string | null): HeadersInit {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  if (username?.trim()) h['X-ZTrack-User'] = username.trim();
  return h;
}

async function parseRes<T>(res: Response): Promise<T> {
  const body = (await res.json()) as T & { ok?: boolean; error?: string };
  if (!res.ok || body.ok === false) {
    throw new Error((body as { error?: string }).error ?? `Error ${res.status}`);
  }
  return body;
}

export async function fetchProyectos(actingUser: string): Promise<Proyecto[]> {
  const res = await fetch(`${BASE}/proyectos`, {
    headers: headers(actingUser),
  });
  const body = await parseRes<{ data: Proyecto[] }>(res);
  return body.data;
}

export async function fetchProyecto(
  id: string,
  actingUser: string
): Promise<Proyecto> {
  const res = await fetch(`${BASE}/proyectos/${encodeURIComponent(id)}`, {
    headers: headers(actingUser),
  });
  const body = await parseRes<{ data: Proyecto }>(res);
  return body.data;
}

export async function createProyecto(
  input: Partial<Proyecto>,
  actingUser: string
): Promise<Proyecto> {
  const res = await fetch(`${BASE}/proyectos`, {
    method: 'POST',
    headers: headers(actingUser),
    body: JSON.stringify(input),
  });
  const body = await parseRes<{ data: Proyecto }>(res);
  return body.data;
}

/** Restaura NATIONAL USA – V01 con plano calibrado, grupos 4XL/3XL y 5 IMEI. */
export async function ensureNationalUsaProyecto(
  actingUser: string
): Promise<Proyecto> {
  const res = await fetch(`${BASE}/proyectos/ensure-national-usa`, {
    method: 'POST',
    headers: headers(actingUser),
    body: '{}',
  });
  const body = await parseRes<{ data: Proyecto }>(res);
  return body.data;
}

/** Sube PNG/JPG/WebP del plano; devuelve URL servida por la API. */
export async function uploadPlanoProyecto(
  file: File,
  actingUser: string
): Promise<{ filename: string; url: string }> {
  const dataBase64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const b64 = result.includes(',') ? result.split(',')[1] ?? '' : result;
      resolve(b64);
    };
    reader.onerror = () => reject(new Error('No se pudo leer el archivo'));
    reader.readAsDataURL(file);
  });
  const res = await fetch(`${BASE}/proyectos/plano`, {
    method: 'POST',
    headers: headers(actingUser),
    body: JSON.stringify({ filename: file.name, dataBase64 }),
  });
  const body = await parseRes<{ data: { filename: string; url: string } }>(res);
  return body.data;
}

export async function updateProyectoOnServer(
  id: string,
  patch: Partial<Proyecto>,
  actingUser: string
): Promise<Proyecto> {
  const res = await fetch(`${BASE}/proyectos/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: headers(actingUser),
    body: JSON.stringify(patch),
  });
  const body = await parseRes<{ data: Proyecto }>(res);
  return body.data;
}

export async function deleteProyectoOnServer(
  id: string,
  actingUser: string
): Promise<void> {
  const res = await fetch(`${BASE}/proyectos/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: headers(actingUser),
  });
  await parseRes(res);
}
