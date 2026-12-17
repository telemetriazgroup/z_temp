/**
 * Deja el teléfono en dígitos E.164.
 * Si viene un móvil peruano de 9 dígitos (sin código país), antepone 51 por defecto.
 * Otros países deben enviar el código país completo (ej. 1…, 34…, 52…).
 */
export function normalizarTelefono(value) {
  let digits = String(value ?? '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 9 && digits.startsWith('9')) digits = `51${digits}`;
  return digits;
}

/** Valida longitud E.164 típica (código país + nacional). */
export function assertTelefonoWhatsapp(value) {
  const n = normalizarTelefono(value);
  if (!n) return n;
  if (n.length < 10 || n.length > 15) {
    throw new Error(
      'El número de WhatsApp debe incluir código de país (ej. 51987654321 o 15551234567)'
    );
  }
  return n;
}

export function jidDeTelefono(telefono) {
  const n = normalizarTelefono(telefono);
  if (!n) return null;
  return `${n}@c.us`;
}

export function telefonoDeJid(jid) {
  const raw = String(jid ?? '').split('@')[0].replace(/\D/g, '');
  return normalizarTelefono(raw);
}
