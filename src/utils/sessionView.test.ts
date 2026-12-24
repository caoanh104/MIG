import assert from 'node:assert/strict';
import { allowedView, homeViewFor, isStaffSession } from './sessionView';

const staff = { accountKind: 'STAFF' as const };
const legacyStaff = {};
const customer = { accountKind: 'CUSTOMER' as const };

assert.equal(isStaffSession(null), false);
assert.equal(isStaffSession(staff), true);
assert.equal(isStaffSession(legacyStaff), true, 'hồ sơ cũ thiếu accountKind vẫn là nhân sự');
assert.equal(isStaffSession(customer), false);

assert.equal(homeViewFor(null), 'public_website');
assert.equal(homeViewFor(staff), 'internal_admin');
assert.equal(homeViewFor(customer), 'customer_portal');

assert.equal(allowedView(customer, 'internal_admin'), 'customer_portal', 'khách không vào khu quản trị');
assert.equal(allowedView(null, 'internal_admin'), 'public_website');
assert.equal(allowedView(staff, 'internal_admin'), 'internal_admin');
assert.equal(allowedView(customer, 'partner_portal'), 'partner_portal');
assert.equal(allowedView(null, 'customer_portal'), 'customer_portal');

console.log('sessionView.test OK');
