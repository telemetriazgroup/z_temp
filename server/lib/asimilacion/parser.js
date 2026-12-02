import * as XLSX from 'xlsx';
import {
  CAMPOS_OBLIGATORIOS_MIN,
  campoAsimilacion,
  normalizarCamposSeleccion,
} from './catalog.js';
import {
  ejemploFecha,
  formatoFechaValido,
  parseFechaAsimilacion,
} from './fechas.js';

export const MAX_FILAS_LOTE = 100_000;
const MAX_ERRORES_MUESTRA = 40;

function toNum(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const s = String(v).trim().replace(',', '.');
  if (!s || s.toUpperCase() === 'NA' || s === '—') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function decodeBase64File(fileBase64) {
  const raw = String(fileBase64 ?? '').trim();
  if (!raw) throw new Error('Falta el archivo');
  const b64 = raw.includes(',') ? raw.split(',').pop() : raw;
  return Buffer.from(b64, 'base64');
}

/**
 * Genera plantilla XLSX (buffer).
 * @param {string[]} campos
 * @param {string} formatoFecha
 */
export function construirPlantillaBuffer(campos, formatoFecha) {
  const keys = normalizarCamposSeleccion(campos);
  if (!keys.length) throw new Error('Seleccione al menos un campo');
  if (!formatoFechaValido(formatoFecha)) throw new Error('Formato de fecha no válido');

  for (const req of CAMPOS_OBLIGATORIOS_MIN) {
    if (!keys.includes(req)) {
      throw new Error(`La plantilla debe incluir ${req}`);
    }
  }

  const headers = ['fecha', ...keys];
  const labels = [
    'Fecha',
    ...keys.map((k) => campoAsimilacion(k)?.label ?? k),
  ];
  const ejemplo = [
    ejemploFecha(formatoFecha),
    ...keys.map((k) => {
      if (k === 'set_point') return -20;
      if (k === 'return_air') return -18.5;
      if (k === 'temp_supply_1') return -19.2;
      if (k.includes('humidity') || k === 'relative_humidity') return 65;
      return '';
    }),
  ];

  const wb = XLSX.utils.book_new();
  const datos = XLSX.utils.aoa_to_sheet([labels, headers, ejemplo]);
  XLSX.utils.book_append_sheet(wb, datos, 'Datos');

  const instrucciones = XLSX.utils.aoa_to_sheet([
    ['Asimilación datalogger ZTRACK'],
    [''],
    ['1. Fila 1: etiquetas (informativo).'],
    ['2. Fila 2: claves API (no renombrar).'],
    ['3. Desde fila 3: datos.'],
    [`4. Formato de fecha elegido: ${formatoFecha}`],
    ['5. Zona horaria de las fechas: GMT-5 (America/Lima).'],
    ['6. Campos vacíos o NA se omiten en esa celda.'],
    ['7. No generar alertas: solo historial gráfica/tabla.'],
    [''],
    ['Campos en esta plantilla:', keys.join(', ')],
  ]);
  XLSX.utils.book_append_sheet(wb, instrucciones, 'Instrucciones');

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

/**
 * Lee filas del Excel (usa fila de keys).
 */
function sheetToRows(buffer) {
  const wb = XLSX.read(buffer, { type: 'buffer', cellDates: false });
  const name = wb.SheetNames.find((n) => /dato/i.test(n)) || wb.SheetNames[0];
  if (!name) throw new Error('El Excel no tiene hojas');
  const sheet = wb.Sheets[name];
  const aoa = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    defval: '',
    raw: true,
  });
  if (!Array.isArray(aoa) || aoa.length < 2) {
    throw new Error('El Excel está vacío o sin cabeceras');
  }

  // Detectar fila de keys: la que contiene "fecha" y alguna key conocida
  let headerIdx = -1;
  for (let i = 0; i < Math.min(5, aoa.length); i++) {
    const row = (aoa[i] || []).map((c) => String(c).trim());
    if (row.some((c) => c === 'fecha' || c === 'created_at')) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx < 0) {
    throw new Error('No se encontró la fila de claves (debe incluir "fecha")');
  }

  const headers = (aoa[headerIdx] || []).map((c) => String(c).trim());
  const fechaCol = headers.findIndex((h) => h === 'fecha' || h === 'created_at');
  if (fechaCol < 0) throw new Error('Falta la columna fecha');

  const rows = [];
  for (let r = headerIdx + 1; r < aoa.length; r++) {
    const line = aoa[r] || [];
    const empty = line.every((c) => c == null || String(c).trim() === '');
    if (empty) continue;
    const obj = { __row: r + 1 };
    headers.forEach((h, i) => {
      if (!h) return;
      obj[h] = line[i];
    });
    rows.push(obj);
  }
  return { headers, rows };
}

/**
 * @param {object} opts
 * @param {Buffer} opts.buffer
 * @param {string[]} opts.campos
 * @param {string} opts.formatoFecha
 * @param {Set<number>} [opts.ocupadosMs] timestamps ya ocupados (API/local/asimilado)
 */
export function parsearYValidarAsimilacion({
  buffer,
  campos,
  formatoFecha,
  ocupadosMs = new Set(),
}) {
  const keys = normalizarCamposSeleccion(campos);
  if (!keys.length) throw new Error('Seleccione al menos un campo');
  if (!formatoFechaValido(formatoFecha)) throw new Error('Formato de fecha no válido');
  for (const req of CAMPOS_OBLIGATORIOS_MIN) {
    if (!keys.includes(req)) {
      throw new Error(`Debe incluir el campo ${req}`);
    }
  }

  const { headers, rows } = sheetToRows(buffer);
  if (rows.length > MAX_FILAS_LOTE) {
    throw new Error(`Máximo ${MAX_FILAS_LOTE} filas por lote (hay ${rows.length})`);
  }

  const missing = keys.filter((k) => !headers.includes(k));
  if (missing.length) {
    throw new Error(`Faltan columnas en el Excel: ${missing.join(', ')}`);
  }

  const aceptadas = [];
  const errores = [];
  let omitidas = 0;
  let erroresCount = 0;
  const seenFile = new Set();

  for (const row of rows) {
    const fechaRaw = row.fecha ?? row.created_at;
    const dt = parseFechaAsimilacion(fechaRaw, formatoFecha);
    if (!dt) {
      erroresCount++;
      if (errores.length < MAX_ERRORES_MUESTRA) {
        errores.push({ fila: row.__row, error: 'Fecha inválida', valor: String(fechaRaw ?? '') });
      }
      continue;
    }
    const ts = dt.getTime();
    const tsKey = Math.floor(ts / 1000) * 1000; // segundo

    if (seenFile.has(tsKey)) {
      omitidas++;
      continue;
    }
    if (ocupadosMs.has(tsKey) || ocupadosMs.has(ts)) {
      omitidas++;
      continue;
    }

    const payload = {};
    let hayDato = false;
    for (const key of keys) {
      const n = toNum(row[key]);
      if (n == null) continue;
      payload[key] = n;
      hayDato = true;
    }
    if (!hayDato) {
      erroresCount++;
      if (errores.length < MAX_ERRORES_MUESTRA) {
        errores.push({ fila: row.__row, error: 'Sin valores numéricos', valor: '' });
      }
      continue;
    }

    seenFile.add(tsKey);
    aceptadas.push({
      lectura_at: new Date(tsKey).toISOString(),
      payload,
    });
  }

  const times = aceptadas.map((a) => new Date(a.lectura_at).getTime());
  const rango_desde = times.length
    ? new Date(Math.min(...times)).toISOString()
    : null;
  const rango_hasta = times.length
    ? new Date(Math.max(...times)).toISOString()
    : null;

  return {
    campos: keys,
    formatoFecha,
    filasLeidas: rows.length,
    filasOk: aceptadas.length,
    filasError: erroresCount,
    filasOmitidas: omitidas,
    erroresMuestra: errores,
    rango_desde,
    rango_hasta,
    puntos: aceptadas,
  };
}

export function decodeUploadBase64(fileBase64) {
  return decodeBase64File(fileBase64);
}
