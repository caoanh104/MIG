import assert from 'node:assert/strict';
import { legacyPicks, withoutLegacyTwins } from './loginProfiles';
import { departmentGroups } from './meetingNotify';

const UID = 'cUl4gAbCdEfGhIjKlMnOpQrStUv1';
const base = { departmentCode: 'BAN_TONG_GIAM_DOC', departmentName: 'Ban Tổng Giám đốc', entity: 'ALL', status: 'ACTIVE' };
const old = { id: 'usr-supreme-minh', fullName: 'TS. Hà Trần Minh', email: 'minh@mig.com.vn', ...base };
const live = { id: UID, fullName: 'TS. Hà Trần Minh', email: 'Minh@mig.com.vn', ...base };
const other = { id: 'usr-dept-an', fullName: 'An', email: 'an@mig.com.vn', ...base };
const ids = (list: Array<{ id: string }>) => list.map((a) => a.id);

assert.deepEqual(ids(withoutLegacyTwins([old, live, other])), [UID, 'usr-dept-an'], 'người chỉ có hồ sơ cũ thì giữ');
assert.deepEqual(ids(legacyPicks([old, live, other], [old.id, other.id])), [old.id], 'lịch họp cũ ghi hồ sơ cũ: chỉ hiện thêm đúng dòng đó');
assert.deepEqual(legacyPicks([old, live, other], [UID, other.id]), [], 'lịch họp mới không bao giờ thấy hồ sơ cũ');
assert.deepEqual(departmentGroups(withoutLegacyTwins([old, live, other]), 'MIG')[0].uids, [UID, 'usr-dept-an'], 'mời cả phòng chỉ tính một lần');
console.log('loginProfiles: OK');
