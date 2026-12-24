import assert from 'node:assert/strict';
import { CAPABILITY_FOLDERS, CAPABILITY_ROOT, rootFolderIssue, underRoot } from './capabilityLibrary';
import { folderTree, inFolder } from './library';

assert.equal(underRoot('Hồ sơ năng lực', CAPABILITY_ROOT), true);
assert.equal(underRoot('Hồ sơ năng lực / Chứng nhận ISO', CAPABILITY_ROOT), true);
assert.equal(underRoot('  Hồ sơ năng lực/Chứng nhận ISO ', CAPABILITY_ROOT), true);
assert.equal(underRoot('Hồ sơ năng lực mới', CAPABILITY_ROOT), false);
assert.equal(underRoot('Hồ sơ pháp lý công ty', CAPABILITY_ROOT), false);
assert.equal(underRoot('Bất kỳ', ''), true);

assert.equal(rootFolderIssue('Hồ sơ năng lực / Hồ sơ dự thầu', CAPABILITY_ROOT), '');
assert.match(rootFolderIssue('Tài liệu họp', CAPABILITY_ROOT), /Hồ sơ năng lực/);
assert.equal(rootFolderIssue('Tài liệu họp', ''), '');

for (const f of CAPABILITY_FOLDERS) assert.ok(underRoot(f, CAPABILITY_ROOT), f);

// Cây thư mục của Mục 18 chỉ gồm gốc và các thư mục con.
const tree = folderTree([...CAPABILITY_FOLDERS, 'Tài liệu họp']).filter((t) => underRoot(t.path, CAPABILITY_ROOT));
assert.equal(tree[0].path, CAPABILITY_ROOT);
assert.equal(tree.length, CAPABILITY_FOLDERS.length + 1);
assert.ok(inFolder({ folder: 'Hồ sơ năng lực / Chứng nhận ISO' }, CAPABILITY_ROOT));

console.log('capabilityLibrary.test: OK');
