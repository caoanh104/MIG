import assert from 'node:assert/strict';
import {
  LEAD_CUSTOMER_MISSING_ERROR,
  LEAD_CUSTOMER_OTHER_EMPTY_ERROR,
  OTHER_LEAD_CUSTOMER_ID,
  customersForLeadSelect,
  leadEntityLabel,
  nextLeadCustomerId,
  resolveLeadCustomer
} from './leadCustomer';

const avic = {
  id: 'cust-avic',
  name: 'Công ty Cổ phần Năng lượng AVIC',
  entity: 'MIG',
  representative: 'Ban giám đốc AVIC',
  phone: '024.1111.1111'
};
const saoMoc = {
  id: 'cust-saomoc',
  name: 'Công ty Cổ phần Công nghệ và Ứng dụng Sao Mộc',
  entity: 'MIG',
  representative: '',
  phone: ''
};
const mvnOnly = {
  id: 'cust-mvn',
  name: 'Khách Meritronics',
  entity: 'MVN',
  representative: 'Nguyễn A',
  phone: '0902000000'
};
const directory = [avic, saoMoc, mvnOnly];

assert.deepEqual(
  customersForLeadSelect(directory, 'MIG').map((customer) => customer.id),
  ['cust-avic', 'cust-saomoc']
);
assert.deepEqual(
  customersForLeadSelect(directory, 'MVN').map((customer) => customer.id),
  ['cust-mvn']
);
assert.equal(customersForLeadSelect(directory, 'ALL').length, 3);
assert.equal(leadEntityLabel('MIG'), 'MIG JSC');
assert.equal(leadEntityLabel('MVN'), 'Meritronics Việt Nam');
assert.equal(leadEntityLabel('MSG'), 'Meritronics Sài Gòn');

const picked = resolveLeadCustomer({
  customers: directory,
  selectedEntity: 'MIG',
  leadCustomerId: 'cust-saomoc',
  leadCustomerNameOther: ''
});
assert.deepEqual(picked, {
  ok: true,
  customerId: 'cust-saomoc',
  customerName: saoMoc.name,
  contactPerson: '',
  phone: ''
});

const typed = resolveLeadCustomer({
  customers: directory,
  selectedEntity: 'MIG',
  leadCustomerId: OTHER_LEAD_CUSTOMER_ID,
  leadCustomerNameOther: '  Công ty chưa có hồ sơ  '
});
assert.deepEqual(typed, {
  ok: true,
  customerId: '',
  customerName: 'Công ty chưa có hồ sơ',
  contactPerson: '',
  phone: ''
});
assert.notEqual(typed.ok && typed.customerId, avic.id);

assert.deepEqual(
  resolveLeadCustomer({
    customers: directory,
    selectedEntity: 'MIG',
    leadCustomerId: OTHER_LEAD_CUSTOMER_ID,
    leadCustomerNameOther: '   '
  }),
  { ok: false, error: LEAD_CUSTOMER_OTHER_EMPTY_ERROR }
);

assert.deepEqual(
  resolveLeadCustomer({
    customers: directory,
    selectedEntity: 'MIG',
    leadCustomerId: '',
    leadCustomerNameOther: ''
  }),
  { ok: false, error: LEAD_CUSTOMER_MISSING_ERROR }
);

assert.deepEqual(
  resolveLeadCustomer({
    customers: directory,
    selectedEntity: 'MVN',
    leadCustomerId: 'cust-avic',
    leadCustomerNameOther: ''
  }),
  { ok: false, error: LEAD_CUSTOMER_MISSING_ERROR }
);

assert.deepEqual(
  resolveLeadCustomer({
    customers: directory,
    selectedEntity: 'MIG',
    leadCustomerId: 'cust-missing',
    leadCustomerNameOther: ''
  }),
  { ok: false, error: LEAD_CUSTOMER_MISSING_ERROR }
);

assert.equal(nextLeadCustomerId(directory, 'MVN', 'cust-avic'), '');
assert.equal(nextLeadCustomerId(directory, 'MIG', 'cust-avic'), 'cust-avic');
assert.equal(nextLeadCustomerId(directory, 'MVN', OTHER_LEAD_CUSTOMER_ID), OTHER_LEAD_CUSTOMER_ID);
assert.equal(nextLeadCustomerId(directory, 'MSG', ''), '');

console.log('leadCustomer.test.ts: all assertions passed');
