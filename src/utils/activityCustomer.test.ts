import assert from 'node:assert/strict';
import {
  ACTIVITY_CUSTOMER_REQUIRED_TOAST,
  activityStatus,
  emptyEntityCustomerNote,
  operatingEntityLabel,
  pickActivityCustomer
} from './activityCustomer';

const mig = { id: 'cust-avic', name: 'AVIC', entity: 'MIG' };
const mvn = { id: 'cust-mvn', name: 'Khách MVN', entity: 'MVN' };
const list = [mig, mvn];

assert.equal(pickActivityCustomer(list, ''), null);
assert.equal(pickActivityCustomer(list, '   '), null);
assert.equal(pickActivityCustomer(list, 'cust-khong-co'), null);
assert.equal(pickActivityCustomer([], 'cust-avic'), null);
assert.equal(pickActivityCustomer(list, 'cust-mvn'), mvn);
assert.equal(pickActivityCustomer([mvn], 'cust-avic'), null);

assert.equal(operatingEntityLabel('MIG'), 'MIG JSC');
assert.equal(operatingEntityLabel('MVN'), 'Meritronics Việt Nam');
assert.equal(operatingEntityLabel('MSG'), 'Meritronics Sài Gòn');
assert.equal(operatingEntityLabel('ALL'), 'Toàn Tập Đoàn (ALL)');

const note = emptyEntityCustomerNote('MVN');
assert.match(note, /Pháp nhân Meritronics Việt Nam chưa có hồ sơ khách hàng nào/);
assert.match(note, /1\. Khách Hàng & Khách Tiềm Năng/);
assert.match(note, /góc trên màn hình/);
assert.equal(
  ACTIVITY_CUSTOMER_REQUIRED_TOAST,
  'Chọn khách hàng / đơn vị làm việc trước khi lưu.'
);

// Lịch đã qua ngày mà chưa báo cáo thì đếm là quá hạn.
assert.equal(activityStatus({ status: 'PLANNED', scheduledAt: '1/1/2027 09:30' }, '2027-01-02'), 'OVERDUE');
assert.equal(activityStatus({ status: 'PLANNED', scheduledAt: '2/1/2027 09:30' }, '2027-01-02'), 'PLANNED');
assert.equal(activityStatus({ status: 'PLANNED', dueDate: '2026-12-30 09:00' }, '2027-01-02'), 'OVERDUE');
assert.equal(activityStatus({ status: 'DONE', scheduledAt: '1/1/2026' }, '2027-01-02'), 'DONE');
assert.equal(activityStatus({ status: 'PLANNED' }, '2027-01-02'), 'PLANNED', 'bản cũ không có ngày');
