import { formatDateTimeTz, formatDateSubjectTz } from './timezone.js';
import { formatUmbralHoras } from './store.js';
import { buildTrazabilidadText, fmtPowerState } from './emailTraceability.js';
import { evaporadorValido, temperaturaCajaValida } from './lecturasValidas.js';
import { alertCopy, formatTempForAlert, normalizeAlertLocale } from './emailI18n.js';

function fmtTemp(v, unit = 'C') {
  return formatTempForAlert(v, unit);
}

function fmtCaja(v, unit = 'C') {
  const n = temperaturaCajaValida(v);
  return n == null ? '—' : formatTempForAlert(n, unit);
}

function fmtEvap(v, unit = 'C') {
  const n = evaporadorValido(v);
  return n == null ? '—' : formatTempForAlert(n, unit);
}

function fmtDateShort(iso) {
  return formatDateTimeTz(iso);
}

function roundHoras(h) {
  return Math.round(h * 10) / 10;
}

function resolveLocaleOpts(params) {
  const locale = normalizeAlertLocale(params?.idioma ?? params?.locale);
  const unit = String(params?.temperaturaUnidad ?? 'C').toUpperCase() === 'F' ? 'F' : 'C';
  const tzLabel = String(params?.tzLabel ?? 'GMT-5').trim() || 'GMT-5';
  return { locale, unit, tzLabel, copy: alertCopy(locale) };
}

function diaLabel(diaCalendario, hoy, copy) {
  if (diaCalendario === hoy) return copy.dayToday;
  return copy.dayOn(diaCalendario);
}

/** Solo umbral alcanzado + día (sin repetir horas acumuladas). */
function buildTiempoUmbralTexto({
  umbralHoras,
  diaCalendario,
  hoy,
  esPrueba,
  prefijoSimulacion,
  prefijoNormal,
  copy,
}) {
  const diaTxt = diaLabel(diaCalendario, hoy, copy);
  if (esPrueba) {
    return `${prefijoSimulacion} ${formatUmbralHoras(umbralHoras)} ${diaTxt}.`;
  }
  return `${prefijoNormal} ${formatUmbralHoras(umbralHoras)} ${diaTxt}.`;
}

function buildParametrosLinea(d, powerLabel, unit = 'C') {
  const power = powerLabel ?? fmtPowerState(d.power_state ?? null);
  return `Set ${fmtTemp(d.set_point, unit)} · Supply ${fmtCaja(d.temp_supply_1, unit)} · Return ${fmtCaja(d.return_air, unit)} · Evap. ${fmtEvap(d.evaporation_coil, unit)} · Power: ${power}`;
}

function buildDetalleEventoTexto({
  cliente,
  intro,
  nombrePlataforma,
  tipoAlarma,
  tiempoLabel,
  tiempoTexto,
  diaCalendario,
  inicioLabel,
  referenciaDesde,
  horasEnDia,
  horasAcumuladas,
  ultimaComunicacion,
  parametrosLinea,
  trazText,
  copy,
  tzLabel,
}) {
  return [
    copy.gentlemen(cliente),
    '',
    intro,
    '',
    copy.eventDetail,
    `• ${copy.platformName}: ${nombrePlataforma}`,
    `• ${copy.alarmType}: ${tipoAlarma}`,
    `• ${tiempoLabel}: ${tiempoTexto}`,
    `• ${copy.refDay}: ${diaCalendario} (${tzLabel})`,
    `• ${inicioLabel}: ${formatDateTimeTz(referenciaDesde)} (${tzLabel})`,
    `• ${copy.hoursInDay}: ~${roundHoras(horasEnDia)} h`,
    `• ${copy.hoursAccumulated}: ~${roundHoras(horasAcumuladas)} h`,
    `• ${copy.lastComm}: ${fmtDateShort(ultimaComunicacion)} (${tzLabel})`,
    '',
    copy.lastParams,
    parametrosLinea,
    ...trazText,
    '',
    copy.regards,
    'ZTRACK-ZGROUP',
    copy.systemName,
  ];
}

function buildDetalleEventoHtml({
  cliente,
  intro,
  nombrePlataforma,
  tipoAlarma,
  tiempoLabel,
  tiempoTexto,
  diaCalendario,
  inicioLabel,
  referenciaDesde,
  horasEnDia,
  horasAcumuladas,
  ultimaComunicacion,
  parametrosLinea,
  trazabilidadHtml,
  copy,
  tzLabel,
  locale,
}) {
  const saludoHtml =
    locale === 'en'
      ? `Dear <strong>${cliente}</strong>`
      : `Señores <strong>${cliente}</strong>`;
  return `<!DOCTYPE html><html lang="${locale}"><body style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5">
<p>${saludoHtml}</p>
<p>${intro}</p>
<p><strong>${copy.eventDetail}</strong></p>
<ul>
<li><strong>${copy.platformName}:</strong> ${nombrePlataforma}</li>
<li><strong>${copy.alarmType}:</strong> ${tipoAlarma}</li>
<li><strong>${tiempoLabel}:</strong> ${tiempoTexto}</li>
<li><strong>${copy.refDay}:</strong> ${diaCalendario} (${tzLabel})</li>
<li><strong>${inicioLabel}:</strong> ${formatDateTimeTz(referenciaDesde)} (${tzLabel})</li>
<li><strong>${copy.hoursInDay}:</strong> ~${roundHoras(horasEnDia)} h</li>
<li><strong>${copy.hoursAccumulated}:</strong> ~${roundHoras(horasAcumuladas)} h</li>
<li><strong>${copy.lastComm}:</strong> ${fmtDateShort(ultimaComunicacion)} (${tzLabel})</li>
</ul>
<p><strong>${copy.lastParams}</strong><br>${parametrosLinea}</p>
${trazabilidadHtml}
<p>${copy.regards}<br><strong>ZTRACK-ZGROUP</strong></p></body></html>`;
}

export function buildFueraDeRangoEmail(params) {
  const {
    dispositivo,
    dispositivoReeferId,
    nombrePlataforma,
    cliente,
    umbralHoras,
    horasFueraRango,
    horasEnDia,
    horasAcumuladas,
    diaCalendario,
    hoy,
    referenciaDesde,
    esPrueba = false,
    trazabilidadHtml = '',
    trazabilidadAttachments = [],
  } = params;

  const { locale, unit, tzLabel, copy } = resolveLocaleOpts(params);
  const d = dispositivo.ultimo_dato ?? {};
  const acumulado = horasAcumuladas ?? horasFueraRango;
  const enDia = horasEnDia ?? horasFueraRango;
  const fechaAlerta = formatDateSubjectTz(new Date());
  const tipoAlarma = esPrueba ? copy.outOfRangeTest : copy.outOfRange;
  const subject = copy.alertSubject(
    dispositivoReeferId,
    nombrePlataforma,
    tipoAlarma,
    fechaAlerta
  );

  const tiempoTexto = buildTiempoUmbralTexto({
    umbralHoras,
    diaCalendario,
    hoy,
    esPrueba,
    prefijoSimulacion: copy.outOfRangePrefijoTest,
    prefijoNormal: copy.outOfRangePrefijo,
    copy,
  });

  const intro = esPrueba ? copy.outOfRangeIntroTest : copy.outOfRangeIntro;
  const trazText = buildTrazabilidadText(params.trazabilidad ?? null);
  const parametrosLinea = buildParametrosLinea(d, undefined, unit);

  const text = buildDetalleEventoTexto({
    cliente,
    intro,
    nombrePlataforma,
    tipoAlarma,
    tiempoLabel: copy.outOfRangeTime,
    tiempoTexto,
    diaCalendario,
    inicioLabel: copy.outOfRangeStart,
    referenciaDesde,
    horasEnDia: enDia,
    horasAcumuladas: acumulado,
    ultimaComunicacion: dispositivo.ultima_actualizacion,
    parametrosLinea,
    trazText,
    copy,
    tzLabel,
  }).join('\n');

  const html = buildDetalleEventoHtml({
    cliente,
    intro,
    nombrePlataforma,
    tipoAlarma,
    tiempoLabel: copy.outOfRangeTime,
    tiempoTexto,
    diaCalendario,
    inicioLabel: copy.outOfRangeStart,
    referenciaDesde,
    horasEnDia: enDia,
    horasAcumuladas: acumulado,
    ultimaComunicacion: dispositivo.ultima_actualizacion,
    parametrosLinea,
    trazabilidadHtml,
    copy,
    tzLabel,
    locale,
  });

  return { subject, text, html, attachments: trazabilidadAttachments };
}

export function buildApagadoEmail(params) {
  const {
    dispositivo,
    dispositivoReeferId,
    nombrePlataforma,
    cliente,
    umbralHoras,
    horasApagado,
    horasEnDia,
    horasAcumuladas,
    diaCalendario,
    hoy,
    referenciaDesde,
    esPrueba = false,
    trazabilidadHtml = '',
    trazabilidadAttachments = [],
  } = params;

  const { locale, unit, tzLabel, copy } = resolveLocaleOpts(params);
  const d = dispositivo.ultimo_dato ?? {};
  const acumulado = horasAcumuladas ?? horasApagado;
  const enDia = horasEnDia ?? horasApagado;
  const fechaAlerta = formatDateSubjectTz(new Date());
  const tipoAlarma = esPrueba ? copy.powerOffTest : copy.powerOff;
  const subject = copy.alertSubject(
    dispositivoReeferId,
    nombrePlataforma,
    tipoAlarma,
    fechaAlerta
  );

  const tiempoTexto = buildTiempoUmbralTexto({
    umbralHoras,
    diaCalendario,
    hoy,
    esPrueba,
    prefijoSimulacion: copy.powerOffPrefijoTest,
    prefijoNormal: copy.powerOffPrefijo,
    copy,
  });

  const intro = esPrueba ? copy.powerOffIntroTest : copy.powerOffIntro;
  const trazText = buildTrazabilidadText(params.trazabilidad ?? null);
  const parametrosLinea = buildParametrosLinea(d, copy.powerOff, unit);

  const text = buildDetalleEventoTexto({
    cliente,
    intro,
    nombrePlataforma,
    tipoAlarma,
    tiempoLabel: copy.powerOffTime,
    tiempoTexto,
    diaCalendario,
    inicioLabel: copy.powerOffStart,
    referenciaDesde,
    horasEnDia: enDia,
    horasAcumuladas: acumulado,
    ultimaComunicacion: dispositivo.ultima_actualizacion,
    parametrosLinea,
    trazText,
    copy,
    tzLabel,
  }).join('\n');

  const html = buildDetalleEventoHtml({
    cliente,
    intro,
    nombrePlataforma,
    tipoAlarma,
    tiempoLabel: copy.powerOffTime,
    tiempoTexto,
    diaCalendario,
    inicioLabel: copy.powerOffStart,
    referenciaDesde,
    horasEnDia: enDia,
    horasAcumuladas: acumulado,
    ultimaComunicacion: dispositivo.ultima_actualizacion,
    parametrosLinea,
    trazabilidadHtml,
    copy,
    tzLabel,
    locale,
  });

  return { subject, text, html, attachments: trazabilidadAttachments };
}

/** Equipo volvió a temperatura en rango (cierre de incidente fuera de rango). */
export function buildRecuperacionEnRangoEmail(params) {
  const {
    dispositivo,
    dispositivoReeferId,
    nombrePlataforma,
    cliente,
    referenciaDesde,
    recuperadoAt,
    durationHours,
    umbralesEnviados = [],
  } = params;

  const { locale, unit, tzLabel, copy } = resolveLocaleOpts(params);
  const d = dispositivo.ultimo_dato ?? {};
  const fechaAlerta = formatDateSubjectTz(new Date());
  const tipoAlarma = copy.recovered;
  const subject = copy.recoveredSubject(
    dispositivoReeferId,
    nombrePlataforma,
    tipoAlarma,
    fechaAlerta
  );
  const intro = copy.recoveredIntro;
  const parametrosLinea = buildParametrosLinea(d, undefined, unit);
  const dur =
    durationHours != null && !Number.isNaN(durationHours)
      ? `~${roundHoras(durationHours)} h`
      : '—';
  const umbralesTxt =
    Array.isArray(umbralesEnviados) && umbralesEnviados.length
      ? umbralesEnviados.map((u) => formatUmbralHoras(u)).join(', ')
      : '—';

  const text = [
    copy.gentlemen(cliente),
    '',
    intro,
    '',
    copy.eventDetail,
    `• ${copy.platformName}: ${nombrePlataforma}`,
    `• ${copy.alarmType}: ${tipoAlarma}`,
    `• ${copy.outOfRangeStart}: ${formatDateTimeTz(referenciaDesde)} (${tzLabel})`,
    `• ${copy.recovery}: ${formatDateTimeTz(recuperadoAt)} (${tzLabel})`,
    `• ${copy.duration}: ${dur}`,
    `• ${copy.alertsSent}: ${umbralesTxt}`,
    `• ${copy.lastComm}: ${fmtDateShort(dispositivo.ultima_actualizacion)} (${tzLabel})`,
    '',
    copy.lastParams,
    parametrosLinea,
    '',
    copy.regards,
    'ZTRACK-ZGROUP',
    copy.systemName,
  ].join('\n');

  const saludoHtml =
    locale === 'en'
      ? `Dear <strong>${cliente}</strong>`
      : `Señores <strong>${cliente}</strong>`;
  const html = `<!DOCTYPE html><html lang="${locale}"><body style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5">
<p>${saludoHtml}</p>
<p>${intro}</p>
<p><strong>${copy.eventDetail}</strong></p>
<ul>
<li><strong>${copy.platformName}:</strong> ${nombrePlataforma}</li>
<li><strong>${copy.alarmType}:</strong> ${tipoAlarma}</li>
<li><strong>${copy.outOfRangeStart}:</strong> ${formatDateTimeTz(referenciaDesde)} (${tzLabel})</li>
<li><strong>${copy.recovery}:</strong> ${formatDateTimeTz(recuperadoAt)} (${tzLabel})</li>
<li><strong>${copy.duration}:</strong> ${dur}</li>
<li><strong>${copy.alertsSent}:</strong> ${umbralesTxt}</li>
<li><strong>${copy.lastComm}:</strong> ${fmtDateShort(dispositivo.ultima_actualizacion)} (${tzLabel})</li>
</ul>
<p><strong>${copy.lastParams}</strong><br>${parametrosLinea}</p>
<p>${copy.regards}<br><strong>ZTRACK-ZGROUP</strong></p></body></html>`;

  return { subject, text, html, attachments: [] };
}

/**
 * Fuera de línea.
 * - usuario: sin horas
 * - ops (ztrack): con horas sin comunicación
 */
export function buildFueraDeLineaEmail(params) {
  const {
    dispositivo,
    dispositivoReeferId,
    nombrePlataforma,
    cliente,
    variante = 'usuario',
    horasOffline,
    referenciaDesde,
    notaCobertura,
  } = params;

  const { locale, unit, tzLabel, copy } = resolveLocaleOpts(params);
  const d = dispositivo.ultimo_dato ?? {};
  const fechaAlerta = formatDateSubjectTz(new Date());
  const tipoAlarma = copy.offline;
  const subject = copy.alertSubject(
    dispositivoReeferId,
    nombrePlataforma,
    tipoAlarma,
    fechaAlerta
  );
  const esOps = variante === 'ops';
  const intro = esOps ? copy.offlineIntroOps : copy.offlineIntro;
  const parametrosLinea = buildParametrosLinea(d, undefined, unit);
  const horasTxt =
    horasOffline != null && !Number.isNaN(horasOffline)
      ? `~${roundHoras(horasOffline)} h`
      : '—';

  const linesDetalle = [
    `• ${copy.platformName}: ${nombrePlataforma}`,
    `• ${copy.alarmType}: ${tipoAlarma}`,
  ];
  if (esOps) {
    linesDetalle.push(`• ${copy.offlineTime}: ${horasTxt}`);
    linesDetalle.push(
      `• ${copy.lastComm}: ${fmtDateShort(referenciaDesde ?? dispositivo.ultima_actualizacion)} (${tzLabel})`
    );
  } else {
    linesDetalle.push(
      `• ${copy.lastComm}: ${fmtDateShort(dispositivo.ultima_actualizacion)} (${tzLabel})`
    );
  }
  if (notaCobertura) linesDetalle.push(`• ${notaCobertura}`);

  const text = [
    copy.gentlemen(cliente),
    '',
    intro,
    '',
    copy.eventDetail,
    ...linesDetalle,
    '',
    copy.lastParams,
    parametrosLinea,
    '',
    copy.regards,
    'ZTRACK-ZGROUP',
    copy.systemName,
  ].join('\n');

  const liOps = esOps
    ? `<li><strong>${copy.offlineTime}:</strong> ${horasTxt}</li>
<li><strong>${copy.lastComm}:</strong> ${fmtDateShort(referenciaDesde ?? dispositivo.ultima_actualizacion)} (${tzLabel})</li>`
    : `<li><strong>${copy.lastComm}:</strong> ${fmtDateShort(dispositivo.ultima_actualizacion)} (${tzLabel})</li>`;

  const saludoHtml =
    locale === 'en'
      ? `Dear <strong>${cliente}</strong>`
      : `Señores <strong>${cliente}</strong>`;
  const html = `<!DOCTYPE html><html lang="${locale}"><body style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5">
<p>${saludoHtml}</p>
<p>${intro}</p>
<p><strong>${copy.eventDetail}</strong></p>
<ul>
<li><strong>${copy.platformName}:</strong> ${nombrePlataforma}</li>
<li><strong>${copy.alarmType}:</strong> ${tipoAlarma}</li>
${liOps}
${notaCobertura ? `<li>${escHtml(notaCobertura)}</li>` : ''}
</ul>
<p><strong>${copy.lastParams}</strong><br>${parametrosLinea}</p>
<p>${copy.regards}<br><strong>ZTRACK-ZGROUP</strong></p></body></html>`;

  return { subject, text, html, attachments: [] };
}

function escHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Equipos callados dentro del horario de zona sin cobertura.
 * Va a quien recibe las fallas de API, no al cliente.
 */
export function buildCoberturaHorariaEmail(params) {
  const equipos = Array.isArray(params?.equipos) ? params.equipos : [];
  const fechaAlerta = formatDateSubjectTz(new Date());
  const subject = `Cobertura limitada — ${equipos.length} equipo(s) fuera de línea en su horario ${fechaAlerta}`;
  const intro =
    'Estos equipos están fuera de línea dentro del horario en el que la zona no tiene señal. ' +
    'No se avisó al cliente: no se trata como falla de telemetría. ' +
    'Revise si hay que actualizar ese horario o informar que la cobertura no llega a esas horas.';
  const lineas = equipos.map((e) => {
    const nombre = e.nombre || e.imei || 'Equipo';
    return `• ${nombre} · IMEI ${e.imei || '—'} · sin señal ${e.desde} a ${e.hasta} · última comunicación ${fmtDateShort(e.ultima)} (GMT-5) · ~${roundHoras(e.horas)} h sin datos`;
  });
  const text = [
    'Administración',
    '',
    intro,
    '',
    'Equipos :',
    ...lineas,
    '',
    'El aviso se repite cada hora mientras sigan callados en ese horario.',
    '',
    'Atentamente,',
    'ZTRACK-ZGROUP',
  ].join('\n');
  const html = `<!DOCTYPE html><html lang="es"><body style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5">
<p>Administración</p>
<p>${escHtml(intro)}</p>
<p><strong>Equipos :</strong></p>
<ul>${lineas.map((l) => `<li>${escHtml(l.replace(/^• /, ''))}</li>`).join('')}</ul>
<p>El aviso se repite cada hora mientras sigan callados en ese horario.</p>
<p>Atentamente,<br><strong>ZTRACK-ZGROUP</strong></p></body></html>`;
  return { subject, text, html, attachments: [] };
}

/**
 * El enlace completo dejó de entregar datos. Va a asistencia técnica, no al cliente.
 */
export function buildApiSinConexionEmail(params) {
  const { codigo, horas, equipos, since, error } = params;
  const fechaAlerta = formatDateSubjectTz(new Date());
  const horasTxt =
    horas != null && !Number.isNaN(horas) ? `~${roundHoras(horas)} h` : 'más de 3 h';
  const subject = `API ${codigo} SIN CONEXIÓN — asistencia técnica ${fechaAlerta}`;
  const intro =
    `La API ${codigo} no se está conectando y requiere asistencia técnica del equipo informático. ` +
    'Se presume un error de comunicaciones con la API, no una falla de los equipos. ' +
    'Este aviso no se envía a los clientes.';
  const detalle = [
    `• Enlace / API: ${codigo}`,
    `• Equipos de ese enlace fuera de línea: ${equipos}`,
    `• Tiempo sin comunicación del enlace: ${horasTxt}`,
    `• Última comunicación conocida: ${fmtDateShort(since)} (GMT-5)`,
  ];
  if (error) detalle.push(`• Error de la sonda: ${error}`);
  detalle.push('• Próximo aviso: cada hora, mientras el enlace siga sin datos.');

  const text = [
    'Equipo informático',
    '',
    intro,
    '',
    'Detalle :',
    ...detalle,
    '',
    'Atentamente,',
    'ZTRACK-ZGROUP',
    'Sistema de Monitoreo y Alertas',
  ].join('\n');

  const html = `<!DOCTYPE html><html lang="es"><body style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5">
<p>Equipo informático</p>
<p>${intro}</p>
<p><strong>Detalle :</strong></p>
<ul>${detalle.map((l) => `<li>${l.replace(/^• /, '')}</li>`).join('')}</ul>
<p>Atentamente,<br><strong>ZTRACK-ZGROUP</strong></p></body></html>`;

  return { subject, text, html, attachments: [] };
}
