import assert from 'node:assert/strict';
import { closeTopModal, modalStackIds, registerModal, topModalId } from '../components/common/modalStack';
import { shrinkImageDataUrl, imageFitsStore } from './compressProductImage';
import { DRAFT_DELAY_MS, draftIsEmpty, pickDraft, readDraft, writeDraft } from '../hooks/useDraftAutosave';
import { csvImportIssue, productImageIssue } from './uploadLimits';

const releaseA = registerModal({ id: 'a', close: () => {} });
const releaseB = registerModal({ id: 'b', close: () => {} });
assert.equal(topModalId(), 'b');
assert.deepEqual(modalStackIds(), ['a', 'b']);
releaseA();
assert.equal(topModalId(), 'b');
releaseB();
assert.equal(topModalId(), null);

let closed = '';
const releaseOne = registerModal({ id: 'one', close: () => { closed = 'one'; } });
const releaseTwo = registerModal({ id: 'two', close: () => { closed = 'two'; } });
closeTopModal();
assert.equal(closed, 'two');
assert.equal(topModalId(), 'two');
releaseTwo();
assert.equal(topModalId(), 'one');
releaseOne();
closeTopModal();
assert.equal(topModalId(), null);

const draft = pickDraft({
  name: 'An',
  password: 'secret',
  partyASignature: { signed: true },
  signToken: 'abc',
  note: 'xin chao'
});
assert.equal(draft.name, 'An');
assert.equal('password' in draft, false);
assert.equal('partyASignature' in draft, false);
assert.equal('signToken' in draft, false);
assert.equal(draft.note, 'xin chao');
assert.equal(DRAFT_DELAY_MS, 3000);

assert.equal(productImageIssue({ size: 100, type: 'image/png', name: 'a.png' }), null);
assert.equal(productImageIssue({ size: 100, type: 'image/gif', name: 'a.gif' }), 'Chỉ nhận ảnh PNG, JPEG hoặc WEBP.');
assert.equal(productImageIssue({ size: 3 * 1024 * 1024, type: 'image/jpeg', name: 'a.jpg' }), null);
assert.match(productImageIssue({ size: 9 * 1024 * 1024, type: 'image/jpeg', name: 'a.jpg' }) || '', /8 MB/);

const hugeImage = `data:image/jpeg;base64,${'A'.repeat(600_000)}`;
const smallImage = `data:image/jpeg;base64,${'A'.repeat(120)}`;
const fitted = shrinkImageDataUrl((_edge, quality) => (quality <= 0.5 ? smallImage : hugeImage), 4000);
assert.equal(imageFitsStore(fitted), true);
assert.equal(fitted, smallImage);
assert.throws(() => shrinkImageDataUrl(() => hugeImage, 2400), /350 KB/);

assert.equal(draftIsEmpty({ name: '', amount: 0, tags: [], note: null }), true);
assert.equal(draftIsEmpty({ name: '   ', lines: [{ title: '' }] }), true);
assert.equal(draftIsEmpty({ name: 'An', amount: 0 }), false);
assert.equal(draftIsEmpty({ amount: 500_000_000 }), false);

const draftMemory = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => (draftMemory.has(key) ? draftMemory.get(key) : null),
    setItem: (key: string, value: string) => {
      draftMemory.set(key, value);
    },
    removeItem: (key: string) => {
      draftMemory.delete(key);
    }
  }
});
writeDraft('blank', { name: '', amount: 0 });
assert.equal(readDraft('blank'), null);
assert.equal(draftMemory.has('mig-draft:blank'), false);
writeDraft('kept', { name: 'An', amount: 0 });
assert.deepEqual(readDraft('kept'), { name: 'An', amount: 0 });
assert.equal(csvImportIssue({ size: 20, name: 'khach.csv' }), null);
assert.match(csvImportIssue({ size: 20, name: 'khach.xlsx' }) || '', /CSV/);
assert.match(csvImportIssue({ size: 3 * 1024 * 1024, name: 'khach.csv' }) || '', /2 MB/);

console.log('uxSafety.test.ts: all assertions passed');
