/**
 * Pure phone number and Bengali digit helpers shared by LoginScreen,
 * Settings, and unit tests. No secrets or hardcoded PINs belong here.
 */

const BENGALI_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
const DIGIT_MAP_BN_TO_EN: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

export function toAsciiDigits(input: string): string {
  return input.replace(/[০-৯]/g, (ch) => DIGIT_MAP_BN_TO_EN[ch] ?? ch);
}

export function toBengaliDigits(input: string | number): string {
  return String(input).replace(/\d/g, (d) => BENGALI_DIGITS[Number(d)] ?? d);
}

export function normalizePhoneInput(input: string): string {
  const ascii = toAsciiDigits(input);
  return ascii.replace(/[^\d+]/g, '').replace(/(?!^)\+/g, '').slice(0, 18);
}

export function isValidPhoneInput(input: string): boolean {
  const digits = normalizePhoneInput(input).replace(/\D/g, '');
  return digits.length >= 6 && digits.length <= 15;
}

export const MIN_PIN_LENGTH = 4;
export const MAX_PIN_LENGTH = 64;

export function isValidPinFormat(pin: string, length = 4): boolean {
  const clean = toAsciiDigits(pin).trim();
  const re = new RegExp(`^\\d{${length}}$`);
  return re.test(clean);
}

export function isValidPinOrPassphrase(value: string): boolean {
  const clean = toAsciiDigits(value).trim();
  return clean.length >= MIN_PIN_LENGTH && clean.length <= MAX_PIN_LENGTH;
}

export function maskPhoneDisplay(phone: string): string {
  const clean = normalizePhoneInput(phone);
  if (clean.length <= 4) return clean;
  const head = clean.slice(0, Math.min(4, clean.length - 3));
  const tail = clean.slice(-3);
  return `${head}••••${tail}`;
}
