/**
 * Zona horaria de telemetría.
 * - Fuente API: marcas de tiempo sin offset = hora de pared GMT-5 (America/Lima).
 * - Visualización / inputs: `zona_horaria` del listado (GMT-4, GMT-5, …).
 */

export type TelemetryTzInfo = {
  /** IANA para Intl / toLocaleString */
  iana: string;
  /** Offset fijo para anexar a strings naive de la API (fuente). */
  sourceOffset: string;
  /** Etiqueta corta (GMT-4 / GMT-5). */
  label: string;
};

/** Fuente de telemetría / query API (siempre Lima / GMT-5). */
export const TELEMETRY_SOURCE_TZ: TelemetryTzInfo = {
  iana: 'America/Lima',
  sourceOffset: '-05:00',
  label: 'GMT-5',
};

function hasExplicitTimeZone(value: string): boolean {
  return /(?:Z|[+-]\d{2}:\d{2})$/i.test(value.trim());
}

function gmtOffsetToEtcIana(hours: number): string {
  // Etc/GMT usa signo invertido respecto al offset civil.
  if (hours === 0) return 'UTC';
  return hours > 0 ? `Etc/GMT-${hours}` : `Etc/GMT+${Math.abs(hours)}`;
}

function parseGmtHours(raw: string): number | null {
  const m = raw.match(/^(?:GMT|UTC)([+-])(\d{1,2})(?::?(\d{2}))?$/i);
  if (!m) return null;
  const hours = Number(m[2]);
  if (!Number.isFinite(hours) || hours > 14) return null;
  return m[1] === '-' ? -hours : hours;
}

function offsetStringFromHours(hours: number): string {
  const sign = hours >= 0 ? '+' : '-';
  const abs = Math.abs(hours);
  return `${sign}${String(abs).padStart(2, '0')}:00`;
}

/** Resuelve zona de visualización a partir de `zona_horaria` del API o perfil. */
export function resolveDisplayTimeZone(
  zonaHoraria?: string | null
): TelemetryTzInfo {
  const raw = (zonaHoraria ?? 'GMT-5').trim();
  const z = raw.toUpperCase().replace(/\s+/g, '');

  // IANA directo (America/Lima, Europe/Madrid, …)
  if (raw.includes('/')) {
    return {
      iana: raw,
      sourceOffset: TELEMETRY_SOURCE_TZ.sourceOffset,
      label: raw,
    };
  }

  const gmtHours = parseGmtHours(z);
  if (gmtHours != null) {
    const label =
      gmtHours === 0
        ? 'GMT+0'
        : `GMT${gmtHours > 0 ? '+' : '-'}${Math.abs(gmtHours)}`;
    return {
      iana: gmtOffsetToEtcIana(gmtHours),
      sourceOffset: offsetStringFromHours(gmtHours),
      label,
    };
  }

  if (
    z === '-04:00' ||
    z.includes('CARACAS') ||
    z.includes('LA_PAZ') ||
    z.includes('SANTIAGO')
  ) {
    return {
      iana: 'America/Caracas',
      sourceOffset: '-04:00',
      label: 'GMT-4',
    };
  }
  if (z === '-05:00' || z.includes('LIMA') || z.includes('BOGOTA')) {
    return TELEMETRY_SOURCE_TZ;
  }
  return TELEMETRY_SOURCE_TZ;
}

/** Parsea fecha de telemetría: naive → GMT-5 (fuente). */
export function parseTelemetryDateClient(value: string | Date | null | undefined): Date {
  if (value == null || value === '') return new Date(NaN);
  if (value instanceof Date) return value;
  const s = String(value).trim();
  if (!s) return new Date(NaN);
  if (hasExplicitTimeZone(s)) return new Date(s);
  return new Date(`${s}${TELEMETRY_SOURCE_TZ.sourceOffset}`);
}

export function parseTelemetryTimestampClient(
  value: string | Date | null | undefined
): number {
  const t = parseTelemetryDateClient(value).getTime();
  return Number.isNaN(t) ? NaN : t;
}

function partsInTz(d: Date, iana: string): Record<string, string> {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: iana,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const out: Record<string, string> = {};
  for (const p of formatter.formatToParts(d)) {
    if (p.type !== 'literal') out[p.type] = p.value;
  }
  // hour12:false a veces da "24"
  if (out.hour === '24') out.hour = '00';
  return out;
}

/** Formato API telemetría `YYYY-MM-DD_HH-MM-SS` en zona fuente (GMT-5). */
export function formatoFechaQueryApiTz(d: Date = new Date()): string {
  const p = partsInTz(d, TELEMETRY_SOURCE_TZ.iana);
  return `${p.year}-${p.month}-${p.day}_${p.hour}-${p.minute}-${p.second}`;
}

/** Valor para `<input type="datetime-local">` en zona de visualización. */
export function dateToDatetimeLocalInTz(d: Date, displayIana: string): string {
  const p = partsInTz(d, displayIana);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`;
}

/**
 * Interpreta un valor datetime-local como hora de pared en `displayIana`
 * y devuelve el Instant correspondiente.
 */
export function parseDatetimeLocalInTz(
  value: string,
  display: TelemetryTzInfo
): Date | null {
  if (!value) return null;
  const m = value
    .trim()
    .match(
      /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/
    );
  if (!m) return null;
  const [, y, mo, d, h, mi, s = '00'] = m;
  // Construye ISO con offset de visualización (fijo GMT-4/GMT-5).
  const iso = `${y}-${mo}-${d}T${h}:${mi}:${s}${display.sourceOffset}`;
  const dt = new Date(iso);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

/** Últimas `horas` como strings datetime-local en zona de visualización. */
export function rangoUltimasHorasInTz(
  horas: number,
  display: TelemetryTzInfo,
  ahora: Date = new Date()
): { desde: string; hasta: string } {
  const fin = ahora;
  const ini = new Date(fin.getTime() - horas * 60 * 60 * 1000);
  return {
    desde: dateToDatetimeLocalInTz(ini, display.iana),
    hasta: dateToDatetimeLocalInTz(fin, display.iana),
  };
}

export function formatDateTimeInTz(
  value: string | Date | null | undefined,
  displayIana: string,
  options?: Intl.DateTimeFormatOptions,
  intlLocale = 'es-PE'
): string {
  const d = parseTelemetryDateClient(value);
  if (Number.isNaN(d.getTime())) {
    return value == null ? '—' : String(value);
  }
  return d.toLocaleString(intlLocale, {
    timeZone: displayIana,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    ...options,
  });
}

export function formatDateInTz(
  value: string | Date | null | undefined,
  displayIana: string,
  intlLocale = 'es-PE'
): string {
  const d =
    value instanceof Date ? value : parseTelemetryDateClient(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(intlLocale, {
    timeZone: displayIana,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}
