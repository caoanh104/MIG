import assert from 'node:assert/strict';
import {
  addIssue,
  amount,
  applyCommercialUpdate,
  applyOriginUpdate,
  applyStageUpdate,
  buildShipment,
  canWriteShipments,
  closeIssue,
  commercialUpdateIssue,
  countByStage,
  customsOpenDisplay,
  isLate,
  isPaymentOverdue,
  newShipmentIssue,
  normalizeCommercial,
  openIssues,
  originUpdateIssue,
  readShipment,
  shipmentCode,
  shipmentCsvHeaders,
  shipmentCsvValues,
  stageUpdateIssue,
  stagesFor,
  suggestDueDate,
  suggestPaidDate,
  usedShipmentProjects,
  type OriginInput,
  type Shipment,
  type ShipmentLogEntry,
  type ShipmentMode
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
assert.equal(s.taxVnd, 0);
assert.equal(s.vatNkVnd, 0);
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
const declared = applyStageUpdate(moving, { stage: 'DA_MO_TK', declarationNo: '106123456789', taxVnd: '12.500.000', vatNkVnd: '2.000.000' }, 'Lê Thanh Huyền', '2026-12-03T01:00:00Z');
assert.equal(declared.taxVnd, 12500000);
assert.equal(declared.vatNkVnd, 2000000);
const keptTax = applyStageUpdate(declared, { stage: 'DA_THONG_QUAN' }, 'x', now);
assert.equal(keptTax.taxVnd, 12500000, 'thuế giữ nguyên khi không nhập lại');
assert.equal(keptTax.vatNkVnd, 2000000, 'VAT giữ nguyên khi không nhập lại');
const onlyVat = applyStageUpdate(declared, { stage: 'DA_THONG_QUAN', vatNkVnd: '3.000.000' }, 'x', now);
assert.equal(onlyVat.vatNkVnd, 3000000);
assert.equal(onlyVat.taxVnd, 12500000, 'chỉ nhập VAT không đổi thuế NK');
const onlyTax = applyStageUpdate(declared, { stage: 'DA_THONG_QUAN', taxVnd: '13.000.000' }, 'x', now);
assert.equal(onlyTax.taxVnd, 13000000);
assert.equal(onlyTax.vatNkVnd, 2000000, 'chỉ nhập thuế NK không đổi VAT');
assert.equal(applyStageUpdate(declared, { stage: 'DA_THONG_QUAN', vatNkVnd: '' }, 'x', now).vatNkVnd, 2000000, 'ô VAT trống thì giữ số cũ');
assert.equal(applyStageUpdate(declared, { stage: 'DA_THONG_QUAN' }, 'x', now).vatNkVnd, 2000000, 'bỏ khóa VAT thì giữ số cũ');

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

// Mặc định thương mại khi tạo lô
assert.equal(s.project, '');
assert.equal(s.goodsValue, 0);
assert.equal(s.goodsCurrency, 'USD');
assert.equal(s.incoterm, '');
assert.equal(s.incotermPlace, '');
assert.equal(s.paymentStatus, 'CHUA_TT');
assert.equal(s.paymentTermDays, 0);
assert.equal(s.depositAmount, 0);
assert.equal(s.paymentNote, '');
assert.equal(s.paymentDueDate, '');
assert.equal(s.paidDate, '');
assert.equal(s.customsOpenDate, '');
assert.equal(s.warehouse, '');
const created = buildShipment({
  direction: 'NHAP', entity: 'MIG', title: 'Đèn pha', partner: 'Sunhouse',
  project: 'Đèn LED', goodsValue: '1,250.50', goodsCurrency: 'USD', incoterm: 'FOB', incotermPlace: 'Shenzhen', warehouse: 'Kho Sunhouse'
}, 'Lục Thị Trang', 'u1', now, fixed);
assert.equal(created.project, 'Đèn LED');
assert.equal(created.goodsValue, 1250.5);
assert.equal(created.incoterm, 'FOB');
assert.equal(created.incotermPlace, 'Shenzhen');
assert.equal(created.warehouse, 'Kho Sunhouse');
assert.equal(stageUpdateIssue(created, { stage: 'DA_GIAO_KHO', billNo: 'B', declarationNo: 'TK' }), '', 'kho đã chọn lúc tạo thì giao kho không phải nhập lại');

// Giá trị có phần lẻ, không đi qua hàm tiền VND
assert.equal(amount('12,500.50'), 12500.5);
assert.equal(amount('12.500,50'), 12500.5);
assert.equal(amount('12.50'), 12.5);
assert.equal(amount(0), 0);
assert.equal(amount(''), 0);
assert.equal(amount(undefined), 0);
assert.equal(amount(-3), 0);
assert.equal(normalizeCommercial({ goodsValue: '12.500,50', depositAmount: '1.000,25' }).depositAmount, 1000.25);

// Enum và ngày sai bị đưa về mặc định; số ngày kẹp trong 0–365
const dirty = normalizeCommercial({
  goodsCurrency: 'GBP', incoterm: 'FOBB', paymentStatus: 'PAID',
  paymentDueDate: '01/12/2026', paidDate: '2026/12/01', customsOpenDate: 'nope',
  paymentTermDays: 'không', project: ` ${'A'.repeat(200)} `, paymentNote: 'x'.repeat(400)
});
assert.equal(dirty.goodsCurrency, 'USD');
assert.equal(dirty.incoterm, '');
assert.equal(dirty.paymentStatus, 'CHUA_TT');
assert.equal(dirty.paymentDueDate, '');
assert.equal(dirty.paidDate, '');
assert.equal(dirty.customsOpenDate, '');
assert.equal(dirty.paymentTermDays, 0);
assert.equal(dirty.project.length, 120);
assert.equal(dirty.paymentNote.length, 300);
assert.equal(normalizeCommercial({ paymentTermDays: 400, goodsCurrency: 'EUR', incoterm: 'CIF', paymentStatus: 'DA_COC' }).paymentTermDays, 365);
assert.equal(normalizeCommercial({ paymentTermDays: 400 }).goodsCurrency, 'USD');
assert.equal(normalizeCommercial({ goodsCurrency: 'VND', paymentStatus: 'DA_TT' }).paymentStatus, 'DA_TT');

// Quá hạn thanh toán
assert.equal(isPaymentOverdue({ paymentDueDate: '2026-11-29', paymentStatus: 'CHUA_TT' }, '2026-11-30'), true);
assert.equal(isPaymentOverdue({ paymentDueDate: '2026-11-29', paymentStatus: 'TT_MOT_PHAN' }, '2026-11-30'), true);
assert.equal(isPaymentOverdue({ paymentDueDate: '2026-11-30', paymentStatus: 'DA_COC' }, '2026-11-30'), false, 'đúng hạn hôm nay thì chưa quá hạn');
assert.equal(isPaymentOverdue({ paymentDueDate: '2026-11-01', paymentStatus: 'DA_TT' }, '2026-11-30'), false);
assert.equal(isPaymentOverdue({ paymentDueDate: '', paymentStatus: 'CHUA_TT' }, '2026-11-30'), false);
assert.equal(isPaymentOverdue({ paymentDueDate: '2026-11-01' }, '2026-11-30'), true, 'lô cũ thiếu trạng thái coi như chưa thanh toán');
assert.equal(suggestDueDate('2026-12-01', 30), '2026-12-31');
assert.equal(suggestDueDate('2026-01-31', 1), '2026-02-01');
assert.equal(suggestDueDate('', 10), '');
assert.equal(suggestDueDate('2026-02-31', 1), '');
assert.equal(suggestDueDate('2026-12-01', 400), '');
assert.equal(suggestPaidDate('DA_TT', '', '2026-12-04T08:00:00.000Z'), '2026-12-04');
assert.equal(suggestPaidDate('DA_TT', '2026-12-01', '2026-12-04'), '2026-12-01');
assert.equal(suggestPaidDate('DA_COC', '', '2026-12-04'), '');

// Tự điền ngày mở tờ khai khi sang bước đã mở tờ khai, và không ghi đè ngày đã có
const opened = applyStageUpdate(
  { ...s, billNo: 'BILL', declarationNo: 'TK-1' },
  { stage: 'DA_MO_TK' },
  'Lục Thị Trang',
  '2026-12-04T08:30:00.000Z'
);
assert.equal(opened.customsOpenDate, '2026-12-04');
assert.equal(opened.goodsValue, 0, 'bước tờ khai không làm mất giá trị lô');
const kept = applyStageUpdate(opened, { stage: 'DA_MO_TK', note: 'bổ sung chứng từ' }, 'Lục Thị Trang', '2026-12-05T01:00:00.000Z');
assert.equal(kept.customsOpenDate, '2026-12-04');
const cleared = applyStageUpdate({ ...opened, stage: 'DA_THONG_QUAN', customsOpenDate: '2026-12-04' }, { stage: 'DA_THONG_QUAN', note: 'đã nộp thuế' }, 'x', '2026-12-06T01:00:00.000Z');
assert.equal(cleared.customsOpenDate, '2026-12-04');

// Lô cũ thiếu trường mới vẫn đọc, lưu, và ngày mở tờ khai chỉ hiện theo nhật ký
const legacy = {
  id: 'shp-nk-2026-old001',
  kind: 'SHIPMENT' as const,
  code: 'NK-2026-OLD001',
  direction: 'NHAP' as const,
  entity: 'MIG' as const,
  title: 'Linh kiện cũ',
  partner: 'Digikey',
  poRefs: 'PO-9',
  carrier: 'DHL',
  mode: 'EXPRESS' as const,
  billNo: 'BILL-OLD',
  etd: '2026-11-01',
  eta: '2026-11-18',
  stage: 'DA_VE_VN' as const,
  currentLocation: 'Nội Bài',
  declarationNo: '1060',
  taxVnd: 1000,
  freightVnd: 0,
  otherCostVnd: 0,
  warehouse: 'Kho tạm',
  owner: 'Lục Thị Trang',
  docs: { invoice: true, packingList: false, bill: true, co: false, other: false },
  issues: [],
  log: [{ at: '2026-11-20T02:15:00.000Z', stage: 'DA_MO_TK' as const, location: 'Hải quan', note: 'đã mở', by: 'Lục Thị Trang' }],
  createdBy: 'Lục Thị Trang',
  createdByUid: 'u1',
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-20T02:15:00.000Z',
  extraNote: 'giữ khóa lạ'
};
assert.equal('project' in legacy, false);
const loaded = readShipment(legacy);
assert.equal(loaded.title, 'Linh kiện cũ');
assert.equal(loaded.billNo, 'BILL-OLD');
assert.equal(loaded.taxVnd, 1000, 'không tự tách thuế NK đã lưu');
assert.equal(loaded.vatNkVnd, 0);
assert.equal(loaded.warehouse, 'Kho tạm');
assert.equal(loaded.project, '');
assert.equal(loaded.goodsValue, 0);
assert.equal(loaded.goodsCurrency, 'USD');
assert.equal(loaded.paymentStatus, 'CHUA_TT');
assert.equal(loaded.customsOpenDate, '', 'không tự ghi ngày mở tờ khai khi chỉ đọc');
assert.equal(customsOpenDisplay(loaded), '2026-11-20');
assert.equal((loaded as typeof loaded & { extraNote?: string }).extraNote, 'giữ khóa lạ');
const legacyStage = applyStageUpdate(legacy as unknown as Shipment, { stage: 'DA_VE_VN', note: 'còn ở sân bay' }, 'Lục Thị Trang', now);
assert.equal(legacyStage.billNo, 'BILL-OLD');
assert.equal(legacyStage.warehouse, 'Kho tạm');
assert.equal(legacyStage.title, 'Linh kiện cũ');
assert.equal(Object.hasOwn(legacyStage, 'goodsValue'), false, 'cập nhật bước không bịa giá trị lô');
assert.equal(legacyStage.customsOpenDate, '');
assert.equal(JSON.parse(JSON.stringify(legacyStage)).title, 'Linh kiện cũ');
const legacyOpened = applyStageUpdate(legacy as unknown as Shipment, { stage: 'DA_MO_TK', declarationNo: '1060' }, 'Lục Thị Trang', '2026-12-01T03:00:00.000Z');
assert.equal(legacyOpened.customsOpenDate, '2026-12-01');
const commercial = applyCommercialUpdate(loaded, { project: 'BRD', goodsValue: '12,500.50', goodsCurrency: 'EUR', paymentStatus: 'DA_COC', depositAmount: '1000.5' }, 'Lục Thị Trang', now);
assert.equal(commercial.project, 'BRD');
assert.equal(commercial.goodsValue, 12500.5);
assert.equal(commercial.goodsCurrency, 'EUR');
assert.equal(commercial.depositAmount, 1000.5);
assert.equal(commercial.paymentStatus, 'DA_COC');
assert.equal(commercial.stage, 'DA_VE_VN');
assert.equal(commercial.billNo, 'BILL-OLD');
assert.equal(commercial.log.at(-1)?.note, 'Cập nhật thông tin thương mại/thanh toán');
assert.equal(commercial.log.at(-1)?.stage, 'DA_VE_VN');
assert.equal(commercial.log[0].note, 'đã mở');
assert.equal(commercial.taxVnd, 1000);
assert.equal(commercial.vatNkVnd, 0, 'cập nhật thương mại không đổi VAT');
const withVat = readShipment({ ...legacy, vatNkVnd: 250000 });
assert.equal(withVat.taxVnd, 1000);
assert.equal(withVat.vatNkVnd, 250000);
const commercialKeepsVat = applyCommercialUpdate(withVat, { project: 'SS' }, 'Lục Thị Trang', now);
assert.equal(commercialKeepsVat.vatNkVnd, 250000);
assert.equal(commercialKeepsVat.taxVnd, 1000);
const roundTrip = readShipment(JSON.parse(JSON.stringify(commercial)));
assert.equal(roundTrip.goodsValue, 12500.5);
assert.equal(roundTrip.project, 'BRD');
assert.equal(commercialUpdateIssue({ ...commercial, stage: 'DA_GIAO_KHO', warehouse: 'Kho Sunhouse' }, { warehouse: '' }), 'Giao kho thì ghi kho nhận hàng.');
assert.equal(commercialUpdateIssue(commercial, { project: 'SS' }), '', 'chưa giao kho thì được để trống kho');

// CSV giữ cột cũ, thêm cột thương mại
const headers = shipmentCsvHeaders('NHAP');
assert.equal(headers.length, 29);
assert.deepEqual(headers.slice(0, 18), [
  'Mã lô', 'Pháp nhân', 'Hàng hóa', 'Nhà cung cấp', 'Số PO', 'Hãng vận chuyển', 'Số bill', 'ETD', 'ETA', 'Bước', 'Vị trí', 'Số tờ khai', 'Thuế NK (đ)', 'Thuế VAT NK (đ)', 'Cước (đ)', 'Kho nhận', 'Vấn đề mở', 'Phụ trách'
]);
assert.deepEqual(headers.slice(18), ['Dự án', 'Giá trị', 'Tiền tệ', 'Incoterm', 'Địa điểm giao', 'Tình trạng TT', 'TT sau (ngày)', 'Đã cọc', 'Hạn TT', 'Ngày TT', 'Ngày mở TKHQ']);
assert.equal(shipmentCsvHeaders('XUAT')[3], 'Khách hàng');
const csv = shipmentCsvValues(legacy as unknown as Shipment);
assert.equal(csv.length, headers.length);
assert.equal(csv[0], 'NK-2026-OLD001');
assert.equal(csv[2], 'Linh kiện cũ');
assert.equal(csv[12], 1000);
assert.equal(csv[13], 0);
assert.equal(csv[15], 'Kho tạm');
assert.equal(csv[18], '');
assert.equal(csv[19], 0);
assert.equal(csv[20], 'USD');
assert.equal(csv[23], 'Chưa thanh toán');
assert.equal(csv[28], '2026-11-20', 'cột ngày mở tờ khai của lô cũ lấy theo nhật ký');
const csvVat = shipmentCsvValues(declared);
assert.equal(csvVat.length, headers.length);
assert.equal(csvVat[12], declared.taxVnd);
assert.equal(csvVat[13], declared.vatNkVnd);
assert.deepEqual(usedShipmentProjects([loaded, commercial, { project: '' }, { project: 'SS' }]), ['BRD', 'SS']);

// Sửa thông tin gốc của lô đã lưu
function originOf(shipment: Shipment, patch: Partial<OriginInput> = {}): OriginInput {
  return {
    title: shipment.title,
    partner: shipment.partner,
    poRefs: shipment.poRefs,
    carrier: shipment.carrier,
    mode: shipment.mode,
    etd: shipment.etd,
    eta: shipment.eta,
    owner: shipment.owner,
    ...patch
  };
}

function assertOriginKeeps(before: Shipment, after: Shipment) {
  assert.equal(after.code, before.code);
  assert.equal(after.direction, before.direction);
  assert.equal(after.entity, before.entity);
  assert.equal(after.billNo, before.billNo);
  assert.equal(after.stage, before.stage);
  assert.equal(after.createdBy, before.createdBy);
  assert.equal(after.createdByUid, before.createdByUid);
  assert.equal(after.id, before.id);
  assert.equal(after.kind, before.kind);
  assert.equal(after.createdAt, before.createdAt);
  assert.equal(after.docs, before.docs);
  assert.equal(after.issues, before.issues);
  assert.equal(after.project, before.project);
  assert.equal(after.goodsValue, before.goodsValue);
  assert.equal(after.goodsCurrency, before.goodsCurrency);
  assert.equal(after.incoterm, before.incoterm);
  assert.equal(after.incotermPlace, before.incotermPlace);
  assert.equal(after.warehouse, before.warehouse);
  assert.equal(after.paymentStatus, before.paymentStatus);
  assert.equal(after.paymentTermDays, before.paymentTermDays);
  assert.equal(after.depositAmount, before.depositAmount);
  assert.equal(after.paymentNote, before.paymentNote);
  assert.equal(after.paymentDueDate, before.paymentDueDate);
  assert.equal(after.paidDate, before.paidDate);
  assert.equal(after.customsOpenDate, before.customsOpenDate);
  assert.equal(after.taxVnd, before.taxVnd);
  assert.equal(after.vatNkVnd, before.vatNkVnd);
  assert.equal(after.freightVnd, before.freightVnd);
  assert.equal(after.otherCostVnd, before.otherCostVnd);
  assert.equal(after.currentLocation, before.currentLocation);
  assert.equal(after.declarationNo, before.declarationNo);
}

const originBase: Shipment = {
  ...buildShipment({
    direction: 'NHAP', entity: 'MVN', title: 'IC STM32', partner: 'Digikey', poRefs: 'PO-19',
    carrier: 'Maersk', mode: 'SEA', billNo: 'BL-19909', etd: '2026-12-05', eta: '2026-12-20', owner: 'Lục Thị Trang',
    project: 'BRD', goodsValue: 19909, goodsCurrency: 'USD', incoterm: 'FOB', incotermPlace: 'Shenzhen', warehouse: 'Kho Sunhouse'
  }, 'Lục Thị Trang', 'uid-origin', now, fixed),
  stage: 'DA_GIAO_KHO',
  currentLocation: 'Kho Sunhouse',
  declarationNo: 'TK-19',
  taxVnd: 1500000,
  vatNkVnd: 250000,
  freightVnd: 800000,
  otherCostVnd: 50000,
  paymentStatus: 'DA_COC',
  paymentTermDays: 30,
  depositAmount: 1000,
  paymentNote: 'cọc 30%',
  paymentDueDate: '2026-12-31',
  customsOpenDate: '2026-12-18',
  docs: { invoice: true, packingList: true, bill: true, co: false, other: false },
  issues: [{ id: 'is-1', text: 'Thiếu C/O', owner: 'Linh', status: 'MO', by: 'Lục Thị Trang', at: now, closedAt: null }],
  log: [
    { at: now, stage: 'CHO_SHIP', location: '', note: 'Tạo lô hàng', by: 'Lục Thị Trang' },
    { at: '2026-12-10T01:00:00.000Z', stage: 'DA_GIAO_KHO', location: 'Kho Sunhouse', note: 'đã giao', by: 'Linh' }
  ]
};
assert.equal(originBase.goodsValue, 19909);

const atWarehouse = applyOriginUpdate(originBase, originOf(originBase, { mode: 'AIR' }), 'Đào Thị Linh', now);
assert.equal(atWarehouse.mode, 'AIR');
assert.equal(atWarehouse.stage, 'DA_GIAO_KHO');
assert.equal(atWarehouse.updatedAt, now);
assert.equal(atWarehouse.log.length, originBase.log.length + 1);
assert.deepEqual(atWarehouse.log.slice(0, -1), originBase.log);
assert.equal(atWarehouse.log.at(-1)?.note, 'Sửa thông tin lô: Hình thức: Đường biển → Đường hàng không');
assert.equal(atWarehouse.log.at(-1)?.by, 'Đào Thị Linh');
assert.equal(atWarehouse.log.at(-1)?.at, now);
assert.equal(atWarehouse.log.at(-1)?.stage, 'DA_GIAO_KHO');
assert.equal(atWarehouse.log.at(-1)?.location, '');
assertOriginKeeps(originBase, atWarehouse);

const finished = applyOriginUpdate({ ...originBase, stage: 'HOAN_TAT' }, originOf(originBase, { mode: 'AIR' }), 'Đào Thị Linh', now);
assert.equal(finished.mode, 'AIR');
assert.equal(finished.stage, 'HOAN_TAT');
assert.equal(finished.updatedAt, now);
assert.equal(finished.log.length, originBase.log.length + 1);
assert.ok(finished.log.at(-1)?.note.includes('Hình thức: Đường biển → Đường hàng không'));
assert.equal(finished.log.at(-1)?.by, 'Đào Thị Linh');
assert.equal(finished.log.at(-1)?.at, now);

const many = applyOriginUpdate(originBase, originOf(originBase, {
  title: 'Bo mạch', carrier: 'DHL', mode: 'AIR', etd: '2026-12-06'
}), 'Đào Thị Linh', now);
assert.equal(many.log.at(-1)?.note, 'Sửa thông tin lô: Mô tả hàng hóa: IC STM32 → Bo mạch; Hãng vận chuyển: Maersk → DHL; Hình thức: Đường biển → Đường hàng không; Ngày đi: 05/12/2026 → 06/12/2026');
assert.equal(many.log.at(-1)?.note.includes('Số PO'), false);
assert.equal(many.log.at(-1)?.note.includes('Nhà cung cấp'), false);
assert.equal(many.log.at(-1)?.note.includes('Ngày dự kiến về'), false);
assert.equal(many.log.at(-1)?.note.includes('Người phụ trách'), false);
assert.equal(originUpdateIssue(originBase, originOf(originBase)), 'Chưa có thông tin nào thay đổi.');
assert.notEqual(originUpdateIssue(originBase, originOf(originBase)), '');
assert.equal(originUpdateIssue(originBase, originOf(originBase, { title: `  ${originBase.title}  `, owner: '   ' })), 'Chưa có thông tin nào thay đổi.');

assert.equal(originUpdateIssue(originBase, originOf(originBase, { title: '  ' })), 'Nhập mô tả hàng hóa.');
assert.equal(originUpdateIssue(originBase, originOf(originBase, { partner: '' })), 'Nhập tên nhà cung cấp.');
const xuatOrigin = buildShipment({
  direction: 'XUAT', entity: 'MIG', title: 'Hàng mẫu', partner: 'Khách A', mode: 'SEA', etd: '2026-12-05', eta: '2026-12-20'
}, 'Lục Thị Trang', 'u1', now, fixed);
assert.equal(originUpdateIssue(xuatOrigin, originOf(xuatOrigin, { partner: '   ' })), 'Nhập tên khách hàng.');
const xuatRenamed = applyOriginUpdate({ ...xuatOrigin, stage: 'HOAN_TAT' }, originOf(xuatOrigin, { partner: 'Khách B' }), 'x', now);
assert.equal(xuatRenamed.stage, 'HOAN_TAT');
assert.ok(xuatRenamed.log.at(-1)?.note.includes('Khách hàng: Khách A → Khách B'));
assert.equal(xuatRenamed.log.at(-1)?.note.includes('Nhà cung cấp'), false);
assert.equal(originUpdateIssue(originBase, originOf(originBase, { mode: 'RAIL' as ShipmentMode })), 'Chọn hình thức vận chuyển.');
assert.equal(originUpdateIssue(originBase, originOf(originBase, { etd: '05/12/2026' })), 'Ngày đi không đúng dạng.');
assert.equal(originUpdateIssue(originBase, originOf(originBase, { eta: '2026/12/20' })), 'Ngày về dự kiến không đúng dạng.');
assert.equal(originUpdateIssue(originBase, originOf(originBase, { eta: '2026-12-01' })), 'Ngày về dự kiến không thể trước ngày đi.');
assert.equal(originUpdateIssue(originBase, originOf(originBase, { etd: '2026-12-20', eta: '2026-12-20' })), '');

const keptOwner = applyOriginUpdate(originBase, originOf(originBase, { owner: '', mode: 'AIR' }), 'Đào Thị Linh', now);
assert.equal(keptOwner.owner, originBase.owner);
assert.equal(keptOwner.mode, 'AIR');
assert.equal(keptOwner.log.at(-1)?.note.includes('Người phụ trách'), false);
const clearedPo = applyOriginUpdate(originBase, originOf(originBase, { poRefs: '' }), 'x', now);
assert.equal(clearedPo.poRefs, '');
assert.ok(clearedPo.log.at(-1)?.note.includes('Số PO: PO-19 → (trống)'));

const oldLog: ShipmentLogEntry[] = Array.from({ length: 200 }, (_, i) => ({
  at: `2026-11-01T00:00:00.${String(i).padStart(3, '0')}Z`,
  stage: 'DA_GIAO_KHO',
  location: '',
  note: `cũ ${i}`,
  by: 'người cũ'
}));
const capped = applyOriginUpdate({ ...originBase, log: oldLog }, originOf(originBase, { mode: 'AIR' }), 'Đào Thị Linh', now);
assert.equal(capped.log.length <= 200, true);
assert.equal(capped.log.length, 200);
assert.equal(capped.log.at(-1)?.note.includes('Hình thức: Đường biển → Đường hàng không'), true);
assert.deepEqual(capped.log.slice(0, -1).map((line) => line.note), oldLog.slice(1).map((line) => line.note));

const exactCarrier = applyOriginUpdate(originBase, originOf(originBase, { carrier: 'C'.repeat(40) }), 'x', now);
assert.ok(exactCarrier.log.at(-1)?.note.includes(`Hãng vận chuyển: Maersk → ${'C'.repeat(40)}`));
assert.equal(exactCarrier.log.at(-1)?.note.includes('…'), false);
const wide = {
  ...originBase,
  title: 'A'.repeat(300),
  partner: 'B'.repeat(200),
  poRefs: 'C'.repeat(300),
  carrier: 'D'.repeat(120),
  owner: 'E'.repeat(120)
};
const wider = applyOriginUpdate(wide, originOf(wide, {
  title: 'F'.repeat(350),
  partner: 'G'.repeat(250),
  poRefs: 'H'.repeat(400),
  carrier: 'I'.repeat(200),
  owner: 'J'.repeat(200),
  mode: 'AIR',
  etd: '2026-12-06',
  eta: '2026-12-22'
}), 'x', now);
assert.equal(wider.title, 'F'.repeat(300));
assert.equal(wider.partner, 'G'.repeat(200));
assert.equal(wider.poRefs, 'H'.repeat(300));
assert.equal(wider.carrier, 'I'.repeat(120));
assert.equal(wider.owner, 'J'.repeat(120));
const wideNote = wider.log.at(-1)?.note || '';
assert.equal(wideNote.length <= 500, true);
assert.ok(wideNote.includes(`${'A'.repeat(40)}…`));
assert.ok(wideNote.includes(`${'F'.repeat(40)}…`));
assert.equal(wideNote.includes('A'.repeat(41)), false);
assert.equal(wideNote.includes('F'.repeat(41)), false);

const rawTitle = 'Lô <b>A</b> & "đặc biệt"';
const safeText = applyOriginUpdate(originBase, originOf(originBase, { title: rawTitle }), 'x', now);
assert.equal(safeText.title, rawTitle);
assert.ok(safeText.log.at(-1)?.note.includes('<b>A</b>'));
assert.ok(safeText.log.at(-1)?.note.includes('"đặc biệt"'));
assert.equal(safeText.log.at(-1)?.note.includes('&lt;'), false);
assert.equal(safeText.log.at(-1)?.note.includes('&quot;'), false);
assert.equal(safeText.log.at(-1)?.note.includes('&#'), false);

console.log('shipments: OK');
