// Money and quantities are stored as integers to avoid floating-point errors:
//   money     -> paise          (100 paise = 1 rupee)
//   quantity  -> milli-litres   (1000 milli-litres = 1 litre)
//   rate      -> paise per litre

export function rupeesToPaise(rupees) {
  if (typeof rupees !== 'number' || !Number.isFinite(rupees)) return null;
  return Math.round(rupees * 100);
}

export function paiseToRupees(paise) {
  return paise / 100;
}

export function litresToMilliLitres(litres) {
  if (typeof litres !== 'number' || !Number.isFinite(litres)) return null;
  return Math.round(litres * 1000);
}

export function milliLitresToLitres(ml) {
  return ml / 1000;
}

/** Amount for a quantity at a rate, in paise. Rounds half-up to the nearest paise. */
export function amountPaiseFor(quantityMilliLitres, ratePaisePerLitre) {
  return Math.round((quantityMilliLitres * ratePaisePerLitre) / 1000);
}

export function formatRupees(paise) {
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const rem = abs % 100;
  return `${sign}₹${rupees.toLocaleString('en-IN')}.${String(rem).padStart(2, '0')}`;
}

export function formatLitres(milliLitres) {
  return `${(milliLitres / 1000).toLocaleString('en-IN', { maximumFractionDigits: 3 })} L`;
}
