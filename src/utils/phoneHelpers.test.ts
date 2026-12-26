import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidPhoneInput,
  isValidPinFormat,
  maskPhoneDisplay,
  normalizePhoneInput,
  toAsciiDigits,
  toBengaliDigits,
} from './phoneHelpers';

test('converts Bengali and ASCII digits accurately', () => {
  assert.equal(toAsciiDigits('০১৭১২-৩৪৫৬৭৮'), '01712-345678');
  assert.equal(toBengaliDigits('1234'), '১২৩৪');
  assert.equal(toBengaliDigits(42), '৪২');
});

test('normalizes and validates phone numbers including Bengali input', () => {
  assert.equal(normalizePhoneInput('+88 01712-345678'), '+8801712345678');
  assert.equal(normalizePhoneInput('০১৭১২৩৪৫৬৭৮'), '01712345678');
  assert.equal(normalizePhoneInput('abc+88+01712'), '+8801712');
  assert.equal(isValidPhoneInput('01712345678'), true);
  assert.equal(isValidPhoneInput('০১৭১২৩৪৫৬৭৮'), true);
  assert.equal(isValidPhoneInput('1234'), false);
  assert.equal(isValidPhoneInput(''), false);
});

test('validates 4-digit PIN format and masks phone display safely', () => {
  assert.equal(isValidPinFormat('1234'), true);
  assert.equal(isValidPinFormat('১২৩৪'), true);
  assert.equal(isValidPinFormat('123'), false);
  assert.equal(isValidPinFormat('12a4'), false);
  assert.equal(isValidPinFormat('12345'), false);

  assert.equal(maskPhoneDisplay('01712345678'), '0171••••678');
  assert.equal(maskPhoneDisplay('+8801712345678'), '+880••••678');
});
