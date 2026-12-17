export {
  fetchProyectos,
  fetchProyecto,
  createProyecto,
  updateProyectoOnServer,
  deleteProyectoOnServer,
  ensureNationalUsaProyecto,
  uploadPlanoProyecto,
} from './proyectosApi';
export {
  buildUbicacionIndex,
  lookupUbicacion,
  type UbicacionEnProyecto,
} from './ubicacionEnProyecto';
export { findDeviceByToken } from './deviceFromToken';

export function tokenToImei(token: string | null | undefined): string {
  const t = String(token || '').trim();
  if (!t) return '';
  if (t.includes('|')) return t.slice(t.indexOf('|') + 1);
  return t;
}

export function displayToken(token: string | null | undefined): string {
  const t = String(token || '').trim();
  if (!t) return '—';
  return tokenToImei(t);
}
