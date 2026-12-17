import { listGruposEquipos } from './gruposEquiposRepository.js';
import { readJson, writeJson } from './store.js';

const PROYECTOS_FILE = 'proyectos.json';
export const NATIONAL_USA_PROYECTO_ID = 'prj-national-usa-v01';

const DEVICE_MAP = [
  {
    id: 'ctr-n01',
    codigo: 'N-01',
    label: 'N-01',
    rect: { x: 7.5, y: 36, w: 42, h: 16.1 },
    tieneMaquinaReefer: true,
    maquinaRect: { x: 7.3, y: 38, w: 2, h: 12 },
    grupoNombre: '3XL',
    deviceToken: 'TUNEL|NATIONAL_USA_UNIT555',
  },
  {
    id: 'ctr-n02',
    codigo: 'N-02',
    label: 'N-02',
    rect: { x: 7.5, y: 52.1, w: 42, h: 15.6 },
    tieneMaquinaReefer: false,
    grupoNombre: null,
    deviceToken: null,
  },
  {
    id: 'ctr-n03',
    codigo: 'N-03',
    label: 'N-03',
    rect: { x: 7.5, y: 67.7, w: 42, h: 15.2 },
    tieneMaquinaReefer: true,
    maquinaRect: { x: 7.3, y: 69.5, w: 2, h: 12 },
    grupoNombre: '3XL',
    deviceToken: 'TUNEL|NATIONAL_USA_UNIT444',
  },
  {
    id: 'ctr-n04',
    codigo: 'N-04',
    label: 'N-04',
    rect: { x: 51.5, y: 21, w: 42, h: 15 },
    tieneMaquinaReefer: true,
    maquinaRect: { x: 92.3, y: 22.6, w: 1.8, h: 12 },
    grupoNombre: '4XL',
    deviceToken: 'TUNEL|NATIONAL_USA_UNIT333',
  },
  {
    id: 'ctr-n05',
    codigo: 'N-05',
    label: 'N-05',
    rect: { x: 51.5, y: 36, w: 42, h: 16.1 },
    tieneMaquinaReefer: true,
    maquinaRect: { x: 92.3, y: 38, w: 1.8, h: 12 },
    grupoNombre: '4XL',
    deviceToken: 'TUNEL|NATIONAL_USA_UNIT222',
  },
  {
    id: 'ctr-n06',
    codigo: 'N-06',
    label: 'N-06',
    rect: { x: 51.5, y: 52.1, w: 42, h: 15.6 },
    tieneMaquinaReefer: false,
    grupoNombre: null,
    deviceToken: null,
  },
  {
    id: 'ctr-n07',
    codigo: 'N-07',
    label: 'N-07',
    rect: { x: 51.5, y: 67.7, w: 42, h: 15.2 },
    tieneMaquinaReefer: true,
    maquinaRect: { x: 92.3, y: 69.5, w: 1.8, h: 12 },
    grupoNombre: '4XL',
    deviceToken: 'TUNEL|NATIONAL_USA_UNIT111',
  },
];

function findGrupoId(grupos, nombre) {
  const key = String(nombre || '').toLowerCase();
  const byName = grupos.find(
    (g) => String(g.nombre || '').trim().toLowerCase() === key
  );
  if (byName) return byName.id;
  const byId = grupos.find((g) => String(g.id || '').toLowerCase().includes(key));
  return byId?.id ?? null;
}

/** Construye el proyecto NATIONAL USA – V01 con grupos vivos 4XL/3XL. */
export function buildNationalUsaProyecto() {
  const grupos = listGruposEquipos();
  const id4 = findGrupoId(grupos, '4XL') || 'geq-usa-4xl-1797536038166';
  const id3 = findGrupoId(grupos, '3XL') || 'geq-usa-3xl-1797536038169';
  const groupIdByNombre = { '4XL': id4, '3XL': id3 };

  const now = new Date().toISOString();
  return {
    id: NATIONAL_USA_PROYECTO_ID,
    nombre: 'NATIONAL USA – V01',
    descripcion:
      'Plano 10020262014-V01. Contenedores N-01…N-07 con máquinas reefer (azul) mapeadas a telemetría.',
    planoUrl: '/reefer/planos/national-usa-10020262014-v01.png',
    ownerUsername: 'NATIONAL_USA',
    groupIds: [id4, id3],
    contenedores: DEVICE_MAP.map((c) => ({
      id: c.id,
      codigo: c.codigo,
      label: c.label,
      rect: { ...c.rect },
      tieneMaquinaReefer: c.tieneMaquinaReefer,
      maquinaRect: c.maquinaRect ? { ...c.maquinaRect } : undefined,
      groupId: c.grupoNombre ? groupIdByNombre[c.grupoNombre] ?? null : null,
      deviceToken: c.deviceToken,
    })),
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Inserta o actualiza NATIONAL USA – V01 (plano calibrado + 5 IMEI + grupos 4XL/3XL).
 * No toca cuentas de usuario.
 */
export function ensureNationalUsaProyecto() {
  const next = buildNationalUsaProyecto();
  const raw = readJson(PROYECTOS_FILE, []);
  const list = Array.isArray(raw) ? [...raw] : [];
  const idx = list.findIndex(
    (p) =>
      p?.id === NATIONAL_USA_PROYECTO_ID ||
      String(p?.nombre || '').trim() === 'NATIONAL USA – V01'
  );
  if (idx >= 0) {
    next.createdAt = list[idx].createdAt || next.createdAt;
    list[idx] = next;
  } else {
    list.unshift(next);
  }
  writeJson(PROYECTOS_FILE, list);
  return { ...next };
}
