import assert from 'node:assert/strict';
import { normalizeEmail, viewerEmailsFromSources, viewerEmailsForCustomer } from './portalAccess';

assert.equal(normalizeEmail('  CUSTOMER@EXAMPLE.COM  '), 'customer@example.com');
assert.equal(normalizeEmail(undefined), '');
assert.equal(normalizeEmail(123), '');
assert.deepEqual(
  viewerEmailsFromSources(
    ['  A@Example.COM', 'a@example.com', null, 'invalid'],
    ['B@example.com', ' b@example.com ', '']
  ),
  ['a@example.com', 'b@example.com']
);
assert.deepEqual(
  viewerEmailsForCustomer({
    email: ' Owner@Example.COM ',
    contacts: [{ email: 'buyer@example.com' }, { email: 'OWNER@example.com' }]
  }),
  ['owner@example.com', 'buyer@example.com']
);
assert.deepEqual(viewerEmailsForCustomer(undefined), []);

console.log('portalAccess.test.ts: all assertions passed');
