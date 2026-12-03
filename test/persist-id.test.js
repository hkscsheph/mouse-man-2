import test from 'node:test';
import assert from 'node:assert/strict';
import { nextRegistrationOrder, registrationId, registrationOrder } from '../src/persist.js';

test('registration ids are yymmddhh plus a 3-digit order', () => {
  const date = new Date(2026, 11, 3, 11, 52, 7);
  assert.equal(registrationId(1, date), '26120311001');
  assert.equal(registrationId(7, date), '26120311007');
  assert.equal(registrationOrder('26120311007'), 7);
  assert.equal(registrationOrder('2611301546386d07cabf'), 0);
});

test('the next registration order follows the highest existing order', () => {
  assert.equal(nextRegistrationOrder([]), 1);
  assert.equal(nextRegistrationOrder(['26120310001', '26120311004', '2611301546386d07cabf']), 5);
});
