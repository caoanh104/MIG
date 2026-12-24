import assert from 'node:assert/strict';
import {
  contractStatusLabel,
  contractValueText,
  isUrgentPriority,
  portalContractValueText,
  portalDevices,
  ticketPriorityLabel,
  ticketStatusLabel,
  traceSerialFor
} from './portalView';

// Khách không còn thấy mã tiếng Anh.
assert.equal(ticketPriorityLabel('CRITICAL'), 'Khẩn cấp');
assert.equal(ticketPriorityLabel('HIGH'), 'Cao');
assert.equal(ticketPriorityLabel('MEDIUM'), 'Trung bình');
assert.equal(ticketPriorityLabel('LOW'), 'Thấp');
assert.equal(ticketPriorityLabel(undefined), '—');
assert.equal(isUrgentPriority('HIGH'), true);
assert.equal(isUrgentPriority('LOW'), false);

assert.equal(ticketStatusLabel({}), 'Đã tiếp nhận');
assert.equal(ticketStatusLabel({ step: 'PROCESSING', status: 'NEW' }), 'Đang xử lý');
assert.equal(ticketStatusLabel({ status: 'WAITING_PART_OR_CUSTOMER' }), 'Chờ linh kiện hoặc phản hồi');
assert.equal(ticketStatusLabel({ step: 'CLOSED' }), 'Đã đóng');
for (const code of ['NEW', 'RECEIVED', 'CLASSIFIED', 'QUOTED', 'PROCESSING', 'ASSIGNED', 'IN_PROGRESS', 'WAITING_PART_OR_CUSTOMER', 'COMPLETED', 'DELIVERED', 'RESOLVED', 'CLOSED', 'REOPENED']) {
  assert.notEqual(ticketStatusLabel({ status: code }), code, `trạng thái ${code} phải có nhãn tiếng Việt`);
}

assert.equal(contractStatusLabel('completed'), 'Đã hoàn thành');
assert.equal(contractStatusLabel('terminated'), 'Đã chấm dứt', 'trước đây hiện nhầm là Đang thực hiện');
assert.equal(contractStatusLabel('liquidated'), 'Đã thanh lý');
assert.equal(contractStatusLabel(undefined), 'Đang thực hiện');

assert.equal(contractValueText(1500000), `${(1500000).toLocaleString('vi-VN')} VNĐ`);
assert.equal(contractValueText(0), '0 VNĐ');
assert.equal(contractValueText(undefined), 'Chưa ghi giá trị', 'hợp đồng cũ thiếu giá trị: không vỡ cổng, không hiện 0 VNĐ');
assert.equal(contractValueText(null), 'Chưa ghi giá trị');
assert.equal(contractValueText('abc'), 'Chưa ghi giá trị');
// Hồ sơ cũ chỉ lưu totalValue: vẫn hiện đúng số đã ghi.
assert.equal(portalContractValueText({ totalValue: 2500000 }), `${(2500000).toLocaleString('vi-VN')} VNĐ`);
assert.equal(portalContractValueText({ value: 1000, totalValue: 2500000 }), `${(1000).toLocaleString('vi-VN')} VNĐ`);
assert.equal(portalContractValueText({ value: 0, totalValue: 2500000 }), '0 VNĐ');
assert.equal(portalContractValueText({}), 'Chưa ghi giá trị');

// Hợp đồng cũ thiếu trường: không ném lỗi.
assert.deepEqual(portalDevices([{ id: 'ct-0' }]), []);
assert.deepEqual(portalDevices([{ id: 'ct-1', acceptances: null }]), []);
assert.deepEqual(portalDevices([{ id: 'ct-2', acceptances: [{ id: 'a1', location: 'Hà Nội' }] }]), []);
assert.deepEqual(portalDevices([{ id: 'ct-3', acceptances: [{ id: 'a1', items: null }] }]), []);

const devices = portalDevices([
  {
    id: 'ct-4',
    period: '01/2026 - 12/2026',
    acceptances: [
      { id: 'a1', location: 'Kho Hà Nội', items: [{ id: 'i1', name: 'Bộ định vị', serialRange: 'MIG-1 → MIG-10' }] },
      { id: 'a2', location: '', items: [{ id: 'i1', name: '', serialRange: 'MIG-1 → MIG-10' }] }
    ]
  }
]);
assert.equal(devices.length, 2);
assert.equal(devices[0].warrantyExpireDate, '12/2026');
assert.equal(devices[0].installationSite, 'Kho Hà Nội');
assert.equal(devices[1].productName, 'Thiết bị');
assert.equal(devices[1].installationSite, 'Theo biên bản bàn giao');
assert.notEqual(devices[0].key, devices[1].key, 'hai đợt bàn giao cùng dải serial vẫn có khóa riêng');

// Dòng thiết bị là cả dải serial: tra theo serial đầu dải, không gửi nguyên dải.
assert.equal(traceSerialFor('MIG-1 → MIG-10'), 'MIG-1');
assert.equal(traceSerialFor('DX1-2611-0001 -> DX1-2611-0300'), 'DX1-2611-0001');
assert.equal(traceSerialFor('MIG-0001 đến MIG-0500'), 'MIG-0001');
assert.equal(traceSerialFor('  MIG-C8I-2025-0892 '), 'MIG-C8I-2025-0892');
assert.equal(traceSerialFor(undefined), '');

console.log('portalView.test OK');
