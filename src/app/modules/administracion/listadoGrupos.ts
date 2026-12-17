import type { DispositivoUltimoEstado, GrupoEquipo } from '../../types';
import {
  accesoCubreDispositivo,
  imeisDuplicados,
  tokenCubiertoPorFlota,
  tokenCubreDispositivo,
} from './asignacionEquipo';

export type ListadoTemps = {
  setPoint: number | null;
  returnAir: number | null;
  tempSupply1: number | null;
  evaporationCoil: number | null;
};

export type ListadoGrupoBucket<T extends ListadoTemps> = {
  id: string;
  nombre: string;
  devices: T[];
  avg: {
    setPoint: number | null;
    returnAir: number | null;
    tempSupply1: number | null;
    evaporationCoil: number | null;
  };
};

function avgOf(values: Array<number | null | undefined>): number | null {
  const nums = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (nums.length === 0) return null;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

export function averageTemps<T extends ListadoTemps>(devices: T[]) {
  return {
    setPoint: avgOf(devices.map((d) => d.setPoint)),
    returnAir: avgOf(devices.map((d) => d.returnAir)),
    tempSupply1: avgOf(devices.map((d) => d.tempSupply1)),
    evaporationCoil: avgOf(devices.map((d) => d.evaporationCoil)),
  };
}

function deviceRef(d: {
  imei?: string;
  codigo?: string | null;
  id?: string;
  raw?: DispositivoUltimoEstado;
}) {
  const imei = String(d.raw?.imei ?? d.imei ?? d.id ?? '').trim();
  const codigo = (d.raw?.codigo ?? d.codigo ?? null) as string | null;
  return { imei, codigo };
}

function deviceMatchesGroupTokens(
  device: { imei: string; codigo?: string | null },
  tokens: string[],
  duplicados: Set<string>
): boolean {
  if (accesoCubreDispositivo(tokens, device, duplicados)) return true;
  // Equivalencia bare IMEI ↔ CODIGO|IMEI (misma unidad, distinta forma).
  const bare = device.imei;
  const compound = device.codigo
    ? `${String(device.codigo).toUpperCase()}|${bare}`
    : bare;
  return (
    tokenCubiertoPorFlota(tokens, bare) || tokenCubiertoPorFlota(tokens, compound)
  );
}

/**
 * Agrupa dispositivos visibles según los grupos asignados al usuario.
 * Equipos sin grupo van a un bucket especial `ungrouped`.
 */
export function bucketDevicesByGroups<
  T extends ListadoTemps & {
    imei?: string;
    codigo?: string | null;
    id?: string;
    raw?: DispositivoUltimoEstado;
  },
>(
  devices: T[],
  grupos: GrupoEquipo[],
  groupIds: string[] | undefined | null,
  allFleet: DispositivoUltimoEstado[] = []
): ListadoGrupoBucket<T>[] {
  const duplicados = imeisDuplicados(
    allFleet.length
      ? allFleet
      : devices.map((d) => {
          const ref = deviceRef(d);
          return { imei: ref.imei, codigo: ref.codigo };
        })
  );
  const ids = Array.isArray(groupIds) ? groupIds.map(String).filter(Boolean) : [];
  // Si la sesión aún no trae groupIds, usa todos los grupos visibles que
  // intersectan la flota (admin ve los de su cuenta).
  const assigned =
    ids.length > 0
      ? grupos.filter((g) => ids.includes(g.id))
      : grupos.filter((g) => (g.imeis?.length ?? 0) > 0);
  const claimed = new Set<string>();
  const buckets: ListadoGrupoBucket<T>[] = [];

  for (const g of assigned) {
    const tokens = (g.imeis ?? []).map(String);
    const members = devices.filter((d) => {
      const ref = deviceRef(d);
      const key = `${ref.codigo ?? ''}|${ref.imei}`;
      if (!ref.imei || claimed.has(key)) return false;
      if (!deviceMatchesGroupTokens(ref, tokens, duplicados)) return false;
      claimed.add(key);
      return true;
    });
    if (members.length === 0) continue;
    buckets.push({
      id: g.id,
      nombre: g.nombre,
      devices: members,
      avg: averageTemps(members),
    });
  }

  const ungrouped = devices.filter((d) => {
    const ref = deviceRef(d);
    return !claimed.has(`${ref.codigo ?? ''}|${ref.imei}`);
  });
  if (ungrouped.length > 0) {
    buckets.push({
      id: '__ungrouped__',
      nombre: '',
      devices: ungrouped,
      avg: averageTemps(ungrouped),
    });
  }

  return buckets;
}

export function deviceInGroupTokens(
  device: { imei: string; codigo?: string | null },
  tokens: string[],
  duplicados: Set<string>
): boolean {
  return tokens.some((t) => tokenCubreDispositivo(t, device, duplicados));
}
