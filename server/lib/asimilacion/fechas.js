/**
 * Parseo de fechas de datalogger → Date UTC.
 * Zona por defecto: America/Lima (GMT-5 sin DST en la práctica operativa ZTRACK).
 */

export const FORMATOS_FECHA = [
  {
    id: 'YYYY-MM-DD HH:mm:ss',
    label: 'YYYY-MM-DD HH:mm:ss',
    example: '2026-12-02 16:49:00',
  },
  {
    id: 'DD/MM/YYYY HH:mm:ss',
    label: 'DD/MM/YYYY HH:mm:ss',
    example: '02/12/2026 16:49:00',
  },
  {
    id: 'DD/MM/YYYY HH:mm',
    label: 'DD/MM/YYYY HH:mm',
    example: '02/12/2026 16:49',
  },
  {
    id: 'MM/DD/YYYY HH:mm:ss',
    label: 'MM/DD/YYYY HH:mm:ss',
    example: '12/02/2026 16:49:00',
  },
  {
    id: 'epoch_s',
    label: 'Epoch (segundos)',
    example: '1764706140',
  },
  {
    id: 'epoch_ms',
    label: 'Epoch (milisegundos)',
    example: '1764706140000',
  },
  {
    id: 'excel_serial',
    label: 'Serial Excel (días)',
    example: '46000.701388',
  },
];

const OFFSET_LIMA_MS = -5 * 60 * 60 * 1000;

function pad(n) {
  return String(n).padStart(2, '0');
}

/** Interpreta componentes de pared en GMT-5 como instante UTC. */
export function wallGmt5ToDate(y, mo, d, h = 0, mi = 0, s = 0) {
  if (
    ![y, mo, d, h, mi, s].every((n) => Number.isFinite(n)) ||
    mo < 1 ||
    mo > 12 ||
    d < 1 ||
    d > 31
  ) {
    return null;
  }
  const utcMs = Date.UTC(y, mo - 1, d, h, mi, s) - OFFSET_LIMA_MS;
  const dt = new Date(utcMs);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function parsePartsYmdHms(str) {
  const m = String(str)
    .trim()
    .match(
      /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?$/
    );
  if (!m) return null;
  return {
    y: Number(m[1]),
    mo: Number(m[2]),
    d: Number(m[3]),
    h: Number(m[4]),
    mi: Number(m[5]),
    s: Number(m[6] ?? 0),
  };
}

function parsePartsDmy(str, withSeconds) {
  const re = withSeconds
    ? /^(\d{1,2})\/(\d{1,2})\/(\d{4})[ T](\d{1,2}):(\d{2}):(\d{2})/
    : /^(\d{1,2})\/(\d{1,2})\/(\d{4})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/;
  const m = String(str).trim().match(re);
  if (!m) return null;
  return {
    d: Number(m[1]),
    mo: Number(m[2]),
    y: Number(m[3]),
    h: Number(m[4]),
    mi: Number(m[5]),
    s: Number(m[6] ?? 0),
  };
}

function parsePartsMdy(str) {
  const m = String(str)
    .trim()
    .match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  return {
    mo: Number(m[1]),
    d: Number(m[2]),
    y: Number(m[3]),
    h: Number(m[4]),
    mi: Number(m[5]),
    s: Number(m[6] ?? 0),
  };
}

/** Excel serial → Date (UTC epoch from Excel's 1899-12-30 system). */
export function excelSerialToDate(serial) {
  const n = Number(serial);
  if (!Number.isFinite(n) || n < 20000 || n > 80000) return null;
  const ms = Math.round((n - 25569) * 86400 * 1000);
  const dt = new Date(ms);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

/**
 * @param {unknown} raw
 * @param {string} formatoId
 * @returns {Date | null}
 */
export function parseFechaAsimilacion(raw, formatoId) {
  if (raw == null || raw === '') return null;

  if (formatoId === 'excel_serial' || typeof raw === 'number') {
    if (formatoId === 'excel_serial' || (typeof raw === 'number' && raw > 20000 && raw < 80000)) {
      const fromSerial = excelSerialToDate(raw);
      if (fromSerial) return fromSerial;
    }
  }

  if (formatoId === 'epoch_s') {
    const n = Number(raw);
    if (!Number.isFinite(n)) return null;
    const dt = new Date(n * 1000);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  if (formatoId === 'epoch_ms') {
    const n = Number(raw);
    if (!Number.isFinite(n)) return null;
    const dt = new Date(n);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }

  // Número Excel aunque el usuario eligió otro formato
  if (typeof raw === 'number' && raw > 20000 && raw < 80000) {
    const fromSerial = excelSerialToDate(raw);
    if (fromSerial) return fromSerial;
  }

  const str = String(raw).trim();
  if (!str) return null;

  let parts = null;
  if (formatoId === 'YYYY-MM-DD HH:mm:ss') {
    parts = parsePartsYmdHms(str);
  } else if (formatoId === 'DD/MM/YYYY HH:mm:ss') {
    parts = parsePartsDmy(str, true);
  } else if (formatoId === 'DD/MM/YYYY HH:mm') {
    parts = parsePartsDmy(str, false);
  } else if (formatoId === 'MM/DD/YYYY HH:mm:ss') {
    parts = parsePartsMdy(str);
  } else {
    parts =
      parsePartsYmdHms(str) ||
      parsePartsDmy(str, true) ||
      parsePartsDmy(str, false) ||
      parsePartsMdy(str);
  }

  if (!parts) {
    const native = new Date(str);
    return Number.isNaN(native.getTime()) ? null : native;
  }

  return wallGmt5ToDate(parts.y, parts.mo, parts.d, parts.h, parts.mi, parts.s);
}

export function formatoFechaValido(id) {
  return FORMATOS_FECHA.some((f) => f.id === id);
}

export function ejemploFecha(formatoId) {
  return FORMATOS_FECHA.find((f) => f.id === formatoId)?.example ?? '';
}

export function isoCortaGmt5(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  const t = new Date(date.getTime() + OFFSET_LIMA_MS);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())} ${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}:${pad(t.getUTCSeconds())}`;
}
