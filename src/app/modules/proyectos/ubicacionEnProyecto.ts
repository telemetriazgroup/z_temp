import type {
  DispositivoUltimoEstado,
  Proyecto,
  ProyectoContenedor,
} from '../../types';
import {
  accesoCubreDispositivo,
  imeisDuplicados,
  tokenCubiertoPorFlota,
  tokenDeDispositivo,
} from '../administracion/asignacionEquipo';

export type UbicacionEnProyecto = {
  proyecto: Proyecto;
  contenedor: ProyectoContenedor;
};

function deviceMatchesToken(
  d: { imei: string; codigo?: string | null },
  token: string,
  duplicados: Set<string>
): boolean {
  if (accesoCubreDispositivo([token], d, duplicados)) return true;
  const bare = d.imei;
  const compound = d.codigo
    ? `${String(d.codigo).toUpperCase()}|${bare}`
    : bare;
  return (
    tokenCubiertoPorFlota([token], bare) ||
    tokenCubiertoPorFlota([token], compound)
  );
}

/** Índice imei/token → ubicación en proyecto (primer match). */
export function buildUbicacionIndex(
  proyectos: Proyecto[],
  dispositivos: DispositivoUltimoEstado[] = []
): Map<string, UbicacionEnProyecto> {
  const dups = imeisDuplicados(dispositivos);
  const map = new Map<string, UbicacionEnProyecto>();

  for (const proyecto of proyectos) {
    for (const contenedor of proyecto.contenedores ?? []) {
      const token = String(contenedor.deviceToken || '').trim();
      if (!token) continue;
      const loc: UbicacionEnProyecto = { proyecto, contenedor };

      const keys = new Set<string>([token, token.toUpperCase()]);
      if (token.includes('|')) {
        keys.add(token.slice(token.indexOf('|') + 1));
      }

      if (dispositivos.length) {
        for (const d of dispositivos) {
          if (!deviceMatchesToken(d, token, dups)) continue;
          keys.add(d.imei);
          keys.add(tokenDeDispositivo(d, dups));
          if (d.codigo) {
            keys.add(`${String(d.codigo).toUpperCase()}|${d.imei}`);
            keys.add(`${d.codigo}-${d.imei}`);
          }
        }
      }

      for (const k of keys) {
        if (k && !map.has(k)) map.set(k, loc);
      }
    }
  }
  return map;
}

export function lookupUbicacion(
  index: Map<string, UbicacionEnProyecto>,
  device: { imei?: string; codigo?: string | null },
  duplicados?: Set<string>
): UbicacionEnProyecto | undefined {
  const imei = String(device.imei || '').trim();
  if (!imei) return undefined;
  const codigo = device.codigo ? String(device.codigo).toUpperCase() : '';
  const candidates = [
    imei,
    codigo ? `${codigo}|${imei}` : '',
    codigo ? `${codigo}-${imei}` : '',
    duplicados ? tokenDeDispositivo({ imei, codigo }, duplicados) : '',
  ].filter(Boolean);
  for (const c of candidates) {
    const hit = index.get(c);
    if (hit) return hit;
  }
  return undefined;
}
