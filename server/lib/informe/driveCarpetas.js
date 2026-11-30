import fs from 'node:fs';
import path from 'node:path';
import { createReadStream } from 'node:fs';
import { google } from 'googleapis';
import { carpetaCliente, mesDeCarpeta, planCarpetas, rangoSemanaMes } from './cortesCampaña.js';

const DATA_DIR = process.env.CORREO_DATA_DIR ?? path.join(process.cwd(), 'data');

function driveClient() {
  const keyFile = path.join(DATA_DIR, 'drive-service-account.json');
  if (!fs.existsSync(keyFile)) throw new Error('No hay cuenta de servicio de Drive');
  const auth = new google.auth.GoogleAuth({
    keyFile,
    scopes: ['https://www.googleapis.com/auth/drive'],
  });
  return google.drive({ version: 'v3', auth });
}

async function carpetasHijas(drive, parentId) {
  const parent = await drive.files.get({
    fileId: parentId,
    fields: 'id, driveId',
    supportsAllDrives: true,
  });
  const driveId = parent.data.driveId || undefined;
  const files = [];
  let pageToken;
  do {
    const listed = await drive.files.list({
      q: [
        "mimeType = 'application/vnd.google-apps.folder'",
        'trashed = false',
        `'${parentId}' in parents`,
      ].join(' and '),
      fields: 'nextPageToken, files(id, name, webViewLink)',
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
      corpora: driveId ? 'drive' : 'allDrives',
      ...(driveId ? { driveId } : {}),
      pageSize: 100,
      pageToken,
    });
    files.push(...(listed.data.files ?? []));
    pageToken = listed.data.nextPageToken || undefined;
  } while (pageToken);
  return files;
}

async function buscarCarpeta(drive, parentId, name) {
  const hijas = await carpetasHijas(drive, parentId);
  return hijas.find((f) => f.name === name) ?? null;
}

function esperar(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Drive tarda en ocultar una carpeta recién enviada a la papelera. */
async function esperarFuera(drive, parentId, name, idViejo) {
  for (let i = 0; i < 8; i += 1) {
    const hijas = await carpetasHijas(drive, parentId);
    const sigue = hijas.find((f) => f.id === idViejo || f.name === name);
    if (!sigue) return;
    if (sigue.id === idViejo) {
      await drive.files
        .update({
          fileId: idViejo,
          requestBody: { trashed: true },
          supportsAllDrives: true,
        })
        .catch(() => {});
    }
    await esperar(700 * (i + 1));
  }
  const hijas = await carpetasHijas(drive, parentId);
  if (hijas.some((f) => f.id === idViejo || f.name === name)) {
    throw new Error(`La carpeta ${name} sigue en Drive después de eliminarla`);
  }
}

async function asegurarCarpeta(drive, parentId, name) {
  const hijas = await carpetasHijas(drive, parentId);
  const found = hijas.find((f) => f.name === name);
  if (found) return { ...found, existia: true };
  const created = await drive.files.create({
    requestBody: {
      name,
      mimeType: 'application/vnd.google-apps.folder',
      parents: [parentId],
    },
    supportsAllDrives: true,
    fields: 'id, name, webViewLink',
  });
  return { ...created.data, existia: false };
}

export async function archivarEnDrive(fileId) {
  if (!fileId) return;
  const drive = driveClient();
  await drive.files.update({
    fileId,
    requestBody: { trashed: true },
    supportsAllDrives: true,
  });
}

export async function subirPdf(parentId, filePath, nombre) {
  if (!parentId) throw new Error('No hay carpeta de destino en Drive');
  const drive = driveClient();
  const destino = await drive.files.get({
    fileId: parentId,
    fields: 'id, trashed, mimeType',
    supportsAllDrives: true,
  });
  if (destino.data.trashed || destino.data.mimeType !== 'application/vnd.google-apps.folder') {
    throw new Error('La carpeta de la semana no está disponible');
  }
  const created = await drive.files.create({
    requestBody: {
      name: nombre,
      parents: [parentId],
      mimeType: 'application/pdf',
    },
    media: {
      mimeType: 'application/pdf',
      body: createReadStream(filePath),
    },
    supportsAllDrives: true,
    fields: 'id, name, webViewLink',
  });
  const puesto = await drive.files.get({
    fileId: created.data.id,
    fields: 'id, name, parents, trashed, webViewLink',
    supportsAllDrives: true,
  });
  if (puesto.data.trashed || !(puesto.data.parents || []).includes(parentId)) {
    throw new Error('El PDF no quedó en la carpeta de la semana');
  }
  return {
    id: puesto.data.id,
    name: puesto.data.name,
    webViewLink: puesto.data.webViewLink,
  };
}

function cortesUnicos(cortes) {
  const vistos = new Set();
  const out = [];
  for (const corte of cortes ?? []) {
    const key = `${corte.mesCarpeta}|${corte.semanaCarpeta}`;
    if (!corte.mesCarpeta || !corte.semanaCarpeta || vistos.has(key)) continue;
    vistos.add(key);
    out.push(corte);
  }
  return out;
}

/** Carpetas SEMANA_n que ya existen bajo el cliente. No crea ni borra nada. */
export async function detectarSemanasDrive({ cliente, rootId }) {
  if (!rootId) throw new Error('Falta la carpeta general de Drive');
  const nombre = carpetaCliente(cliente);
  const drive = driveClient();
  const clienteFolder = await buscarCarpeta(drive, rootId, nombre);
  if (!clienteFolder) return [];
  const meses = await carpetasHijas(drive, clienteFolder.id);
  const semanas = [];
  for (const mes of meses) {
    const parsed = mesDeCarpeta(mes.name);
    if (!parsed) continue;
    const hijas = await carpetasHijas(drive, mes.id);
    for (const sem of hijas) {
      const n = /^SEMANA_(\d+)$/.exec(sem.name || '');
      if (!n) continue;
      const rango = rangoSemanaMes(parsed.anio, parsed.mes, Number(n[1]));
      if (!rango) continue;
      semanas.push({
        anio: parsed.anio,
        mes: parsed.mes,
        mesCarpeta: parsed.mesCarpeta,
        semana: Number(n[1]),
        semanaCarpeta: sem.name,
        desde: rango.desde,
        hasta: rango.hasta,
        ruta: `${nombre}/${parsed.mesCarpeta}/${sem.name}`,
        carpetaId: sem.id,
        carpetaUrl: sem.webViewLink || `https://drive.google.com/drive/folders/${sem.id}`,
      });
    }
  }
  semanas.sort((a, b) => (a.desde < b.desde ? 1 : a.desde > b.desde ? -1 : 0));
  return semanas;
}

/** Manda a la papelera las carpetas de semana que existan. El mes y el cliente se quedan. */
export async function eliminarSemanasCampaña({ cliente, cortes, rootId }) {
  if (!rootId) throw new Error('Falta la carpeta general de Drive');
  const nombre = carpetaCliente(cliente);
  const drive = driveClient();
  const clienteFolder = await buscarCarpeta(drive, rootId, nombre);
  const eliminadas = [];
  if (!clienteFolder) return eliminadas;
  for (const corte of cortesUnicos(cortes)) {
    const mes = await buscarCarpeta(drive, clienteFolder.id, corte.mesCarpeta);
    if (!mes) continue;
    const semana = await buscarCarpeta(drive, mes.id, corte.semanaCarpeta);
    if (!semana) continue;
    await drive.files.update({
      fileId: semana.id,
      requestBody: { trashed: true },
      supportsAllDrives: true,
    });
    await esperarFuera(drive, mes.id, corte.semanaCarpeta, semana.id);
    eliminadas.push(corte.ruta || `${nombre}/${corte.mesCarpeta}/${corte.semanaCarpeta}`);
  }
  return eliminadas;
}

async function crearDesdeCortes(drive, rootId, nombre, cortes) {
  const cache = new Map();
  async function en(parentId, name) {
    const key = `${parentId}/${name}`;
    if (cache.has(key)) return cache.get(key);
    const folder = await asegurarCarpeta(drive, parentId, name);
    cache.set(key, folder);
    return folder;
  }
  const clienteFolder = await en(rootId, nombre);
  const creadas = [];
  for (const corte of cortesUnicos(cortes)) {
    const mes = await en(clienteFolder.id, corte.mesCarpeta);
    const semana = await en(mes.id, corte.semanaCarpeta);
    creadas.push({
      ...corte,
      ruta: corte.ruta || `${nombre}/${corte.mesCarpeta}/${corte.semanaCarpeta}`,
      carpetaId: semana.id,
      carpetaUrl: semana.webViewLink || `https://drive.google.com/drive/folders/${semana.id}`,
      existia: Boolean(semana.existia),
    });
  }
  return {
    cliente: nombre,
    clienteCarpetaId: clienteFolder.id,
    clienteCarpetaUrl:
      clienteFolder.webViewLink || `https://drive.google.com/drive/folders/${clienteFolder.id}`,
    cortes: creadas,
  };
}

/** Crea solo las semanas indicadas, después de haber eliminado las anteriores. */
export async function crearCarpetasDeCortes({ cliente, cortes, rootId }) {
  if (!rootId) throw new Error('Falta la carpeta general de Drive');
  const nombre = carpetaCliente(cliente);
  return crearDesdeCortes(driveClient(), rootId, nombre, cortes);
}

/** Crea, si faltan, CLIENTE / MES_AÑO / SEMANA_n bajo la carpeta general. */
export async function crearCarpetasCampaña({ cliente, desde, hasta, rootId }) {
  if (!rootId) throw new Error('Falta la carpeta general de Drive');
  const plan = planCarpetas(cliente, desde, hasta);
  const drive = driveClient();
  const cache = new Map();
  async function en(parentId, name) {
    const key = `${parentId}/${name}`;
    if (cache.has(key)) return cache.get(key);
    const folder = await asegurarCarpeta(drive, parentId, name);
    cache.set(key, folder);
    return folder;
  }
  const clienteFolder = await en(rootId, plan[0].cliente);
  const cortes = [];
  for (const corte of plan) {
    const mes = await en(clienteFolder.id, corte.mesCarpeta);
    const semana = await en(mes.id, corte.semanaCarpeta);
    cortes.push({
      ...corte,
      carpetaId: semana.id,
      carpetaUrl: semana.webViewLink || `https://drive.google.com/drive/folders/${semana.id}`,
      existia: Boolean(semana.existia),
    });
  }
  return {
    cliente: plan[0].cliente,
    clienteCarpetaId: clienteFolder.id,
    clienteCarpetaUrl:
      clienteFolder.webViewLink || `https://drive.google.com/drive/folders/${clienteFolder.id}`,
    cortes,
  };
}
