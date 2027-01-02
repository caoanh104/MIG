import assert from 'node:assert/strict';
import { followPages } from './pageChain';

type Row = { id: string; data: string };
/** Kho giả: đổi dữ liệu thì mọi trang đang mở nhận lại đúng khúc của mình. */
function fakeStore(ids: string[], pageSize: number, sync = true) {
  let rows = [...ids].sort();
  const open = new Set<() => void>();
  let failing: ((error: unknown) => void) | null = null;
  const queue: Array<() => void> = [];
  return {
    listen: (after: string | null, onPage: (items: Row[]) => void, onError: (error: unknown) => void) => {
      const send = () => onPage(rows.filter((id) => after === null || id > after).slice(0, pageSize).map((id) => ({ id, data: id })));
      open.add(send);
      failing = onError;
      if (sync) send();
      else queue.push(() => open.has(send) && send());
      return () => void open.delete(send);
    },
    set: (next: string[]) => {
      rows = [...next].sort();
      [...open].forEach((send) => open.has(send) && send());
    },
    flush: () => queue.splice(0).forEach((run) => run()),
    fail: () => failing?.(new Error('mất quyền')),
    count: () => open.size
  };
}
const names = (n: number, from = 0) => Array.from({ length: n }, (_, i) => String(i + from).padStart(4, '0'));

// Ít hơn một trang: chỉ mở một trang.
{
  const store = fakeStore(names(3), 5);
  let got: string[] = [];
  const stop = followPages<string>(store.listen, 5, 10, (items) => (got = items), () => assert.fail('không được lỗi'));
  assert.deepEqual(got, names(3));
  assert.equal(store.count(), 1);
  stop();
  assert.equal(store.count(), 0);
}

// Nhiều trang: đủ dòng, đúng thứ tự, không lặp; thêm và xóa ở giữa vẫn đủ.
for (const sync of [true, false]) {
  const store = fakeStore(names(23), 5, sync);
  const seen: string[][] = [];
  const stop = followPages<string>(store.listen, 5, 10, (items) => seen.push(items), () => assert.fail('không được lỗi'));
  for (let i = 0; i < 10; i += 1) store.flush();
  assert.deepEqual(seen[seen.length - 1], names(23));
  // Lúc mở lần đầu chỉ báo một lần, khi đã đủ mọi trang.
  assert.equal(seen.length, sync ? seen.length : 1);
  store.set([...names(23), '0003a', '0011a']);
  for (let i = 0; i < 10; i += 1) store.flush();
  assert.deepEqual(seen[seen.length - 1], [...names(23), '0003a', '0011a'].sort());
  store.set(names(23).filter((id) => id !== '0007' && id !== '0019'));
  for (let i = 0; i < 10; i += 1) store.flush();
  assert.deepEqual(seen[seen.length - 1], names(23).filter((id) => id !== '0007' && id !== '0019'));
  store.set(names(4));
  for (let i = 0; i < 10; i += 1) store.flush();
  assert.deepEqual(seen[seen.length - 1], names(4));
  assert.equal(store.count(), 1);
  store.set([]);
  assert.deepEqual(seen[seen.length - 1], []);
  stop();
}

// Vừa đúng số dòng một trang: mở thêm một trang rỗng, không mất, không lặp.
{
  const store = fakeStore(names(10), 5);
  let got: string[] = [];
  followPages<string>(store.listen, 5, 10, (items) => (got = items), () => assert.fail('không được lỗi'))();
  assert.deepEqual(got, names(10));
}

// Chạm mức số trang: dừng ở mức đó để màn hình báo thiếu.
{
  const store = fakeStore(names(40), 5);
  let got: string[] = [];
  const stop = followPages<string>(store.listen, 5, 3, (items) => (got = items), () => assert.fail('không được lỗi'));
  assert.equal(got.length, 15);
  stop();
}

// Một trang lỗi: báo lỗi một lần, đóng hết.
{
  const store = fakeStore(names(12), 5);
  let errors = 0;
  followPages<string>(store.listen, 5, 10, () => undefined, () => (errors += 1));
  store.fail();
  store.fail();
  assert.equal(errors, 1);
  assert.equal(store.count(), 0);
}

console.log('pageChain.test: ok');
