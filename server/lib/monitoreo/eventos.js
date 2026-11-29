import { ultimaActualizacionMs } from '../telemetry.js';
import { isEquipoApagado, isEquipoEncendido } from '../powerState.js';
import { effectiveEnRangoFromDispositivo } from '../historicalTelemetry.js';
import { getMargenesSetpoint } from '../rangoTemperatura.js';

export const COBERTURA_MS = 2 * 60 * 60 * 1000;
/** Lecturas seguidas con el set nuevo antes de anotarlo como cambio de cliente. */
export const SET_MUESTRAS_PARA_CAMBIO = 2;
const TIPOS = ['cobertura_inestable', 'apagado', 'fuera_rango'];

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function cerca(a, b) {
  return a != null && b != null && Math.abs(a - b) < 0.05;
}

/**
 * Condición observable ahora. `desconocido` no abre ni cierra nada.
 * La cobertura gana: sin dato fresco no se afirma apagado ni temperatura.
 */
export function clasificarLectura(dispositivo, now = new Date(), rangoOpts = null) {
  const ultimaMs = ultimaActualizacionMs(dispositivo?.ultima_actualizacion);
  const setPoint = num(dispositivo?.ultimo_dato?.set_point);
  const margenes = getMargenesSetpoint(setPoint, rangoOpts);
  const base = {
    ultimaMs: Number.isNaN(ultimaMs) ? null : ultimaMs,
    setPoint,
    margen: { bajo: margenes.inferior, alto: margenes.superior },
  };
  const edad = base.ultimaMs == null ? Infinity : now.getTime() - base.ultimaMs;
  if (edad > COBERTURA_MS) return { ...base, tipo: 'cobertura_inestable' };
  if (isEquipoApagado(dispositivo) === true) return { ...base, tipo: 'apagado' };
  if (isEquipoEncendido(dispositivo) === true) {
    const enRango = effectiveEnRangoFromDispositivo(dispositivo, rangoOpts);
    if (enRango === false) return { ...base, tipo: 'fuera_rango' };
    if (enRango === true) return { ...base, tipo: 'normal' };
  }
  return { ...base, tipo: 'desconocido' };
}

/**
 * Un paso de la sincronización para un equipo.
 * La primera vez ancla el set y, si hay condición, la abre desde ahora.
 * No retrocede a días anteriores.
 */
export function pasoMonitoreo(estado, abiertos, lectura, nowMs) {
  const cursor = {
    visto: true,
    setSostenido: estado?.setSostenido ?? null,
    setCandidato: estado?.setCandidato ?? null,
    setMuestras: estado?.setMuestras ?? 0,
    ultimaMs: estado?.ultimaMs ?? null,
  };
  const abrir = [];
  const cerrar = [];
  const extender = [];
  const cambiosSet = [];
  const lecturaNueva =
    lectura.ultimaMs != null && (cursor.ultimaMs == null || lectura.ultimaMs > cursor.ultimaMs);

  if (!estado?.visto) {
    cursor.setSostenido = lectura.setPoint;
    cursor.setCandidato = null;
    cursor.setMuestras = 0;
    cursor.ultimaMs = lectura.ultimaMs ?? nowMs;
    if (TIPOS.includes(lectura.tipo)) {
      abrir.push(eventoNuevo(lectura.tipo, nowMs, lectura));
    }
    return { cursor, abrir, cerrar, extender, cambiosSet };
  }

  if (lecturaNueva && lectura.setPoint != null) {
    if (cursor.setSostenido == null) {
      cursor.setSostenido = lectura.setPoint;
    } else if (cerca(lectura.setPoint, cursor.setSostenido)) {
      cursor.setCandidato = null;
      cursor.setMuestras = 0;
    } else if (cerca(lectura.setPoint, cursor.setCandidato)) {
      cursor.setMuestras += 1;
      if (cursor.setMuestras >= SET_MUESTRAS_PARA_CAMBIO) {
        cambiosSet.push({
          desdeMs: cursor.ultimaMs ?? lectura.ultimaMs,
          hastaMs: lectura.ultimaMs,
          setAnterior: cursor.setSostenido,
          setNuevo: lectura.setPoint,
          margen: lectura.margen,
        });
        cursor.setSostenido = lectura.setPoint;
        cursor.setCandidato = null;
        cursor.setMuestras = 0;
      }
    } else {
      cursor.setCandidato = lectura.setPoint;
      cursor.setMuestras = 1;
    }
    cursor.ultimaMs = lectura.ultimaMs;
  }

  if (lectura.tipo === 'desconocido') {
    return { cursor, abrir, cerrar, extender, cambiosSet };
  }

  const abiertosTipos = new Set(
    (abiertos ?? []).filter((e) => e.abierto !== false).map((e) => e.tipo)
  );
  const reiniciarFuera = cambiosSet.length > 0 && lectura.tipo === 'fuera_rango';

  for (const tipo of TIPOS) {
    const sigue = tipo === lectura.tipo;
    if (sigue && tipo === 'fuera_rango' && reiniciarFuera) {
      if (abiertosTipos.has(tipo)) cerrar.push({ tipo, hastaMs: nowMs });
      abrir.push(eventoNuevo(tipo, nowMs, lectura));
      continue;
    }
    if (sigue) {
      if (abiertosTipos.has(tipo)) extender.push({ tipo, hastaMs: nowMs });
      else abrir.push(eventoNuevo(tipo, nowMs, lectura));
      continue;
    }
    if (abiertosTipos.has(tipo)) cerrar.push({ tipo, hastaMs: nowMs });
  }

  return { cursor, abrir, cerrar, extender, cambiosSet };
}

function eventoNuevo(tipo, nowMs, lectura) {
  return {
    tipo,
    desdeMs: nowMs,
    hastaMs: nowMs,
    setPoint: lectura.setPoint,
    margen: lectura.margen,
    lecturaMs: lectura.ultimaMs,
  };
}
