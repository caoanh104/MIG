import assert from 'node:assert/strict';
import { officeDocUids, withoutLegacyTwins } from './loginProfiles';
import { departmentGroups } from './meetingNotify';

const UID = 'cUl4gAbCdEfGhIjKlMnOpQrStUv1';
const base = { departmentCode: 'BAN_TONG_GIAM_DOC', departmentName: 'Ban Tổng Giám đốc', entity: 'ALL', status: 'ACTIVE' };
const old = { id: 'usr-supreme-minh', fullName: 'TS. Hà Trần Minh', email: 'minh@mig.com.vn', ...base };
const live = { id: UID, fullName: 'TS. Hà Trần Minh', email: 'Minh@mig.com.vn', ...base };
const other = { id: 'usr-dept-an', fullName: 'An', email: 'an@mig.com.vn', ...base };
const ids = (list: Array<{ id: string }>) => list.map((a) => a.id);

assert.deepEqual(ids(withoutLegacyTwins([old, live, other])), [UID, 'usr-dept-an'], 'người chỉ có hồ sơ cũ thì giữ');
assert.deepEqual(ids(withoutLegacyTwins([old, live, other], [old.id])), [old.id, UID, 'usr-dept-an'], 'cuộc họp cũ đã ghi hồ sơ cũ thì vẫn hiện');
assert.deepEqual(departmentGroups(withoutLegacyTwins([old, live, other]), 'MIG')[0].uids, [UID, 'usr-dept-an'], 'mời cả phòng chỉ tính một lần');
assert.deepEqual(officeDocUids({ participantUids: ['a'], chairUid: 'b', driverUid: '', conclusions: [{ assigneeUid: 'c' }, {}] }), ['a', 'b', 'c']);
assert.deepEqual(officeDocUids(null), []);
console.log('loginProfiles: OK');
