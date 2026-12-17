/** Zonas IANA disponibles en el navegador (o lista de respaldo). */
const FALLBACK_TIME_ZONES = [
  'Pacific/Honolulu',
  'America/Anchorage',
  'America/Los_Angeles',
  'America/Denver',
  'America/Chicago',
  'America/New_York',
  'America/Caracas',
  'America/La_Paz',
  'America/Lima',
  'America/Bogota',
  'America/Mexico_City',
  'America/Sao_Paulo',
  'America/Argentina/Buenos_Aires',
  'Atlantic/Azores',
  'Europe/London',
  'Europe/Madrid',
  'Europe/Berlin',
  'Europe/Moscow',
  'Africa/Cairo',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Bangkok',
  'Asia/Shanghai',
  'Asia/Tokyo',
  'Australia/Sydney',
  'Pacific/Auckland',
  'UTC',
];

/** Offsets GMT fijos (compatibles con perfiles antiguos GMT-5 / GMT-4). */
export const GMT_OFFSET_OPTIONS: { value: string; label: string }[] = (() => {
  const out: { value: string; label: string }[] = [];
  for (let h = -12; h <= 14; h += 1) {
    if (h === 0) {
      out.push({ value: 'GMT+0', label: 'GMT+0 (UTC)' });
      continue;
    }
    const sign = h > 0 ? '+' : '-';
    const abs = Math.abs(h);
    const value = `GMT${sign}${abs}`;
    out.push({ value, label: value });
  }
  return out;
})();

export function listIanaTimeZones(): string[] {
  try {
    const supported = (
      Intl as unknown as { supportedValuesOf?: (key: string) => string[] }
    ).supportedValuesOf?.('timeZone');
    if (Array.isArray(supported) && supported.length > 0) {
      return [...supported].sort((a, b) => a.localeCompare(b));
    }
  } catch {
    /* ignore */
  }
  return FALLBACK_TIME_ZONES;
}

export type TimeZoneOption = { value: string; label: string; group: 'gmt' | 'iana' };

export function listProfileTimeZoneOptions(): TimeZoneOption[] {
  const gmt = GMT_OFFSET_OPTIONS.map((o) => ({
    ...o,
    group: 'gmt' as const,
  }));
  const iana = listIanaTimeZones().map((tz) => ({
    value: tz,
    label: tz.replace(/_/g, ' '),
    group: 'iana' as const,
  }));
  return [...gmt, ...iana];
}

/** Prefijos de país comunes (más largos primero) para partir números E.164. */
const COUNTRY_CODES = [
  '998', '996', '995', '994', '993', '992', '977', '976', '975', '974', '973', '972', '971', '970',
  '968', '967', '966', '965', '964', '963', '962', '961', '960', '886', '880', '856', '855', '853',
  '852', '850', '692', '691', '690', '689', '688', '687', '686', '685', '683', '682', '681', '680',
  '679', '678', '677', '676', '675', '674', '673', '672', '670', '599', '598', '597', '596', '595',
  '594', '593', '592', '591', '590', '509', '508', '507', '506', '505', '504', '503', '502', '501',
  '423', '421', '420', '389', '387', '386', '385', '383', '382', '381', '380', '378', '377', '376',
  '375', '374', '373', '372', '371', '370', '359', '358', '357', '356', '355', '354', '353', '352',
  '351', '350', '299', '298', '297', '291', '290', '269', '268', '267', '266', '265', '264', '263',
  '262', '261', '260', '258', '257', '256', '255', '254', '253', '252', '251', '250', '249', '248',
  '246', '245', '244', '243', '242', '241', '240', '239', '238', '237', '236', '235', '234', '233',
  '232', '231', '230', '229', '228', '227', '226', '225', '224', '223', '222', '221', '220', '218',
  '216', '213', '212', '211', '98', '95', '94', '93', '92', '91', '90', '86', '84', '82', '81', '66',
  '65', '64', '63', '62', '61', '60', '58', '57', '56', '55', '54', '53', '52', '51', '49', '48', '47',
  '46', '45', '44', '43', '41', '40', '39', '36', '34', '33', '32', '31', '30', '27', '20', '7', '1',
];

export function splitWhatsAppNumber(full: string): { countryCode: string; national: string } {
  const digits = String(full ?? '').replace(/\D/g, '');
  if (!digits) return { countryCode: '51', national: '' };
  for (const cc of COUNTRY_CODES) {
    if (digits.startsWith(cc) && digits.length > cc.length + 5) {
      return { countryCode: cc, national: digits.slice(cc.length) };
    }
  }
  if (digits.length === 9 && digits.startsWith('9')) {
    return { countryCode: '51', national: digits };
  }
  return { countryCode: '51', national: digits };
}

export function joinWhatsAppNumber(countryCode: string, national: string): string {
  const cc = String(countryCode ?? '').replace(/\D/g, '') || '51';
  const local = String(national ?? '').replace(/\D/g, '');
  if (!local) return '';
  return `${cc}${local}`;
}
