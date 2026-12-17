import type { TranslateVars } from '../../i18n/types';
import { getHistorialFieldDef } from './catalog';

type TFn = (key: string, vars?: TranslateVars) => string;

/** Label localizado del catálogo; si no hay clave i18n, usa el label del catálogo. */
export function historialFieldLabel(key: string, t: TFn): string {
  const i18nKey = `historial.fields.${key}`;
  const translated = t(i18nKey);
  if (translated !== i18nKey) return translated;
  return getHistorialFieldDef(key)?.label ?? key;
}

export function historialPresetLabel(
  preset: string,
  t: TFn
): string {
  if (preset === 'CUSTOM') return t('historial.presetCustom');
  const i18nKey = `historial.presets.${preset}`;
  const translated = t(i18nKey);
  if (translated !== i18nKey) return translated;
  return preset;
}
