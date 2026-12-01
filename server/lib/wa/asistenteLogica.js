/**
 * Reloj del asistente de grupos. La regla está en logica_asistente.md.
 * La primera gráfica no pasa por aquí: esto decide la espera, el texto y la gráfica de las 3 h.
 */

export const ESPERA_MS = 30 * 60 * 1000;
export const HORA_MS = 60 * 60 * 1000;
export const GRAFICA_MS = 3 * 60 * 60 * 1000;
export const SILENCIO_MS = 3 * 60 * 60 * 1000;
export const ZONA_CERCANA_C = 3;

const RUIDO = new Set([
  'cliente', 'responde', 'responder', 'llamamos', 'llamo', 'llamaron', 'llamar', 'tienda',
  'status', 'estatus', 'novedad', 'continua', 'sigue', 'gracias', 'favor', 'bueno', 'esta',
  'este', 'para', 'porque', 'desde', 'hasta', 'grupo', 'equipo', 'alerta', 'alertas',
  'respuesta', 'contesta', 'contestan', 'revisar', 'revisen', 'listo', 'hola', 'buenos',
  'buenas', 'tardes', 'noches', 'sobre', 'donde', 'cuando',
]);

export function distanciaAlBorde(retorno, min, max) {
  const ret = Number(retorno);
  const bajo = Number(min);
  const alto = Number(max);
  if (!Number.isFinite(ret) || !Number.isFinite(bajo) || !Number.isFinite(alto)) return null;
  if (ret > alto) return Math.round((ret - alto) * 10) / 10;
  if (ret < bajo) return Math.round((bajo - ret) * 10) / 10;
  return 0;
}

export function bordeUsado(retorno, min, max) {
  const ret = Number(retorno);
  const bajo = Number(min);
  const alto = Number(max);
  if (!Number.isFinite(ret) || !Number.isFinite(bajo) || !Number.isFinite(alto)) return null;
  if (ret > alto) return alto;
  if (ret < bajo) return bajo;
  return Math.abs(ret - alto) <= Math.abs(ret - bajo) ? alto : bajo;
}

function redondeo(n) {
  return Math.round(Number(n) * 10) / 10;
}

/** Tres retornos válidos alcanzan para ver si se acerca o se aleja. Una sola subida no es empeora. */
export function clasificarTendencia({
  muestras = [],
  retornoActual = null,
  min = null,
  max = null,
  distanciaAviso = null,
  distanciaEspera = null,
} = {}) {
  const distancia = distanciaAlBorde(retornoActual, min, max);
  const base = {
    distancia,
    retorno: Number.isFinite(Number(retornoActual)) ? Number(retornoActual) : null,
    zonaCercana: distancia != null && distancia > 0 && distancia <= ZONA_CERCANA_C,
    masCerca: distancia != null && distanciaEspera != null && distancia + 0.05 < Number(distanciaEspera),
    empeora: false,
    muestras: 0,
    sentido: 'sin_datos',
  };
  if (distancia == null) return base;
  const serie = [];
  for (const muestra of muestras) {
    const d = distanciaAlBorde(muestra?.ret, min, max);
    const t = Number(muestra?.t);
    if (d == null || d <= 0 || !Number.isFinite(t)) continue;
    serie.push({ t, d });
  }
  serie.sort((a, b) => a.t - b.t);
  base.muestras = serie.length;
  if (serie.length < 3) return base;
  const a = serie[serie.length - 3].d;
  const b = serie[serie.length - 2].d;
  const c = serie[serie.length - 1].d;
  const sube = (x, y) => y > x + 0.2;
  const baja = (x, y) => y < x - 0.2;
  const empeora = sube(a, b) && sube(b, c);
  const aviso = Number(distanciaAviso);
  const bajoDelAviso = Number.isFinite(aviso) && c + 0.3 < aviso;
  const ultimoNoSube = !sube(b, c);
  const acerca = !empeora && ((baja(a, b) || baja(b, c) || ultimoNoSube) && bajoDelAviso);
  base.empeora = empeora;
  if (empeora) base.sentido = 'aleja';
  else if (acerca) base.sentido = 'acerca';
  else if (Number.isFinite(aviso) && c > aviso + 0.3) base.sentido = 'aleja';
  else base.sentido = 'igual';
  base.distancia = redondeo(c);
  return base;
}

function ms(valor) {
  const n = new Date(valor || 0).getTime();
  return Number.isFinite(n) ? n : 0;
}

/**
 * Qué hacer con un caso que ya tiene gráfica.
 * `nada` mientras no toca o está en silencio. `espera` son 30 min. `texto` es la hora. `grafica` son las 3 h.
 */
export function decidirSeguimiento({
  now = new Date(),
  enVentana = true,
  kind = 'fuera_rango',
  ultimoAvisoAt = null,
  ultimaGraficaAt = null,
  silencioHasta = null,
  esperas = 0,
  proximaRevision = null,
  tendencia = null,
} = {}) {
  const usadas = Number(esperas) || 0;
  if (!enVentana) return { accion: 'nada', motivo: 'fuera de ventana', esperas: usadas, critico: false };
  const ahora = now.getTime();
  const revision = ms(proximaRevision);
  if (revision > ahora) return { accion: 'nada', motivo: 'en espera', esperas: usadas, critico: false };
  const silencio = ms(silencioHasta);
  if (silencio > ahora) return { accion: 'nada', motivo: 'silencio por respuesta', esperas: usadas, critico: false };
  const aviso = ms(ultimoAvisoAt);
  const grafica = ms(ultimaGraficaAt || ultimoAvisoAt);
  const hora = aviso > 0 && ahora - aviso >= HORA_MS;
  const tresHoras = grafica > 0 && ahora - grafica >= GRAFICA_MS;
  const silencioVencio = silencio > 0 && silencio <= ahora;
  const checkpoint = revision > 0 && revision <= ahora;
  if (!hora && !tresHoras && !silencioVencio && !checkpoint) {
    return { accion: 'nada', motivo: 'aun no toca', esperas: usadas, critico: false };
  }
  const quiereGrafica = tresHoras || silencioVencio;
  if (kind === 'fuera_rango' && tendencia && tendencia.sentido !== 'sin_datos') {
    const cortar = checkpoint && (tendencia.sentido !== 'acerca' || tendencia.empeora);
    const puedeEsperar = tendencia.sentido === 'acerca' && !tendencia.empeora && !cortar;
    if (puedeEsperar) {
      const tercera = usadas === 2 && tendencia.zonaCercana && tendencia.masCerca;
      if (usadas < 2 || tercera) {
        return {
          accion: 'espera',
          esperas: usadas + 1,
          motivo: tercera ? 'ultima espera, sigue hacia el rango' : 'pendiente hacia el rango',
          proximaEnMs: ESPERA_MS,
          critico: false,
        };
      }
    }
  }
  const critico = Boolean(quiereGrafica && kind === 'fuera_rango' && tendencia?.empeora);
  let motivo = 'hora cumplida';
  if (silencioVencio) motivo = 'termino el silencio';
  else if (quiereGrafica) motivo = critico ? 'situacion critica' : 'tres horas sin respuesta';
  else if (tendencia?.empeora) motivo = 'la situacion continua y se aleja';
  else if (checkpoint) motivo = 'se agoto la espera';
  return {
    accion: quiereGrafica ? 'grafica' : 'texto',
    motivo,
    esperas: 0,
    critico,
  };
}

export function tocaRevisar(envio, now = new Date(), enVentana = true) {
  if (!envio || typeof envio !== 'object' || !enVentana) return false;
  const ahora = now.getTime();
  const revision = ms(envio.proximaRevision);
  if (revision > ahora) return false;
  const silencio = ms(envio.silencioHasta);
  if (silencio > ahora) return false;
  const aviso = ms(envio.ultimoAvisoAt || envio.at);
  const grafica = ms(envio.ultimaGraficaAt || envio.at);
  return (
    (aviso > 0 && ahora - aviso >= HORA_MS) ||
    (grafica > 0 && ahora - grafica >= GRAFICA_MS) ||
    (revision > 0 && revision <= ahora) ||
    (silencio > 0 && silencio <= ahora)
  );
}

export function fraseMovimiento(distanciaAntes, distanciaAhora) {
  const antes = Number(distanciaAntes);
  const ahora = Number(distanciaAhora);
  if (!Number.isFinite(antes) || !Number.isFinite(ahora)) return '';
  const delta = Math.round((ahora - antes) * 10) / 10;
  if (delta > 0.2) return `Se alejó ${delta.toFixed(1)} °C del rango.`;
  if (delta < -0.2) return `Se acercó ${Math.abs(delta).toFixed(1)} °C al rango.`;
  return 'Sigue a la misma distancia del rango.';
}

export function textoContinuacion({
  retorno = null,
  suministro = null,
  critico = false,
  retornoAntes = null,
  distanciaAntes = null,
  distanciaAhora = null,
} = {}) {
  const fmt = (n) => (Number.isFinite(Number(n)) ? `${Number(n).toFixed(1)} °C` : 'sin dato');
  const lineas = [];
  if (critico) {
    lineas.push('La situación es crítica.');
    if (Number.isFinite(Number(retornoAntes)) && Number.isFinite(Number(retorno))) {
      lineas.push(`El retorno pasó de ${fmt(retornoAntes)} a ${fmt(retorno)}.`);
    }
  } else {
    lineas.push('El evento continúa.');
  }
  lineas.push(`Retorno ${fmt(retorno)} · suministro ${fmt(suministro)}.`);
  const movimiento = fraseMovimiento(distanciaAntes, distanciaAhora);
  if (movimiento) lineas.push(movimiento);
  lineas.push('¿Ya llamaron al cliente? ¿Cuál es el estatus de la atención?');
  return lineas.join('\n');
}

export function horaLimaCorta(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const g = (tipo) => parts.find((p) => p.type === tipo)?.value ?? '';
  return `${g('year')}-${g('month')}-${g('day')} ${g('hour')}:${g('minute')}`;
}

function fmtC(n) {
  return Number.isFinite(Number(n)) ? `${Number(n).toFixed(1)} °C` : 'sin dato';
}

export function frasePendiente(tendencia, retorno, borde) {
  if (!tendencia || tendencia.sentido === 'sin_datos') return 'sin datos';
  if (tendencia.sentido === 'igual') return 'sin cambio';
  if (tendencia.sentido === 'aleja') return 'se aleja';
  if (Number.isFinite(Number(retorno)) && Number.isFinite(Number(borde)) && Number(retorno) > Number(borde)) {
    return 'a la baja';
  }
  return 'hacia el rango';
}

export function notaDecision({
  now = new Date(),
  accion = 'espera',
  motivo = '',
  retorno = null,
  suministro = null,
  set = null,
  borde = null,
  distancia = null,
  tendencia = null,
  esperas = 0,
  proxima = null,
  extra = '',
} = {}) {
  const pendiente = frasePendiente(tendencia, retorno, borde);
  const cuando = proxima ? horaLimaCorta(new Date(proxima)) : 'al enviar';
  const cuerpo = [
    `${horaLimaCorta(now)} ${accion}. ${motivo}.`,
    `Retorno ${fmtC(retorno)}, suministro ${fmtC(suministro)}, set ${fmtC(set)}, borde ${fmtC(borde)}, distancia ${distancia == null ? 'sin dato' : `${Number(distancia).toFixed(1)} °C`}, pendiente ${pendiente}.`,
    `Espera ${Number(esperas) || 0} de 3. Próxima revisión ${cuando}.`,
    extra,
  ]
    .filter(Boolean)
    .join(' ');
  return cuerpo.slice(0, 500);
}

function plano(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function parecido(a, b) {
  if (a === b) return true;
  if (a.length < 6 || b.length < 6 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let dif = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
      continue;
    }
    dif += 1;
    if (dif > 1) return false;
    if (a.length === b.length) {
      i += 1;
      j += 1;
    } else if (a.length > b.length) i += 1;
    else j += 1;
  }
  return true;
}

function tokenPega(token, nombre) {
  const palabras = plano(nombre)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4);
  return palabras.some((w) => parecido(w, token));
}

/** Un mensaje del grupo nombra un solo equipo en observación, o hay que preguntar. */
export function reconocerAtencion(texto, equipos = []) {
  const lista = (equipos || []).filter((e) => e?.rowKey && e?.nombre);
  if (!lista.length) return { tipo: 'ninguno', rowKeys: [] };
  const t = plano(texto);
  const z = t.match(/zgru\s*(\d{4,10})/);
  if (z) {
    const id = z[1];
    const hits = lista.filter((e) => plano(e.nombre).includes(id) || plano(e.zgru || '').includes(id));
    if (hits.length === 1) return { tipo: 'uno', rowKeys: [hits[0].rowKey] };
    if (hits.length > 1) return { tipo: 'varios', rowKeys: hits.map((e) => e.rowKey) };
  }
  const tokens = t.split(/[^a-z0-9]+/).filter((w) => w.length >= 5 && !RUIDO.has(w) && !/^zgru\d+$/.test(w));
  if (!tokens.length) return { tipo: 'ninguno', rowKeys: [] };
  const porToken = tokens.map((token) => ({
    token,
    keys: lista.filter((e) => tokenPega(token, e.nombre)).map((e) => e.rowKey),
  }));
  const distintivos = porToken.filter((x) => x.keys.length === 1);
  if (distintivos.length) {
    const ids = [...new Set(distintivos.map((x) => x.keys[0]))];
    if (ids.length === 1) return { tipo: 'uno', rowKeys: ids };
    return { tipo: 'varios', rowKeys: ids };
  }
  const ambiguos = porToken.filter((x) => x.keys.length > 1);
  if (!ambiguos.length) return { tipo: 'ninguno', rowKeys: [] };
  const comun = ambiguos.reduce(
    (acc, x) => acc.filter((k) => x.keys.includes(k)),
    ambiguos[0].keys
  );
  if (comun.length > 1) return { tipo: 'varios', rowKeys: comun };
  if (comun.length === 1) return { tipo: 'uno', rowKeys: comun };
  return { tipo: 'ninguno', rowKeys: [] };
}
