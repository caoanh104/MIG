import assert from 'node:assert/strict';
import {
  addIssue,
  applyStageUpdate,
  buildShipment,
  canWriteShipments,
  closeIssue,
  countByStage,
  isLate,
  newShipmentIssue,
  openIssues,
  shipmentCode,
  stageUpdateIssue,
  stagesFor
} from './shipments';

const now = '2026-11-30T05:00:00.000Z';
const fixed = () => 0.5;

// Mã lô và lô mới
assert.match(shipmentCode('NHAP', now, fixed), /^NK-2026-[0-9A-Z]{6}$/);
assert.match(shipmentCode('XUAT', now, fixed), /^XK-2026-/);
assert.equal(newShipmentIssue({ direction: 'NHAP', entity: 'MVN', title: '', partner: 'Digikey' }), 'Nhập mô tả hàng hóa.');
assert.equal(newShipmentIssue({ direction: 'XUAT', entity: 'MIG', title: 'PCBA', partner: '' }), 'Nhập tên khách hàng.');

const s = buildShipment({ direction: 'NHAP', entity: 'MVN', title: 'IC STM32', partner: 'Digikey', mode: 'EXPRESS', eta: '2026-12-05' }, 'Lục Thị Trang', 'u1', now, fixed);
assert.equal(s.stage, 'CHO_SHIP');
assert.equal(s.owner, 'Lục Thị Trang');
assert.equal(s.log.length, 1);
assert.equal(s.id, `shp-${s.code.toLowerCase()}`);
assert.deepEqual(stagesFor('XUAT')[0], 'CHUAN_BI');

// Điều kiện từng bước
assert.equal(stageUpdateIssue(s, { stage: 'DA_SHIP' }), 'Lô đã ship phải có số bill (AWB hoặc B/L).');
assert.equal(stageUpdateIssue(s, { stage: 'DA_SHIP', billNo: '1234567890' }), '');
assert.equal(stageUpdateIssue(s, { stage: 'DA_GIAO_HANG' }), 'Bước không hợp lệ với loại lô hàng này.');
assert.equal(stageUpdateIssue({ ...s, billNo: 'X' }, { stage: 'DA_MO_TK' }), 'Đã mở tờ khai thì nhập số tờ khai.');
assert.equal(stageUpdateIssue({ ...s, billNo: 'X', declarationNo: '1060' }, { stage: 'DA_GIAO_KHO' }), 'Giao kho thì ghi kho nhận hàng.');
assert.equal(stageUpdateIssue(s, { stage: 'CHO_SHIP' }), 'Cùng bước cũ thì ghi vị trí mới hoặc ghi chú.');
assert.equal(stageUpdateIssue(s, { stage: 'CHO_SHIP', note: 'NCC báo ship thứ 6' }), '');

// Cập nhật: giữ trường cũ, nối nhật ký
const shipped = applyStageUpdate(s, { stage: 'DA_SHIP', billNo: '1234567890', location: 'Memphis, US' }, 'Đào Thị Linh', '2026-12-01T01:00:00Z');
assert.equal(shipped.billNo, '1234567890');
assert.equal(shipped.currentLocation, 'Memphis, US');
assert.equal(shipped.log.length, 2);
assert.equal(shipped.log[1].by, 'Đào Thị Linh');
const moving = applyStageUpdate(shipped, { stage: 'DANG_VAN_CHUYEN', location: 'Hong Kong' }, 'Đào Thị Linh', '2026-12-02T01:00:00Z');
assert.equal(moving.billNo, '1234567890', 'không mất số bill khi bước sau bỏ trống');
const declared = applyStageUpdate(moving, { stage: 'DA_MO_TK', declarationNo: '106123456789', taxVnd: '12.500.000' }, 'Lê Thanh Huyền', '2026-12-03T01:00:00Z');
assert.equal(declared.taxVnd, 12500000);
assert.equal(applyStageUpdate(declared, { stage: 'DA_THONG_QUAN' }, 'x', now).taxVnd, 12500000, 'thuế giữ nguyên khi không nhập lại');

// Vấn đề phát sinh
const withIssue = addIssue(moving, 'Thiếu C/O bản gốc', 'Đào Thị Linh', 'Lục Thị Trang', now, fixed);
assert.equal(openIssues(withIssue), 1);
assert.equal(addIssue(moving, '   ', '', 'x', now), moving, 'bỏ qua vấn đề rỗng');
const closed = closeIssue(withIssue, withIssue.issues[0].id, now);
assert.equal(openIssues(closed), 0);
assert.equal(closed.issues[0].closedAt, now);

// Trễ ETA
assert.equal(isLate({ direction: 'NHAP', stage: 'DANG_VAN_CHUYEN', eta: '2026-11-20' }, '2026-11-30'), true);
assert.equal(isLate({ direction: 'NHAP', stage: 'DA_VE_VN', eta: '2026-11-20' }, '2026-11-30'), false);
assert.equal(isLate({ direction: 'NHAP', stage: 'CHO_SHIP', eta: '' }, '2026-11-30'), false);
assert.equal(isLate({ direction: 'XUAT', stage: 'DA_MO_TK', eta: '2026-11-01' }, '2026-11-30'), true);

assert.deepEqual(countByStage([{ stage: 'DA_SHIP' }, { stage: 'DA_SHIP' }, { stage: 'DA_VE_VN' }]), { DA_SHIP: 2, DA_VE_VN: 1 });

// Quyền nhập
assert.equal(canWriteShipments({ departmentCode: 'PHONG_MUA_HANG_KHO', status: 'ACTIVE' }), true);
assert.equal(canWriteShipments({ departmentCode: 'PHONG_TAI_CHINH_KE_TOAN', status: 'ACTIVE' }), false);
assert.equal(canWriteShipments({ departmentCode: 'PHONG_MUA_HANG_KHO', status: 'LOCKED' }), false);
assert.equal(canWriteShipments({ role: 'SUPREME_ADMIN' }), true);

console.log('shipments: OK');
