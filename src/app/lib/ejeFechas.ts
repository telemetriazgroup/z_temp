const MESES_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'];
const MESES_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function mesesForLocale(locale?: string): string[] {
  if (locale?.toLowerCase().startsWith('en')) return MESES_EN;
  return MESES_ES;
}

export type MarcaEjeFecha = {
  t: number;
  texto: string;
  fecha: boolean;
};

function partesEnZona(ms: number, timeZone: string) {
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
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
    clave: `${parts.year}-${parts.month}-${parts.day}`,
  };
}

function pasoMinutos(spanMs: number, maxMarcas: number): number {
  const minutos = Math.max(spanMs / 60000, 1);
  const candidatos = [15, 30, 60, 120, 180, 240, 360, 720, 1440];
  for (const paso of candidatos) {
    if (minutos / paso <= maxMarcas) return paso;
  }
  return 1440;
}

function alinear(ms: number, pasoMin: number, timeZone: string): number {
  const p = partesEnZona(ms, timeZone);
  const minutos = p.hour * 60 + p.minute;
  const resto = minutos % pasoMin;
  return ms - resto * 60000 - p.second * 1000;
}

/** Primera marca y cada cambio de día: "21 nov". El resto: "02:00". */
export function marcasEjeFechas(
  minMs: number,
  maxMs: number,
  maxMarcas = 16,
  timeZone = 'America/Lima',
  locale = 'es'
): MarcaEjeFecha[] {
  if (!Number.isFinite(minMs)) return [];
  const meses = mesesForLocale(locale);
  const fin = Number.isFinite(maxMs) && maxMs > minMs ? maxMs : minMs + 60_000;
  const paso = pasoMinutos(fin - minMs, maxMarcas);
  const pasoMs = paso * 60_000;
  const marcas: MarcaEjeFecha[] = [
    {
      t: minMs,
      texto: `${partesEnZona(minMs, timeZone).day} ${meses[partesEnZona(minMs, timeZone).month - 1]}`,
      fecha: true,
    },
  ];
  let dia = partesEnZona(minMs, timeZone).clave;
  let cursor = alinear(minMs, paso, timeZone);
  if (cursor <= minMs) cursor += pasoMs;
  while (cursor <= fin + 1000) {
    const p = partesEnZona(cursor, timeZone);
    const cambia = p.clave !== dia;
    const lejos = cursor - marcas[marcas.length - 1].t >= pasoMs * 0.35;
    if (cambia) {
      const texto = `${p.day} ${meses[p.month - 1]}`;
      if (lejos) marcas.push({ t: cursor, texto, fecha: true });
      else marcas[marcas.length - 1] = { t: cursor, texto, fecha: true };
      dia = p.clave;
    } else if (lejos && cursor <= fin) {
      marcas.push({
        t: cursor,
        texto: `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`,
        fecha: false,
      });
    }
    cursor += pasoMs;
  }
  return marcas;
}

export function etiquetaCepillo(
  ms: number,
  timeZone = 'America/Lima',
  locale = 'es'
): string {
  const p = partesEnZona(ms, timeZone);
  const meses = mesesForLocale(locale);
  return `${p.day} ${meses[p.month - 1]} ${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
}
