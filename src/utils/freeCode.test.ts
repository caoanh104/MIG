import assert from 'node:assert/strict';
import { freeCode } from './freeCode';
import { nextSeriesCode } from './seriesCode';

const next = (codes: readonly (string | undefined)[]) => nextSeriesCode(codes, 'TSK-2027-', { floor: 101 });
const server = (codes: string[]) => {
  const calls = { taken: 0, all: 0 };
  return {
    calls,
    taken: async (code: string) => {
      calls.taken += 1;
      return codes.includes(code);
    },
    all: async () => {
      calls.all += 1;
      return codes;
    }
  };
};

// Danh sách trên máy đủ: giữ mã nối tiếp, hỏi máy chủ một lần.
const full = server(['TSK-2027-101', 'TSK-2027-102']);
assert.equal(await freeCode(['TSK-2027-101', 'TSK-2027-102'], next, full), 'TSK-2027-103');
assert.deepEqual(full.calls, { taken: 1, all: 0 });

// Trang chưa tải xong (danh sách rỗng) mà máy chủ đã có 101..140: trước đây cấp lại 101.
const many = server(Array.from({ length: 40 }, (_, i) => `TSK-2027-${101 + i}`));
assert.equal(await freeCode([], next, many), 'TSK-2027-141');
assert.deepEqual(many.calls, { taken: 2, all: 1 });

// Người khác vừa lấy đúng mã đó giữa hai lần hỏi: nhảy tiếp, không trùng.
const busy = server(['TSK-2027-101', 'TSK-2027-102']);
assert.equal(await freeCode([], next, { ...busy, all: async () => ['TSK-2027-101'] }), 'TSK-2027-103');

// Máy chủ luôn báo trùng: dừng và báo lỗi, không lặp mãi.
await assert.rejects(freeCode([], next, { taken: async () => true, all: async () => [] }), /Chưa cấp được mã mới/);
console.log('freeCode: ok');
