import { horasSinComunicacion } from '../enlaceCaido.js';

const HORAS_COBERTURA = 2;

/**
 * La hora de la flota puede quedar atrás de una lectura que solo aparece al armar la gráfica.
 * El silencio empieza en la comunicación más reciente de las tres: flota, evento guardado y última lectura.
 */
export function referenciaCobertura({ flota, guardado, ultimaLectura, now = new Date() }) {
  const ahora = now instanceof Date ? now.getTime() : new Date(now).getTime();
  const marcas = [flota, guardado, ultimaLectura]
    .map((v) => {
      const t = new Date(v || 0).getTime();
      return Number.isFinite(t) && t > 0 && t <= ahora + 60_000 ? t : null;
    })
    .filter((t) => t != null);
  if (!marcas.length || !Number.isFinite(ahora)) return { since: null, horas: null };
  const sinceMs = Math.max(...marcas);
  return {
    since: new Date(sinceMs).toISOString(),
    horas: Math.max(0, (ahora - sinceMs) / 3600000),
  };
}

/** Cobertura inestable solo si lleva más de 2 horas sin información nueva. */
export function marcaCobertura(dispositivo, now = new Date()) {
  const base = dispositivo?._flota || dispositivo || {};
  const estado = String(base.estado_conexion || dispositivo?.estado_conexion || '').toLowerCase();
  const horas = horasSinComunicacion(base.ultima_actualizacion ? base : dispositivo, now);
  const since = base.ultima_actualizacion || dispositivo?.ultima_actualizacion || null;
  return {
    inestable: horas != null && horas > HORAS_COBERTURA,
    estado,
    horas,
    since,
  };
}

export function horasTexto(horas) {
  const n = Number(horas);
  if (!Number.isFinite(n)) return 'sin marca de tiempo';
  if (n < 1) return `${Math.max(1, Math.round(n * 60))} min`;
  return `${Math.round(n * 10) / 10} h`;
}

function fraseVuelta(kind) {
  if (kind === 'fuera_linea') return ['Ya volvió la cobertura.', 'cobertura inestable'];
  if (kind === 'apagado') return ['Ya encendió.', 'apagado'];
  return ['Ya volvió a rango.', 'fuera de rango'];
}

/** Rótulo azul de la gráfica de cierre. No es una alerta nueva. */
export function leyendaVuelta(kind) {
  if (kind === 'fuera_linea') return 'EQUIPO VOLVIO A COBERTURA';
  if (kind === 'fuera_rango') return 'EQUIPO VOLVIO A RANGO';
  return null;
}

/**
 * Una sola leyenda cuando el mismo equipo cierra varios eventos a la vez
 * (evita spam de dos gráficas idénticas: rango + cobertura).
 */
export function leyendaVueltaCombinada(kinds = []) {
  const set = new Set((kinds || []).map(String).filter(Boolean));
  if (!set.size) return null;
  if (set.size === 1) return leyendaVuelta([...set][0]);
  if (set.has('fuera_rango') && set.has('fuera_linea')) return 'EQUIPO VOLVIO A RANGO Y COBERTURA';
  if (set.has('fuera_rango') && set.has('apagado')) return 'EQUIPO VOLVIO A RANGO Y ENCENDIO';
  if (set.has('fuera_linea') && set.has('apagado')) return 'EQUIPO VOLVIO A COBERTURA Y ENCENDIO';
  return 'EQUIPO RECUPERADO';
}

/** Texto del aviso de cierre: qué pasó, cuánto duró y cómo está ahora. */
export function textoRecuperacionGrupo({ kind, horas, desde, hasta, ahora, agradecio = false }) {
  const [vuelta, situacion] = fraseVuelta(kind);
  const duracion = Number.isFinite(Number(horas))
    ? `Estuvo en ${situacion} ${horasTexto(horas)}, desde ${desde || 'sin marca'} hasta ${hasta || 'ahora'}.`
    : `Estuvo en ${situacion}. No hay marca del inicio.`;
  const estado = String(ahora || '').trim();
  const gracias = agradecio ? 'Gracias por el apoyo.' : '';
  return [vuelta, duracion, estado ? `Ahora: ${estado}.` : '', gracias].filter(Boolean).join('\n');
}

const ORDEN_VUELTA = ['fuera_rango', 'apagado', 'fuera_linea'];

/**
 * Un solo relato cuando hay varias recuperaciones del mismo equipo
 * (p. ej. volvió a rango y a cobertura en el mismo instante).
 */
export function textoRecuperacionGrupoCombinado(items = [], { ahora = '', agradecio = false } = {}) {
  const lista = (Array.isArray(items) ? items : [])
    .filter((it) => it && it.kind)
    .slice()
    .sort(
      (a, b) =>
        ORDEN_VUELTA.indexOf(a.kind) - ORDEN_VUELTA.indexOf(b.kind) ||
        String(a.kind).localeCompare(String(b.kind))
    );
  if (!lista.length) return '';
  if (lista.length === 1) {
    return textoRecuperacionGrupo({ ...lista[0], ahora, agradecio });
  }
  const titulares = [];
  if (lista.some((it) => it.kind === 'fuera_rango')) titulares.push('Ya volvió a rango');
  if (lista.some((it) => it.kind === 'apagado')) titulares.push('ya encendió');
  if (lista.some((it) => it.kind === 'fuera_linea')) titulares.push('ya volvió la cobertura');
  const cabeza =
    titulares.length === 2
      ? `${titulares[0]} y ${titulares[1]}.`
      : `${titulares.slice(0, -1).join(', ')} y ${titulares[titulares.length - 1]}.`;
  const lineas = [cabeza.charAt(0).toUpperCase() + cabeza.slice(1)];
  for (const it of lista) {
    const [, situacion] = fraseVuelta(it.kind);
    const duracion = Number.isFinite(Number(it.horas))
      ? `Estuvo en ${situacion} ${horasTexto(it.horas)}, desde ${it.desde || 'sin marca'} hasta ${it.hasta || 'ahora'}.`
      : `Estuvo en ${situacion}. No hay marca del inicio.`;
    lineas.push(duracion);
  }
  const estado = String(ahora || '').trim();
  if (estado) lineas.push(`Ahora: ${estado}.`);
  if (agradecio) lineas.push('Gracias por el apoyo.');
  return lineas.join('\n');
}

/**
 * La misma regla con la que el asistente avisa o se queda callado.
 * `pronto` es cuando ya pasó tres cuartos del umbral.
 */
export function decisionDeAlerta({ condicion, horas, umbral, enVentana, yaEnviado, suspendida, graficaEnRango }) {
  if (graficaEnRango) {
    return {
      enviar: false,
      pronto: false,
      motivo: 'La gráfica de 12 h muestra que el retorno volvió a rango. No se avisa el episodio anterior.',
    };
  }
  if (suspendida) {
    return { enviar: false, pronto: false, motivo: 'La alerta de este equipo está suspendida.' };
  }
  if (!condicion) {
    return {
      enviar: false,
      pronto: false,
      motivo: 'Sin condición de alerta: el enlace es reciente y no hay apagado ni salida de rango.',
    };
  }
  if (!enVentana) {
    return { enviar: false, pronto: false, motivo: 'Fuera del horario en que este grupo avisa solo.' };
  }
  const umbralN = Number(umbral);
  const horasN = Number(horas);
  if (!Number.isFinite(horasN)) {
    return { enviar: false, pronto: false, motivo: 'Hay una condición, pero no hay hora de inicio para medir el umbral.' };
  }
  if (!(horasN >= umbralN)) {
    const pronto = umbralN > 0 && horasN / umbralN >= 0.75;
    return {
      enviar: false,
      pronto,
      motivo: `Lleva ${horasTexto(horasN)} y el umbral de este grupo es ${umbralN} h.`,
    };
  }
  if (yaEnviado) {
    return {
      enviar: false,
      pronto: false,
      motivo: 'Ya se avisó este episodio. No se repite hasta que el equipo vuelva a rango y pase al menos una hora.',
    };
  }
  return {
    enviar: true,
    pronto: false,
    motivo: `Lleva ${horasTexto(horasN)} y supera el umbral de ${umbralN} h. Corresponde avisar.`,
  };
}

export function textoCoberturaInestable(since, now = new Date()) {
  let cuando = '';
  const fecha = since ? new Date(since) : null;
  if (fecha && !Number.isNaN(fecha.getTime())) {
    const texto = new Intl.DateTimeFormat('es-PE', {
      timeZone: 'America/Lima',
      day: 'numeric',
      month: 'long',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(fecha);
    cuando = ` desde ${texto}`;
  }
  return `Cobertura inestable. No se tiene información actualizada del equipo${cuando}. Validar que el equipo puede estar apagado. La gráfica muestra las últimas 12 horas que el equipo sí transmitió.`;
}
