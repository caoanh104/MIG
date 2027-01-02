/** Chạy: tsx src/utils/stockView.test.ts */
import assert from 'node:assert/strict';
import { cardRows, cardTotals, receiveDefaults, reserveRows, sendAttempt, stockAbilities, stockRows, vnPeriod } from './stockView';

const rows = stockRows([
  { id: 'a', code: 'B', key: 'B', qty: 10, reservedQty: 4, minQty: 5, value: 1000 },
  { id: 'b', code: 'A', key: 'A', qty: 10, reservedQty: 0, minQty: 5, value: 1000 },
  { id: 'c', code: 'C', key: 'C', qty: 0, minQty: 0, value: 0, lastCost: 7 },
]);
assert.deepEqual(rows.map((r) => r.code), ['A', 'B', 'C']);
assert.equal(rows[1].available, 6);
assert.equal(rows[1].low, false);
const low = stockRows([{ id: 'a', code: 'A', qty: 9, minQty: 5 }, { id: 'x', code: 'X', qty: 10, reservedQty: 6, minQty: 5, value: 0 }]);
assert.equal(low[0].code, 'X', 'dưới mức lên đầu');
assert.equal(low[0].low, true, 'tính theo tồn khả dụng');
assert.equal(rows.find((r) => r.code === 'C')?.avgCost, 7);

const moves = [
  { id: '2', createdAt: '2026-12-02', warehouseCode: 'HN', seq: 2, direction: 'OUT', qty: 3, amount: 30 },
  { id: '1', createdAt: '2026-12-01', warehouseCode: 'HN', seq: 1, direction: 'IN', qty: 10, amount: 100 },
  { id: '3', createdAt: '2026-12-03', warehouseCode: 'SX', seq: 1, direction: 'IN', qty: 2, amount: 20, leg: 'TRANSFER' },
  { id: '4', createdAt: '2026-12-03', warehouseCode: 'HN', seq: 3, direction: 'OUT', qty: 2, amount: 20, leg: 'TRANSFER' },
];
assert.deepEqual(cardRows(moves, 'HN').map((m) => m.id), ['1', '2', '4']);
assert.deepEqual(cardTotals(cardRows(moves), true), { inQty: 10, outQty: 3, inValue: 100, outValue: 30 });
assert.deepEqual(cardTotals(cardRows(moves, 'HN'), false), { inQty: 10, outQty: 5, inValue: 100, outValue: 50 });

const mh = { id: 'u', role: 'STAFF', status: 'ACTIVE', accountKind: 'STAFF', departmentCode: 'PHONG_MUA_HANG_KHO', entity: 'MIG' };
assert.deepEqual(stockAbilities(mh, 'MIG'), { keep: true, adjust: false, close: false, reopen: false });
assert.equal(stockAbilities(mh, 'MVN').keep, false);
assert.equal(stockAbilities({ ...mh, departmentCode: 'PHONG_TAI_CHINH_KE_TOAN', role: 'DEPT_HEAD' }, 'MIG').reopen, true);
assert.equal(vnPeriod(new Date('2026-11-30T18:00:00Z')), '2026-12');
console.log('stockView.test.ts: passed');

const rr = reserveRows({ lines: { A: { itemCode: 'A', need: 10, issued: 4, reserved: 6 }, B: { itemCode: 'B', need: 10, issued: 2, reserved: 3 } } });
assert.deepEqual(rr.map((r) => [r.itemCode, r.short]), [['B', 5], ['A', 0]]);
console.log('stockView.test.ts (giữ chỗ): passed');

// Tờ trình đề nghị mua (apr-stk-): nút duyệt chỉ hiện cho đúng tuyến; máy chủ xét lại.
import { canDecideApprovalItem } from './dutyRoles';
const mhHead = { id: 'h', role: 'DEPT_HEAD', status: 'ACTIVE', departmentCode: 'PHONG_MUA_HANG_KHO', entity: 'MIG' } as never;
const otherHead = { id: 'o', role: 'DEPT_HEAD', status: 'ACTIVE', departmentCode: 'PHONG_HANH_CHINH_NHAN_SU', entity: 'MIG' } as never;
const stk = { sourceType: 'erp_stock', status: 'Chờ phê duyệt', routeTo: 'TRUONG_PHONG_MH', requesterUid: 'x', createdByUid: 'x', entity: 'MIG' } as never;
assert.equal(canDecideApprovalItem(mhHead, stk), true);
assert.equal(canDecideApprovalItem(otherHead, stk), false);
assert.equal(canDecideApprovalItem(mhHead, { ...(stk as object), routeTo: 'BAN_TONG_GIAM_DOC' } as never), false);
assert.equal(canDecideApprovalItem(mhHead, { ...(stk as object), createdByUid: 'h' } as never), false);
console.log('stockView.test.ts (duyệt đề nghị mua): passed');

// Mã hồ sơ nhân sự khác mã đăng nhập: nút "Duyệt", "Nhận bàn giao" phải ẩn với chính người lập, như máy chủ xét.
import { whoOf } from './stockView';
import { canDecidePr } from '../../functions/src/stockPurchase';
import { canReceiveHandover } from '../../functions/src/orderFlow';
{
  const head = { id: 'usr-truong-mh', role: 'DEPT_HEAD', status: 'ACTIVE', accountKind: 'STAFF', departmentCode: 'PHONG_MUA_HANG_KHO', entity: 'MIG' };
  const ownPr = { entity: 'MIG', routeTo: 'TRUONG_PHONG_MH', createdByUid: 'uid-dang-nhap' };
  const now = Date.parse('2026-12-23T03:00:00Z');
  assert.equal(whoOf(head, 'uid-dang-nhap').uid, 'uid-dang-nhap');
  assert.equal(whoOf(head).uid, 'usr-truong-mh', 'không có mã đăng nhập thì lấy mã hồ sơ');
  assert.equal(whoOf(head, '').uid, 'usr-truong-mh');
  assert.equal(canDecidePr(whoOf(head, 'uid-dang-nhap'), ownPr, now), false, 'không tự duyệt đề nghị do mình lập');
  assert.equal(canDecidePr(whoOf(head, 'uid-nguoi-khac'), ownPr, now), true);
  const board = { id: 'usr-tgd', role: 'STAFF', status: 'ACTIVE', accountKind: 'STAFF', departmentCode: 'BAN_TONG_GIAM_DOC', entity: 'ALL' };
  const sent = { kind: 'HANDOVER', type: 'SX_KD', entity: 'MIG', status: 'SENT', sentByUid: 'uid-tgd' };
  assert.equal(canReceiveHandover(whoOf(board, 'uid-tgd'), sent, now), false, 'người giao không tự nhận phiếu của mình');
  assert.equal(canReceiveHandover(whoOf(board, 'uid-khac'), sent, now), true);
}
console.log('stockView.test.ts (mã đăng nhập): passed');

// Form lập phiếu kho: không tự chọn kho khi có nhiều kho, ô số bỏ trống không thành 0.
import { voucherDraftIssue, voucherWarehouse } from './stockView';
{
  const line = (itemCode: string, qty: string) => ({ itemCode, qty, unitCost: '' });
  const two = ['KHO-HN', 'KHO-DN'];
  assert.equal(voucherDraftIssue({ type: 'XUAT', warehouseCode: '', activeWarehouseCodes: two, lines: [line('A', '1')] }), 'Chọn kho.');
  assert.equal(voucherDraftIssue({ type: 'XUAT', warehouseCode: 'KHO-DN', activeWarehouseCodes: two, lines: [line('A', '1')] }), '');
  assert.equal(voucherDraftIssue({ type: 'XUAT', warehouseCode: '', activeWarehouseCodes: ['KHO-HN'], lines: [line('A', '1')] }), '', 'một kho thì dùng luôn kho đó');
  assert.match(voucherDraftIssue({ type: 'NHAP', warehouseCode: '', activeWarehouseCodes: [], lines: [line('A', '1')] }), /khai báo kho/);
  assert.equal(voucherWarehouse('', two), '');
  assert.equal(voucherWarehouse('', ['KHO-HN']), 'KHO-HN');
  assert.equal(voucherWarehouse('KHO-DN', two), 'KHO-DN');
  // Kiểm kê: bỏ trống số đếm không được gửi thành 0 (máy chủ sẽ ghi giảm hết tồn).
  assert.match(voucherDraftIssue({ type: 'KIEM_KE', warehouseCode: 'KHO-HN', activeWarehouseCodes: two, lines: [line('A', '5'), line('B', ' ')] }), /số đếm thực tế của B/);
  assert.equal(voucherDraftIssue({ type: 'KIEM_KE', warehouseCode: 'KHO-HN', activeWarehouseCodes: two, lines: [line('A', '0')] }), '', 'ghi 0 có chủ đích thì được');
  assert.match(voucherDraftIssue({ type: 'XUAT', warehouseCode: 'KHO-HN', activeWarehouseCodes: two, lines: [line('A', '')] }), /số lượng của A/);
  assert.equal(voucherDraftIssue({ type: 'XUAT', warehouseCode: 'KHO-HN', activeWarehouseCodes: two, lines: [line('', '')] }), 'Phiếu chưa có dòng vật tư nào.');
}
console.log('stockView.test.ts (form phiếu kho): passed');

// Nhận hàng theo PO: một mã trên hai dòng thì gợi ý tổng còn phải giao, không lấy dòng cuối.
assert.deepEqual(receiveDefaults([
  { itemKey: 'R', qty: 100, receivedQty: 60 }, { itemKey: 'R', qty: 20 }, { itemKey: 'IC', qty: 5, receivedQty: 7 },
]), { R: '60', IC: '0' });

// Khóa lần gửi: gửi lại đúng nội dung thì giữ khóa, đổi nội dung thì khóa mới.
{
  let count = 0;
  const key = () => `k${++count}`;
  const one = sendAttempt(null, { qty: 1 }, key);
  assert.equal(sendAttempt(one, { qty: 1 }, key).key, 'k1');
  assert.equal(sendAttempt(one, { qty: 2 }, key).key, 'k2');
}
console.log('stockView.test.ts (nhận hàng, gửi lại): passed');
