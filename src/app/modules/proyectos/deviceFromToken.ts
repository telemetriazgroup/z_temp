import type { DispositivoUltimoEstado } from '../../types';
import {
  accesoCubreDispositivo,
  imeisDuplicados,
  tokenCubiertoPorFlota,
} from '../administracion/asignacionEquipo';

export function findDeviceByToken(
  dispositivos: DispositivoUltimoEstado[],
  token: string | null | undefined
): DispositivoUltimoEstado | undefined {
  const t = String(token || '').trim();
  if (!t || !dispositivos.length) return undefined;
  const dups = imeisDuplicados(dispositivos);
  const hit = dispositivos.find((d) =>
    accesoCubreDispositivo([t], d, dups)
  );
  if (hit) return hit;
  return dispositivos.find((d) =>
    tokenCubiertoPorFlota([t], d.imei) ||
    tokenCubiertoPorFlota(
      [t],
      d.codigo ? `${String(d.codigo).toUpperCase()}|${d.imei}` : d.imei
    )
  );
}
