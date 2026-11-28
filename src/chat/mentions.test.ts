import assert from 'node:assert/strict';
import { activeMentionQuery, extractMentions, insertMention, splitMentionSegments, suggestMentions } from './mentions';
import type { ChatPerson } from './roomList';

const people: ChatPerson[] = [
  { uid: 'u1', name: 'Tôi Là Tôi' },
  { uid: 'u2', name: 'Nguyễn Văn An', departmentName: 'Kho' },
  { uid: 'u3', name: 'Nguyễn Văn', departmentName: 'QA' },
  { uid: 'u4', name: 'Trần Thị Đào', departmentName: 'Kế toán' },
];

assert.deepEqual(activeMentionQuery('xin chào @ngu'), { start: 9, query: 'ngu' });
assert.deepEqual(activeMentionQuery('@'), { start: 0, query: '' });
assert.equal(activeMentionQuery('mail a@b.com'), null);
assert.equal(activeMentionQuery('không có'), null);
assert.equal(activeMentionQuery('@abc\nxyz'), null);

const s = suggestMentions('dao', people, 'u1');
assert.deepEqual(s.map((p) => p.uid), ['u4']);
assert.ok(!suggestMentions('', people, 'u1').some((p) => p.uid === 'u1'));
assert.deepEqual(suggestMentions('van', people, 'u1').map((p) => p.uid).sort(), ['u2', 'u3']);
assert.deepEqual(suggestMentions('ke toan', people, 'u1').map((p) => p.uid), ['u4']);

const ins = insertMention('chào @ngu bạn', 9, people[1]);
assert.equal(ins.text, 'chào @Nguyễn Văn An  bạn');
assert.equal(ins.caret, 'chào @Nguyễn Văn An '.length);

// Tên dài khớp trước; không nhận nhầm tên ngắn hơn nằm trong tên dài.
assert.deepEqual(extractMentions('Nhờ @Nguyễn Văn An xem', people, 'u1'), ['u2']);
assert.deepEqual(extractMentions('@Nguyễn Văn và @Trần Thị Đào ơi', people, 'u1').sort(), ['u3', 'u4']);
assert.deepEqual(extractMentions('@Nguyễn Văn Anh ơi', people, 'u1'), ['u3']); // "Anh" không phải "An": chỉ khớp "Nguyễn Văn"
assert.deepEqual(extractMentions('email@Nguyễn Văn An', people, 'u1'), []);
assert.deepEqual(extractMentions('@Tôi Là Tôi', people, 'u1'), []); // không tự nhắc mình

const segs = splitMentionSegments('Chào @Trần Thị Đào nhé', ['u4'], new Map(people.map((p) => [p.uid, p])));
assert.deepEqual(segs, [{ text: 'Chào ' }, { text: '@Trần Thị Đào', mention: 'u4' }, { text: ' nhé' }]);
assert.deepEqual(splitMentionSegments('abc', undefined, new Map()), [{ text: 'abc' }]);

console.log('chat/mentions.test: OK');
