/**
 * Trazabilidad de decisiones del asistente de grupos WhatsApp.
 * Lee incidentes automáticos + notas de sistema para afinar la lógica de envío.
 */
import { query } from '../db.js';
import { ensureWaSchema } from './schema.js';
import { readJson } from '../store.js';

const AVISOS = 'grupos_wa_avisos.json';

/** Resumen vivo de la lógica (para la UI de trazabilidad). */
export function resumenLogicaAlertas() {
  return {
    titulo: 'Lógica de alertas a grupos de WhatsApp',
    objetivo:
      'Avisar con criterio humano: priorizar casos graves y diferir los leves que tienden a recuperarse, dejando registro de cada decisión.',
    tipos: [
      {
        id: 'fuera_rango',
        nombre: 'Fuera de rango',
        puntos: [
          'Cuenta horas desde la última vez que el retorno estuvo en banda (gráfica 12 h; deshielo ≤2 h se descuenta).',
          'Umbral del grupo (p. ej. 2 h o 3 h) + ventana horaria (p. ej. 05:00–22:00 Lima).',
          'Antes del primer aviso: si está ≤10 °C del borde y no se aleja → espera 30 min (evento no avisado por proximidad). Si tras eso ≤5 °C → otros 30 min.',
          'Tras el primer aviso: recordatorio en texto ~1 h; gráfica nueva ~3 h; hasta 3 esperas de 30 min si la pendiente baja hacia el rango (zona cercana 3 °C).',
          'Si el grupo nombra el equipo → silencio 3 h. Al volver a rango → aviso de vuelta (o cierre silencioso si solo hubo prealerta).',
        ],
      },
      {
        id: 'apagado',
        nombre: 'Apagado',
        puntos: [
          'Equipo con power off, o nombre con «4G» sin trama (se clasifica como APAGADO, no como sin cobertura).',
          'Umbral de apagado del grupo. No usa espera por proximidad de temperatura.',
          'Primera alerta: gráfica 12 h (sin tabla de datos). Seguimientos con frases rotativas.',
        ],
      },
      {
        id: 'fuera_linea',
        nombre: 'Cobertura inestable',
        puntos: [
          'WAIT / OFFLINE / sin trama ≥ umbral (mín. 2 h). Ancla desde la última lectura real.',
          'Equipos 4G no usan este tipo: van a apagado.',
          'Aviso interno opcional al teléfono de desarrollo.',
        ],
      },
    ],
    accionesEnHistorial: [
      { id: 'envio', label: 'Envío al grupo', detalle: 'Primera gráfica / alerta automática que sí salió a WhatsApp.' },
      { id: 'prealerta', label: 'Prealerta (no avisado)', detalle: 'Diferido por proximidad al rango; queda en incidente, no en el grupo.' },
      { id: 'espera', label: 'Espera 30 min', detalle: 'Tras el primer aviso, pendiente hacia el rango; no se mandó recordatorio.' },
      { id: 'seguimiento', label: 'Seguimiento', detalle: 'Texto o gráfica de continuación; frases rotativas de estatus.' },
      { id: 'atencion_grupo', label: 'Atención del grupo', detalle: 'Alguien nombró el equipo; silencio de 3 h.' },
      { id: 'grave', label: 'Situación grave', detalle: '≥6 h sin cambio; correo interno + énfasis urgente.' },
      { id: 'cierre', label: 'Cierre', detalle: 'Volvió a rango / encendió / cobertura, o recuperación en prealerta.' },
    ],
    afinado:
      'Use este historial para ver por qué se avisó o se calló. Las notas de sistema guardan retorno, distancia, pendiente y motivo. El objetivo es ir sumando reglas más humanas, no más spam.',
    avisoUrgente:
      'Si el grupo tiene AVISO URGENTE activo: tras el primer aviso y esperas de 30 min, en el próximo seguimiento se evalúa el rango extendido (bordes ± margen). Si sigue fuera, se dispara el webhook de llamada y un DM con gráfica (y datos si es fuera de rango). Queda anotado como aviso_urgente.',
  };
}

export function clasificarDecision(texto) {
  const t = String(texto || '');
  if (/prealerta/i.test(t) || /proximidad al rango/i.test(t)) return 'prealerta';
  if (/\bespera\./i.test(t) || (/espera/i.test(t) && /No se avisó/i.test(t))) return 'espera';
  if (/Alerta automática/i.test(t) || /Envío manual/i.test(t)) return 'envio';
  if (/Situación grave/i.test(t) || /aviso_urgente/i.test(t)) return 'grave';
  if (/sin_aviso_urgente/i.test(t)) return 'espera';
  if (/WhatsApp /i.test(t)) return 'atencion_grupo';
  if (/\bgrafica\./i.test(t)) return 'seguimiento';
  if (/\btexto\./i.test(t)) return 'seguimiento';
  if (/silencio\./i.test(t)) return 'atencion_grupo';
  if (/volvió|Volvió|encendió|comunicar|sin aviso al grupo|desactivada/i.test(t)) return 'cierre';
  if (/sistema/i.test(t) && /cierre|cerrado/i.test(t)) return 'cierre';
  return 'nota';
}

function etiquetaAccion(id) {
  return (
    {
      envio: 'Envío al grupo',
      prealerta: 'Prealerta (no avisado)',
      espera: 'Espera 30 min',
      seguimiento: 'Seguimiento',
      atencion_grupo: 'Atención del grupo',
      grave: 'Situación grave',
      cierre: 'Cierre',
      nota: 'Nota',
    }[id] || id
  );
}

function leerEstadoVivo() {
  const avisos = readJson(AVISOS, {});
  return {
    prealerta: avisos.prealerta || {},
    episodios: avisos.episodios || {},
    abiertos: avisos.abiertos || {},
    graves: avisos.graves || {},
  };
}

/**
 * Lista equipos con incidentes automáticos y su línea de tiempo de decisiones.
 */
export async function listarDecisionesHistorial({
  q = '',
  estado = 'todos',
  limit = 80,
  rowKey = null,
} = {}) {
  const listo = await ensureWaSchema();
  if (!listo) {
    return {
      resumen: resumenLogicaAlertas(),
      equipos: [],
      vivo: leerEstadoVivo(),
      aviso: 'Base de incidentes no disponible.',
    };
  }
  const tope = Math.min(Math.max(Number(limit) || 80, 10), 200);
  const params = [];
  const where = [`(i.origen = 'automatica' OR i.tipo = 'alerta_automatica')`];
  if (estado === 'seguimiento' || estado === 'cerrado') {
    params.push(estado);
    where.push(`i.estado = $${params.length}`);
  }
  if (rowKey) {
    params.push(String(rowKey));
    where.push(`i.row_key = $${params.length}`);
  }
  const texto = String(q || '').trim();
  if (texto) {
    params.push(`%${texto}%`);
    const p = `$${params.length}`;
    where.push(
      `(COALESCE(i.nombre,'') ILIKE ${p} OR COALESCE(i.imei,'') ILIKE ${p} OR COALESCE(i.row_key,'') ILIKE ${p} OR COALESCE(i.codigo,'') ILIKE ${p})`
    );
  }
  params.push(tope);
  const lim = `$${params.length}`;
  const inc = await query(
    `SELECT i.*
     FROM wa_incidente i
     WHERE ${where.join(' AND ')}
     ORDER BY COALESCE(i.cerrado_en, i.creado_en) DESC
     LIMIT ${lim}`,
    params
  );
  const vivo = leerEstadoVivo();
  const equipos = [];
  for (const row of inc.rows) {
    const notas = await query(
      `SELECT id, username, texto, creado_en
       FROM wa_incidente_nota
       WHERE incidente_id = $1
       ORDER BY creado_en ASC`,
      [row.id]
    );
    const decisiones = [];
    const accionApertura = clasificarDecision(row.descripcion);
    decisiones.push({
      id: `desc-${row.id}`,
      at: row.creado_en,
      username: row.username || 'sistema',
      accion: accionApertura,
      accionLabel: etiquetaAccion(accionApertura),
      texto: row.descripcion,
    });
    for (const n of notas.rows) {
      const accion = clasificarDecision(n.texto);
      decisiones.push({
        id: n.id,
        at: n.creado_en,
        username: n.username || 'sistema',
        accion,
        accionLabel: etiquetaAccion(accion),
        texto: n.texto,
      });
    }
    if (row.estado === 'cerrado' && row.solucion) {
      decisiones.push({
        id: `cierre-${row.id}`,
        at: row.cerrado_en || row.creado_en,
        username: 'sistema',
        accion: 'cierre',
        accionLabel: 'Cierre',
        texto: row.solucion,
      });
    }
    const rk = row.row_key;
    equipos.push({
      id: row.id,
      rowKey: rk,
      imei: row.imei || null,
      codigo: row.codigo || null,
      nombre: row.nombre || null,
      estado: row.estado,
      solucion: row.solucion || null,
      creadoEn: row.creado_en,
      cerradoEn: row.cerrado_en || null,
      alertaSuspendida: row.alerta_suspendida === true,
      vivo: {
        prealerta: vivo.prealerta?.[rk] || null,
        episodio: vivo.episodios?.[rk] || null,
        abierto: vivo.abiertos?.[rk] || null,
        grave: Boolean(vivo.graves?.[rk]),
      },
      decisiones,
    });
  }
  return {
    resumen: resumenLogicaAlertas(),
    equipos,
    vivo,
  };
}
