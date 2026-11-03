import assert from 'node:assert/strict';
import { closeTopModal, modalStackIds, registerModal, topModalId } from '../components/common/modalStack';
import { DRAFT_DELAY_MS, pickDraft } from '../hooks/useDraftAutosave';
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
assert.match(productImageIssue({ size: 3 * 1024 * 1024, type: 'image/jpeg', name: 'a.jpg' }) || '', /2 MB/);
assert.equal(csvImportIssue({ size: 20, name: 'khach.csv' }), null);
assert.match(csvImportIssue({ size: 20, name: 'khach.xlsx' }) || '', /CSV/);
assert.match(csvImportIssue({ size: 3 * 1024 * 1024, name: 'khach.csv' }) || '', /2 MB/);

console.log('uxSafety.test.ts: all assertions passed');
