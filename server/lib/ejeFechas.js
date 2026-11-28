const ZONA = 'America/Lima';
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'];

function partesEnZona(ms, timeZone = ZONA) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = Object.fromEntries(
    fmt.formatToParts(new Date(ms)).map((p) => [p.type, p.value])
  );
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
    clave: `${parts.year}-${parts.month}-${parts.day}`,
  };
}

function etiquetaFecha(ms, timeZone) {
  const p = partesEnZona(ms, timeZone);
  return `${p.day} ${MESES[p.month - 1]}`;
}

function etiquetaHora(ms, timeZone) {
  const p = partesEnZona(ms, timeZone);
  return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
}

function pasoMinutos(spanMs, maxMarcas) {
  const minutos = Math.max(spanMs / 60000, 1);
  const candidatos = [15, 30, 60, 120, 180, 240, 360, 720, 1440];
  for (const paso of candidatos) {
    if (minutos / paso <= maxMarcas) return paso;
  }
  return 1440;
}

function alinear(ms, pasoMin, timeZone) {
  const p = partesEnZona(ms, timeZone);
  const minutos = p.hour * 60 + p.minute;
  const resto = minutos % pasoMin;
  return ms - resto * 60000 - p.second * 1000;
}

/**
 * Marcas del eje: la primera y cada cambio de día van como "21 nov".
 * El resto va como "02:00". El paso depende de cuánto dura la serie.
 */
export function marcasEjeFechas(minMs, maxMs, maxMarcas = 16, timeZone = ZONA) {
  if (!Number.isFinite(minMs)) return [];
  const fin = Number.isFinite(maxMs) && maxMs > minMs ? maxMs : minMs + 60_000;
  const paso = pasoMinutos(fin - minMs, maxMarcas);
  const pasoMs = paso * 60_000;
  const marcas = [{ t: minMs, texto: etiquetaFecha(minMs, timeZone), fecha: true }];
  let dia = partesEnZona(minMs, timeZone).clave;
  let cursor = alinear(minMs, paso, timeZone);
  if (cursor <= minMs) cursor += pasoMs;
  while (cursor <= fin + 1000) {
    const p = partesEnZona(cursor, timeZone);
    const cambia = p.clave !== dia;
    const lejos = cursor - marcas[marcas.length - 1].t >= pasoMs * 0.35;
    if (cambia) {
      if (lejos) {
        marcas.push({ t: cursor, texto: etiquetaFecha(cursor, timeZone), fecha: true });
      } else {
        marcas[marcas.length - 1] = {
          t: cursor,
          texto: etiquetaFecha(cursor, timeZone),
          fecha: true,
        };
      }
      dia = p.clave;
    } else if (lejos && cursor <= fin) {
      marcas.push({ t: cursor, texto: etiquetaHora(cursor, timeZone), fecha: false });
    }
    cursor += pasoMs;
  }
  return marcas;
}

/** Línea vertical en cada hora o cambio de día del eje. */
export function svgLineasHoras(marcas, xDe, yArriba, yAbajo) {
  return marcas
    .map((m) => {
      const x = xDe(m.t).toFixed(1);
      const color = m.fecha ? '#cbd5e1' : '#e5e7eb';
      return `<line x1="${x}" y1="${yArriba.toFixed(1)}" x2="${x}" y2="${yAbajo.toFixed(1)}" stroke="${color}" stroke-width="1"/>`;
    })
    .join('');
}

/**
 * Tramos en los que el punto está apagado o fuera de rango.
 * El sombreado termina en la muestra en que dejó de estarlo.
 * `minMs` deja fuera los episodios que no superan esa duración.
 */
export function tramosCondicion(puntos, finMs, minMs = 0) {
  const orden = puntos
    .filter((p) => Number.isFinite(p.t))
    .sort((a, b) => a.t - b.t);
  const tipoDe = (p) => (p.apagado ? 'apagado' : p.fuera ? 'fuera' : null);
  const tramos = [];
  let abierto = null;
  for (const p of orden) {
    const tipo = tipoDe(p);
    if (abierto && abierto.tipo !== tipo) {
      tramos.push({ ...abierto, hasta: p.t });
      abierto = null;
    }
    if (tipo && !abierto) abierto = { tipo, desde: p.t };
  }
  if (abierto && Number.isFinite(finMs) && finMs > abierto.desde) {
    tramos.push({ ...abierto, hasta: finMs });
  }
  const minimo = Number(minMs) || 0;
  return tramos.filter((t) => t.hasta - t.desde > minimo);
}

export function svgSombra(tramos, xDe, yArriba, alto, opts) {
  const suave = Boolean(opts && typeof opts === 'object' && opts.suave);
  const pedida = typeof opts === 'number' ? opts : Number(opts?.opacidad);
  const alpha = Number.isFinite(pedida) ? pedida : suave ? 0.42 : 0.28;
  const fillOff = suave ? '#e2e8f0' : '#94a3b8';
  const fillFuera = suave ? '#fecaca' : '#f87171';
  return tramos
    .map((t) => {
      const x1 = xDe(t.desde);
      const x2 = xDe(t.hasta);
      const x = Math.min(x1, x2);
      const ancho = Math.max(Math.abs(x2 - x1), 1);
      const fill = t.tipo === 'apagado' ? fillOff : fillFuera;
      return `<rect x="${x.toFixed(1)}" y="${yArriba.toFixed(1)}" width="${ancho.toFixed(1)}" height="${alto.toFixed(1)}" fill="${fill}" fill-opacity="${alpha}"/>`;
    })
    .join('');
}

export function svgEtiquetasEje(marcas, xDe, yEje, escapeXml) {
  return marcas
    .map((m) => {
      const x = xDe(m.t).toFixed(1);
      const y = (yEje + 3).toFixed(1);
      const peso = m.fecha ? 700 : 400;
      const color = m.fecha ? '#111111' : '#555555';
      return (
        `<line x1="${x}" y1="${yEje.toFixed(1)}" x2="${x}" y2="${(yEje + 4).toFixed(1)}" stroke="#999"/>` +
        `<text x="${x}" y="${y}" font-size="11" font-weight="${peso}" fill="${color}" text-anchor="end" transform="rotate(-90 ${x} ${y})">${escapeXml(m.texto)}</text>`
      );
    })
    .join('');
}
