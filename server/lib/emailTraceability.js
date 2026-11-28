import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { formatDateTimeTz } from './timezone.js';
import { rowEnRangoEffective } from './historicalTelemetry.js';
import { marcasEjeFechas, svgEtiquetasEje, svgLineasHoras, svgSombra, tramosCondicion } from './ejeFechas.js';
import * as XLSX from 'xlsx';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CHART_CID = 'reefer-monitoring-chart';
const CHART_FONT_FAMILY = 'DejaVu Sans';

/** Rutas posibles de fuentes (repo local + Alpine Docker). */
function resolveChartFontFiles() {
  const regularCandidates = [
    path.join(__dirname, '../assets/fonts/DejaVuSans.ttf'),
    '/usr/share/fonts/dejavu/DejaVuSans.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
  ];
  const boldCandidates = [
    path.join(__dirname, '../assets/fonts/DejaVuSans-Bold.ttf'),
    '/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  ];
  const fontFiles = [];
  for (const p of regularCandidates) {
    if (fs.existsSync(p)) {
      fontFiles.push(p);
      break;
    }
  }
  for (const p of boldCandidates) {
    if (fs.existsSync(p)) {
      fontFiles.push(p);
      break;
    }
  }
  return fontFiles;
}

function fmtNum(v) {
  if (v == null || Number.isNaN(v)) return '—';
  return String(v);
}

function fmtTemp(v) {
  if (v == null || Number.isNaN(v)) return '—';
  return `${v}°C`;
}

/** power_state: 1 → ON, 0 → OFF, otro → — */
export function fmtPowerState(v) {
  if (v === 1 || v === '1') return 'ON';
  if (v === 0 || v === '0') return 'OFF';
  return '—';
}

function tablaPuntos(trazabilidad) {
  return trazabilidad?.puntosTabla?.length
    ? trazabilidad.puntosTabla
    : trazabilidad?.puntos ?? [];
}

function graficoPuntos(trazabilidad) {
  return trazabilidad?.puntosGrafico?.length
    ? trazabilidad.puntosGrafico
    : [...tablaPuntos(trazabilidad)].reverse();
}

function escapeXml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function collectTempValues(puntos) {
  const values = [];
  for (const p of puntos) {
    for (const key of ['returnAir', 'tempSupply', 'setPoint']) {
      const v = p[key];
      if (v != null && !Number.isNaN(v)) values.push(v);
    }
  }
  return values;
}

function localMaximaIndices(puntos, key, maxLabels = 10) {
  const indices = [];
  for (let i = 1; i < puntos.length - 1; i += 1) {
    const v = puntos[i][key];
    const prev = puntos[i - 1][key];
    const next = puntos[i + 1][key];
    if (v == null || Number.isNaN(v)) continue;
    if (prev != null && next != null && v >= prev && v >= next && v > (prev + next) / 2 + 0.3) {
      indices.push(i);
    }
  }
  if (indices.length <= maxLabels) return indices;
  const step = Math.ceil(indices.length / maxLabels);
  return indices.filter((_, i) => i % step === 0);
}

/** Gráfico estilo monitoreo reefer (Return, Supply, SetPoint). */
export function buildMonitoringChartSvg(puntos, chartTitle = 'Reefer Monitoring Data') {
  if (!puntos?.length) return '';

  const w = 820;
  const h = 460;
  const pad = { t: 52, r: 24, b: 58, l: 56 };
  const innerW = w - pad.l - pad.r;
  const innerH = h - pad.t - pad.b;

  const values = collectTempValues(puntos);
  if (values.length === 0) return '';

  let yMin = Math.min(...values);
  let yMax = Math.max(...values);
  if (yMin === yMax) {
    yMin -= 2;
    yMax += 2;
  }
  const yPad = Math.max((yMax - yMin) * 0.12, 1);
  yMin = Math.floor((yMin - yPad) * 2) / 2;
  yMax = Math.ceil((yMax + yPad) * 2) / 2;

  const tiempos = puntos.map((p) => Number(p.ts)).filter((t) => Number.isFinite(t));
  const minT = tiempos.length ? Math.min(...tiempos) : 0;
  const maxT = tiempos.length ? Math.max(...tiempos) : 1;
  const xAt = (t) =>
    pad.l + ((t - minT) / (maxT - minT || 1)) * innerW;
  const yAt = (v) => pad.t + innerH - ((v - yMin) / (yMax - yMin)) * innerH;

  const linePath = (key) => {
    const pts = [];
    puntos.forEach((p, i) => {
      const v = p[key];
      const t = Number(p.ts);
      if (v == null || Number.isNaN(v) || !Number.isFinite(t)) return;
      pts.push(`${pts.length === 0 ? 'M' : 'L'}${xAt(t).toFixed(1)},${yAt(v).toFixed(1)}`);
    });
    if (!pts.length) {
      puntos.forEach((p, i) => {
        const v = p[key];
        if (v == null || Number.isNaN(v)) return;
        const x = pad.l + (puntos.length <= 1 ? innerW / 2 : (i / (puntos.length - 1)) * innerW);
        pts.push(`${pts.length === 0 ? 'M' : 'L'}${x.toFixed(1)},${yAt(v).toFixed(1)}`);
      });
    }
    return pts.join(' ');
  };

  const gridLines = [];
  const ySteps = 6;
  for (let i = 0; i <= ySteps; i += 1) {
    const v = yMin + ((yMax - yMin) * i) / ySteps;
    const y = yAt(v);
    gridLines.push(
      `<line x1="${pad.l}" y1="${y.toFixed(1)}" x2="${w - pad.r}" y2="${y.toFixed(1)}" stroke="#e5e7eb" stroke-width="1"/>`
    );
    gridLines.push(
      `<text class="chart-axis" x="${pad.l - 6}" y="${(y + 4).toFixed(1)}" font-size="10" text-anchor="end">${v.toFixed(1)}</text>`
    );
  }

  const ejeY = pad.t + innerH;
  const marcas = marcasEjeFechas(minT, maxT, 16);
  const lineasHora = svgLineasHoras(marcas, xAt, pad.t, ejeY);
  const xLabels = svgEtiquetasEje(marcas, xAt, ejeY, escapeXml);
  const sombras = svgSombra(
    tramosCondicion(
      puntos.map((p) => {
        const apagado = p.powerState === 0 || p.powerState === '0';
        const enRango = rowEnRangoEffective({
          en_rango: p.enRango,
          set_point: p.setPoint,
          temp_supply_1: p.tempSupply,
          return_air: p.returnAir,
        });
        return { t: Number(p.ts), apagado, fuera: !apagado && enRango === false };
      }),
      maxT
    ),
    xAt,
    pad.t,
    innerH
  );

  const returnLabels = localMaximaIndices(puntos, 'returnAir').map((i) => {
    const p = puntos[i];
    const v = p.returnAir;
    const t = Number(p.ts);
    if (v == null || !Number.isFinite(t)) return '';
    return `<text class="chart-return-val" x="${xAt(t).toFixed(1)}" y="${(yAt(v) - 6).toFixed(1)}" text-anchor="middle">${v}</text>`;
  });

  const returnPath = linePath('returnAir');
  const supplyPath = linePath('tempSupply');
  const setPath = linePath('setPoint');
  const ff = CHART_FONT_FAMILY;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <style><![CDATA[
      .chart-text { font-family: '${ff}', sans-serif; fill: #333; }
      .chart-title { font-family: '${ff}', sans-serif; font-weight: 700; fill: #111; }
      .chart-axis { font-family: '${ff}', sans-serif; fill: #666; }
      .chart-xlabel { font-family: '${ff}', sans-serif; fill: #444; font-size: 9px; }
      .chart-legend { font-family: '${ff}', sans-serif; fill: #333; font-size: 10px; }
      .chart-return-val { font-family: '${ff}', sans-serif; fill: #dc2626; font-size: 9px; }
    ]]></style>
  </defs>
  <rect width="${w}" height="${h}" fill="#ffffff"/>
  <text class="chart-title" x="${w / 2}" y="24" font-size="14" text-anchor="middle">${escapeXml(chartTitle)}</text>
  <text class="chart-axis" x="${pad.l - 40}" y="${pad.t + innerH / 2}" font-size="11" transform="rotate(-90 ${pad.l - 40} ${pad.t + innerH / 2})">Temperature (C)</text>
  ${gridLines.join('\n')}
  ${lineasHora}
  ${sombras}
  <line x1="${pad.l}" y1="${pad.t + innerH}" x2="${w - pad.r}" y2="${pad.t + innerH}" stroke="#999"/>
  <line x1="${pad.l}" y1="${pad.t}" x2="${pad.l}" y2="${pad.t + innerH}" stroke="#999"/>
  ${setPath ? `<path d="${setPath}" fill="none" stroke="#eab308" stroke-width="2"/>` : ''}
  ${supplyPath ? `<path d="${supplyPath}" fill="none" stroke="#16a34a" stroke-width="1.8"/>` : ''}
  ${returnPath ? `<path d="${returnPath}" fill="none" stroke="#dc2626" stroke-width="2"/>` : ''}
  ${returnLabels.join('\n')}
  ${xLabels}
  <rect x="${w - 200}" y="36" width="188" height="58" fill="#fff" stroke="#ccc" rx="2"/>
  <line x1="${w - 190}" y1="52" x2="${w - 172}" y2="52" stroke="#dc2626" stroke-width="2"/><text class="chart-legend" x="${w - 168}" y="56">Return</text>
  <line x1="${w - 190}" y1="68" x2="${w - 172}" y2="68" stroke="#16a34a" stroke-width="2"/><text class="chart-legend" x="${w - 168}" y="72">Supply</text>
  <line x1="${w - 190}" y1="84" x2="${w - 172}" y2="84" stroke="#eab308" stroke-width="2"/><text class="chart-legend" x="${w - 168}" y="88">SetPoint</text>
</svg>`;
}

async function svgToPngBuffer(svg) {
  if (!svg) return null;
  try {
    const { Resvg } = await import('@resvg/resvg-js');
    const fontFiles = resolveChartFontFiles();
    const resvg = new Resvg(svg, {
      fitTo: { mode: 'width', value: 820 },
      background: 'white',
      font: {
        loadSystemFonts: fontFiles.length === 0,
        fontFiles,
        defaultFontFamily: CHART_FONT_FAMILY,
        sansSerifFamily: CHART_FONT_FAMILY,
        serifFamily: CHART_FONT_FAMILY,
        monospaceFamily: CHART_FONT_FAMILY,
      },
    });
    return Buffer.from(resvg.render().asPng());
  } catch (err) {
    console.error('[emailTraceability] svgToPng:', err?.message ?? err);
    return null;
  }
}

function buildExcelBuffer(puntosTabla, meta = {}) {
  const header = ['Hora (GMT-5)', 'Set Point (°C)', 'Return Air (°C)', 'Supply (°C)', 'Power'];
  const rows = puntosTabla.map((p) => [
    p.horaCompleta ?? p.hora,
    p.setPoint ?? '',
    p.returnAir ?? '',
    p.tempSupply ?? '',
    fmtPowerState(p.powerState),
  ]);

  const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
  ws['!cols'] = [{ wch: 22 }, { wch: 12 }, { wch: 14 }, { wch: 12 }, { wch: 8 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Trazabilidad 3h');
  if (meta.titulo) {
    const info = XLSX.utils.aoa_to_sheet([
      ['Equipo', meta.titulo],
      ['Ventana', `Últimas ${meta.ventanaHoras ?? 3} h (GMT-5)`],
      ['Generado', formatDateTimeTz(meta.generadoAt ?? new Date())],
    ]);
    XLSX.utils.book_append_sheet(wb, info, 'Info');
  }
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

function excelFilename(imei) {
  const slug = (imei ?? 'equipo').replace(/[^\w-]+/g, '_');
  const d = new Date().toISOString().slice(0, 10);
  return `trazabilidad_3h_${slug}_${d}.xlsx`;
}

/** Bloque texto plano: tabla ~30 min (desde el último dato). */
export function buildTrazabilidadText(trazabilidad) {
  const puntos = tablaPuntos(trazabilidad);
  if (!puntos.length) {
    return ['Evolución últimas 3 h: sin datos de historial disponibles.'];
  }
  const lines = [
    '',
    `Evolución telemetría (últimas ${trazabilidad.ventanaHoras} h, GMT-5, ~cada 30 min desde el último registro):`,
    'Hora (GMT-5)\tSet\tReturn\tSupply\tPower',
  ];
  for (const p of puntos) {
    lines.push(
      `${p.horaCompleta ?? p.hora}\t${fmtNum(p.setPoint)}\t${fmtNum(p.returnAir)}\t${fmtNum(p.tempSupply)}\t${fmtPowerState(p.powerState)}`
    );
  }
  lines.push('', 'Datos completos adjuntos en Excel (trazabilidad_3h_*.xlsx).');
  return lines;
}

/**
 * Prepara HTML, adjuntos Excel y PNG embebido (CID) para el correo.
 * @returns {Promise<{ html: string, attachments: object[] }>}
 */
export async function buildTrazabilidadEmailPack(trazabilidad, options = {}) {
  const { chartTitle = 'Reefer Monitoring Data', imei = 'equipo' } = options;
  const puntosTabla = tablaPuntos(trazabilidad);
  const puntosGrafico = graficoPuntos(trazabilidad);

  if (!puntosTabla.length && !puntosGrafico.length) {
    return {
      html: '<p><em>Evolución últimas 3 h: sin datos de historial disponibles.</em></p>',
      attachments: [],
    };
  }

  const rows = puntosTabla
    .map(
      (p) =>
        `<tr><td>${escapeXml(p.horaCompleta ?? p.hora)}</td><td>${fmtTemp(p.setPoint)}</td><td>${fmtTemp(p.returnAir)}</td><td>${fmtTemp(p.tempSupply)}</td><td>${fmtPowerState(p.powerState)}</td></tr>`
    )
    .join('');

  const svg = buildMonitoringChartSvg(puntosGrafico, chartTitle);
  const pngBuffer = await svgToPngBuffer(svg);
  const attachments = [];

  let chartHtml = '';
  const legendHtml = `<p style="font-size:12px;margin:6px 0 0"><span style="color:#dc2626;font-weight:bold">&#9632; Return</span> &nbsp; <span style="color:#16a34a;font-weight:bold">&#9632; Supply</span> &nbsp; <span style="color:#eab308;font-weight:bold">&#9632; SetPoint</span></p>`;
  const rangoHora =
    puntosGrafico.length > 0
      ? `${puntosGrafico[0].horaCompleta ?? puntosGrafico[0].hora} — ${puntosGrafico[puntosGrafico.length - 1].horaCompleta ?? puntosGrafico[puntosGrafico.length - 1].hora} (GMT-5)`
      : '';

  if (pngBuffer) {
    attachments.push({
      filename: 'reefer_monitoring_chart.png',
      content: pngBuffer,
      cid: CHART_CID,
      contentType: 'image/png',
    });
    chartHtml = `<p><strong>Gráfica de comportamiento (últimas ${trazabilidad.ventanaHoras} h, GMT-5)</strong></p>
${legendHtml}
${rangoHora ? `<p style="font-size:11px;color:#555;margin:4px 0">${escapeXml(rangoHora)}</p>` : ''}
<img src="cid:${CHART_CID}" alt="Gráfica Return, Supply y SetPoint" style="max-width:100%;height:auto;border:1px solid #ddd;display:block"/>`;
  } else if (svg) {
    chartHtml = `<p><strong>Gráfica de comportamiento (últimas ${trazabilidad.ventanaHoras} h, GMT-5)</strong></p>
${legendHtml}
<div style="overflow-x:auto">${svg}</div>`;
  }

  const excelBuf = buildExcelBuffer(puntosGrafico.length ? puntosGrafico : puntosTabla, {
    titulo: chartTitle,
    ventanaHoras: trazabilidad.ventanaHoras,
    generadoAt: trazabilidad.generadoAt,
  });
  const excelName = excelFilename(imei);
  attachments.push({
    filename: excelName,
    content: excelBuf,
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });

  const html = `<div style="margin-top:16px">
<p><strong>Evolución telemetría (últimas ${trazabilidad.ventanaHoras} h, GMT-5)</strong></p>
<p style="font-size:12px;color:#555">Tabla resumida ~cada 30 minutos desde el último dato registrado. Serie completa en Excel adjunto.</p>
${chartHtml}
<table border="1" cellpadding="4" cellspacing="0" style="border-collapse:collapse;font-size:12px;width:100%;max-width:720px;margin-top:12px">
<thead style="background:#f0f0f0"><tr><th>Hora (GMT-5)</th><th>Set</th><th>Return</th><th>Supply</th><th>Power</th></tr></thead>
<tbody>${rows}</tbody>
</table>
<p style="font-size:11px;color:#666">Generado ${formatDateTimeTz(trazabilidad.generadoAt)} · Adjunto: <strong>${escapeXml(excelName)}</strong></p>
</div>`;

  return { html, attachments };
}

/** @deprecated usar buildTrazabilidadEmailPack */
export function buildTrazabilidadHtml(trazabilidad) {
  const puntos = tablaPuntos(trazabilidad);
  if (!puntos.length) {
    return '<p><em>Evolución últimas 3 h: sin datos de historial disponibles.</em></p>';
  }
  const rows = puntos
    .map(
      (p) =>
        `<tr><td>${p.horaCompleta ?? p.hora}</td><td>${fmtTemp(p.setPoint)}</td><td>${fmtTemp(p.returnAir)}</td><td>${fmtTemp(p.tempSupply)}</td><td>${fmtPowerState(p.powerState)}</td></tr>`
    )
    .join('');
  return `<div style="margin-top:16px"><table>...</table>${rows}</div>`;
}
