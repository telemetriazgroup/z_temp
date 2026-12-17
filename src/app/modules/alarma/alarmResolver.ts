import type { DispositivoUltimoEstado } from '../../types';
import type { AlarmCatalogEntry } from './types';
import { getAlarmCatalogByCode, getAlarmCatalogById } from './alarmCatalogRepository';
import { isActiveAlarmCode } from './deviceAlarmRepository';
import { extractActiveAlarmCodes } from './alarmSlots';

export function resolveAlarmCatalogForCode(
  code: number | null | undefined,
  model = 'MP4000'
): AlarmCatalogEntry | null {
  if (!isActiveAlarmCode(code)) return null;
  return getAlarmCatalogByCode(code, model) ?? null;
}

export function resolveAlarmCatalogForDevice(
  dispositivo: DispositivoUltimoEstado,
  model = 'MP4000'
): AlarmCatalogEntry | null {
  const slots = extractActiveAlarmCodes(dispositivo.ultimo_dato);
  for (const { code } of slots) {
    const cat = getAlarmCatalogByCode(code, model);
    if (cat) return cat;
  }
  const first = slots[0];
  if (first) return getAlarmCatalogByCode(first.code, model) ?? null;
  return resolveAlarmCatalogForCode(dispositivo.ultimo_dato?.numero_alarma, model);
}

function resolveEntry(
  catalogId: string | null,
  alarmCode: number,
  model = 'MP4000'
): AlarmCatalogEntry | undefined {
  if (catalogId) {
    const byId = getAlarmCatalogById(catalogId);
    if (byId) return byId;
  }
  return getAlarmCatalogByCode(alarmCode, model);
}

export type AlarmLocale = 'es' | 'en';

function alarmCodeFallback(alarmCode: number, locale: AlarmLocale): string {
  return locale === 'en' ? `Alarm code ${alarmCode}` : `Alarma código ${alarmCode}`;
}

/** Título técnico (admin/superadmin / documentación). */
export function resolveAlarmTitle(
  catalogId: string | null,
  alarmCode: number,
  model = 'MP4000',
  locale: AlarmLocale = 'es'
): string {
  const entry = resolveEntry(catalogId, alarmCode, model);
  if (entry) {
    if (locale === 'en') {
      const en = entry.titleEn?.trim();
      if (en) return en;
    }
    return entry.titleEs || alarmCodeFallback(alarmCode, locale);
  }
  return alarmCodeFallback(alarmCode, locale);
}

/**
 * Texto mostrado al usuario estándar: `mensajeUsuario`.
 * En EN prioriza título técnico EN si el mensaje local sigue en ES (seed).
 * Si está vacío, cae a título técnico.
 */
export function resolveAlarmMensajeUsuario(
  catalogId: string | null,
  alarmCode: number,
  model = 'MP4000',
  locale: AlarmLocale = 'es'
): string {
  const entry = resolveEntry(catalogId, alarmCode, model);
  if (entry) {
    if (locale === 'en') {
      const en = entry.titleEn?.trim();
      if (en) return en;
    }
    const msg = entry.mensajeUsuario?.trim();
    if (msg) return msg;
    return entry.titleEs || alarmCodeFallback(alarmCode, locale);
  }
  return alarmCodeFallback(alarmCode, locale);
}

/** Etiqueta según rol: usuario → mensaje simple; admin/super → título técnico. */
export function resolveAlarmDisplayLabel(
  catalogId: string | null,
  alarmCode: number,
  opts?: { technical?: boolean; model?: string; locale?: AlarmLocale }
): string {
  const model = opts?.model ?? 'MP4000';
  const locale = opts?.locale ?? 'es';
  if (opts?.technical) return resolveAlarmTitle(catalogId, alarmCode, model, locale);
  return resolveAlarmMensajeUsuario(catalogId, alarmCode, model, locale);
}

export function formatAlarmCodeLabel(
  code: number | null | undefined,
  locale: AlarmLocale = 'es'
): string {
  if (!isActiveAlarmCode(code)) {
    return locale === 'en' ? 'No active alarm' : 'Sin alarma activa';
  }
  return locale === 'en' ? `Code ${code}` : `Código ${code}`;
}
