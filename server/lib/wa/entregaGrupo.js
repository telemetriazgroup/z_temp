/**
 * Una decisión, un envío. La clave es grupo + equipo + caso + pieza + marca.
 * La marca de un seguimiento es la hora de Lima: un reintento a los pocos
 * minutos cae en la misma clave y no vuelve a salir.
 */

export function claveDe({ jid, rowKey, kind, marca, pieza }) {
  return [jid || '', rowKey || '', kind || 'caso', pieza || 'aviso', marca || ''].join('|');
}

export function marcaHora(horaLima) {
  const s = String(horaLima || '').trim();
  return s.length >= 13 ? s.slice(0, 13) : s;
}

export function enviosDeApertura({ jid, rowKey, kind, since, texto, tablaTexto }) {
  const marca = since || 'apertura';
  const envios = [
    {
      pieza: 'grafica',
      clave: claveDe({ jid, rowKey, kind, marca, pieza: 'grafica' }),
      texto,
      conImagen: true,
      cita: false,
    },
  ];
  if (tablaTexto) {
    envios.push({
      pieza: 'tabla',
      clave: claveDe({ jid, rowKey, kind, marca, pieza: 'tabla' }),
      texto: tablaTexto,
      conImagen: true,
      cita: false,
    });
  }
  return envios;
}

export function enviosDeSeguimiento({ jid, rowKey, kind, marca, modo, texto, tablaTexto }) {
  const slot = marcaHora(marca);
  if (modo === 'texto') {
    return [
      {
        pieza: 'texto',
        clave: claveDe({ jid, rowKey, kind, marca: slot, pieza: 'texto' }),
        texto,
        conImagen: false,
        cita: true,
      },
    ];
  }
  if (modo !== 'grafica') return [];
  const envios = [
    {
      pieza: 'grafica',
      clave: claveDe({ jid, rowKey, kind, marca: slot, pieza: 'grafica' }),
      texto,
      conImagen: true,
      cita: false,
    },
  ];
  if (tablaTexto) {
    envios.push({
      pieza: 'tabla',
      clave: claveDe({ jid, rowKey, kind, marca: slot, pieza: 'tabla' }),
      texto: tablaTexto,
      conImagen: true,
      cita: false,
    });
  }
  return envios;
}

export function envioDeVuelta({ jid, rowKey, since, texto }) {
  return {
    pieza: 'vuelta',
    clave: claveDe({ jid, rowKey, kind: 'vuelta', marca: since || 'vuelta', pieza: 'vuelta' }),
    texto,
    conImagen: true,
    cita: false,
  };
}

/**
 * Si el mensaje ya está en el chat, no se reintenta.
 * Una imagen que no llegó se intenta una vez más, sin etiquetas.
 * Un texto nunca gana una imagen en el reintento. Si la cita falla, sale sin cita.
 */
export function clasificarFallo({ tieneMedia = false, intentos = 0, aparecioEnChat = false, esCita = false } = {}) {
  const n = Number(intentos) || 0;
  if (aparecioEnChat) return { accion: 'entregado', motivo: 'ya estaba en el chat', sinCita: false };
  if (tieneMedia) {
    if (n <= 1) return { accion: 'reintentar', motivo: 'la imagen no llegó', sinCita: true };
    return { accion: 'soltar', motivo: 'la imagen no se reintenta', sinCita: true };
  }
  if (n <= 1) return { accion: 'reintentar', motivo: esCita ? 'la cita falló' : 'el texto no llegó', sinCita: true };
  return { accion: 'soltar', motivo: 'el texto no se convierte en imagen', sinCita: true };
}
