import { readJson, writeJson, uid } from './store.js';
import {
  isSuperAdminUser,
  isAdminUser,
  canManageUsers,
} from './usersRepository.js';
import { resolveUserEffectiveImeis } from './gruposEquiposRepository.js';
import { tokenCubiertoPorFlota } from './asignacionEquipo.js';

const PROYECTOS_FILE = 'proyectos.json';

function readRaw() {
  const raw = readJson(PROYECTOS_FILE, []);
  return Array.isArray(raw) ? raw : [];
}

function writeAll(list) {
  writeJson(PROYECTOS_FILE, list);
}

function optStr(value) {
  const s = value?.toString().trim();
  return s ? s : undefined;
}

function normalizeRect(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const x = Number(raw.x);
  const y = Number(raw.y);
  const w = Number(raw.w);
  const h = Number(raw.h);
  if (![x, y, w, h].every((n) => Number.isFinite(n))) return null;
  return {
    x: Math.max(0, Math.min(100, x)),
    y: Math.max(0, Math.min(100, y)),
    w: Math.max(0.5, Math.min(100, w)),
    h: Math.max(0.5, Math.min(100, h)),
  };
}

function normalizeContenedor(input, idx = 0) {
  if (!input || typeof input !== 'object') {
    throw new Error(`Contenedor inválido (#${idx + 1})`);
  }
  const codigo = optStr(input.codigo);
  if (!codigo) throw new Error(`Contenedor #${idx + 1}: código obligatorio`);
  const rect = normalizeRect(input.rect);
  if (!rect) throw new Error(`Contenedor ${codigo}: rectángulo inválido`);
  const tieneMaquinaReefer = input.tieneMaquinaReefer === true;
  const maquinaRect = input.maquinaRect ? normalizeRect(input.maquinaRect) : null;
  return {
    id: optStr(input.id) || uid('ctr'),
    codigo,
    label: optStr(input.label) || codigo,
    rect,
    tieneMaquinaReefer,
    maquinaRect: tieneMaquinaReefer ? maquinaRect || undefined : undefined,
    groupId: optStr(input.groupId) || null,
    deviceToken: tieneMaquinaReefer ? optStr(input.deviceToken) || null : null,
  };
}

function validateProyecto(input, { requireId = false } = {}) {
  if (!input || typeof input !== 'object') throw new Error('Proyecto inválido');
  const nombre = optStr(input.nombre);
  if (!nombre) throw new Error('El nombre del proyecto es obligatorio');

  const contenedores = Array.isArray(input.contenedores)
    ? input.contenedores.map((c, i) => normalizeContenedor(c, i))
    : [];
  const codes = new Set();
  for (const c of contenedores) {
    const key = c.codigo.toUpperCase();
    if (codes.has(key)) throw new Error(`Contenedor duplicado: ${c.codigo}`);
    codes.add(key);
  }

  const groupIds = Array.isArray(input.groupIds)
    ? [...new Set(input.groupIds.map(String).filter(Boolean))]
    : [];

  return {
    id: requireId
      ? String(input.id).trim()
      : optStr(input.id) || uid('prj'),
    nombre,
    descripcion: optStr(input.descripcion) || '',
    planoUrl: optStr(input.planoUrl) || '',
    ownerUsername: optStr(input.ownerUsername) || '',
    groupIds,
    contenedores,
    createdAt: input.createdAt ?? new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

function actorFleetTokens(actor) {
  if (!actor) return [];
  if (isSuperAdminUser(actor)) return null;
  const eff = resolveUserEffectiveImeis(actor);
  if (eff == null) return null;
  return eff.map(String);
}

function actorMayUseDeviceToken(actor, deviceToken) {
  if (!deviceToken) return true;
  if (!actor || isSuperAdminUser(actor)) return true;
  const allowed = actorFleetTokens(actor);
  if (allowed == null) return true;
  return tokenCubiertoPorFlota(allowed, deviceToken);
}

function assertContenedoresInFleet(actor, contenedores) {
  for (const c of contenedores) {
    if (!c.deviceToken) continue;
    if (!actorMayUseDeviceToken(actor, c.deviceToken)) {
      throw new Error(
        `No puede asignar ${c.deviceToken} al contenedor ${c.codigo}: fuera de su flota`
      );
    }
  }
}

function proyectoVisibleToActor(proyecto, actor) {
  if (!actor) return false;
  if (isSuperAdminUser(actor)) return true;
  const owner = String(proyecto.ownerUsername || '').toLowerCase();
  const me = String(actor.username || '').toLowerCase();
  if (owner && owner === me) return true;
  if (isAdminUser(actor) && owner === me) return true;

  const allowed = actorFleetTokens(actor);
  if (allowed == null) return true;
  const tokens = (proyecto.contenedores || [])
    .map((c) => c.deviceToken)
    .filter(Boolean);
  if (tokens.length === 0) {
    // Sin IMEI aún: visible si el admin creador es el dueño o el usuario pertenece a su árbol
    return (
      canManageUsers(actor) &&
      owner === me
    );
  }
  return tokens.some((t) => tokenCubiertoPorFlota(allowed, t));
}

export function listProyectos() {
  return readRaw().map((p) => validateProyecto(p, { requireId: true }));
}

export function listProyectosForActor(actor) {
  return listProyectos().filter((p) => proyectoVisibleToActor(p, actor));
}

export function getProyectoById(id) {
  const key = String(id ?? '').trim();
  if (!key) return null;
  return listProyectos().find((p) => p.id === key) ?? null;
}

export function addProyecto(input, actor) {
  if (!actor || !isSuperAdminUser(actor)) {
    throw new Error('Solo el superadmin administra proyectos');
  }
  const list = readRaw();
  const next = validateProyecto({
    ...input,
    ownerUsername: optStr(input.ownerUsername) || actor.username,
  });
  assertContenedoresInFleet(actor, next.contenedores);
  if (list.some((p) => p.id === next.id)) {
    throw new Error('Ya existe un proyecto con ese id');
  }
  list.push(next);
  writeAll(list);
  return { ...next };
}

export function updateProyecto(id, patch, actor) {
  if (!actor || !isSuperAdminUser(actor)) {
    throw new Error('Solo el superadmin administra proyectos');
  }
  const list = readRaw();
  const idx = list.findIndex((p) => p.id === id);
  if (idx === -1) throw new Error('Proyecto no encontrado');
  const prev = validateProyecto(list[idx], { requireId: true });

  const next = validateProyecto(
    {
      ...prev,
      ...patch,
      id: prev.id,
      ownerUsername:
        patch.ownerUsername !== undefined
          ? optStr(patch.ownerUsername) || prev.ownerUsername
          : prev.ownerUsername,
      createdAt: prev.createdAt,
    },
    { requireId: true }
  );
  assertContenedoresInFleet(actor, next.contenedores);
  list[idx] = next;
  writeAll(list);
  return { ...next };
}

export function deleteProyecto(id, actor) {
  if (!actor || !isSuperAdminUser(actor)) {
    throw new Error('Solo el superadmin administra proyectos');
  }
  const list = readRaw();
  const prev = list.find((p) => p.id === id);
  if (!prev) throw new Error('Proyecto no encontrado');
  writeAll(list.filter((p) => p.id !== id));
  return true;
}

export { proyectoVisibleToActor, actorMayUseDeviceToken };
