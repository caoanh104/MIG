import assert from 'node:assert/strict';
import { assistantRoomDecision } from './roomAccess';

const base = { uid: 'u1', roomId: 'company', type: 'COMPANY', memberUids: [], role: 'STAFF', departmentCode: 'PHONG_KINH_DOANH' };

// Kênh công ty: nhân sự thường không được hỏi (không được đăng ở đó theo rules).
assert.equal(assistantRoomDecision(base).ok, false);
assert.equal(assistantRoomDecision({ ...base, role: 'SUPREME_ADMIN' }).ok, true);
assert.equal(assistantRoomDecision({ ...base, departmentCode: 'BAN_TONG_GIAM_DOC' }).ok, true);
assert.equal(assistantRoomDecision({ ...base, departmentCode: 'PHONG_HANH_CHINH_NHAN_SU' }).ok, true);
assert.equal(assistantRoomDecision({ ...base, role: 'DEPT_HEAD' }).ok, false);

// Phòng thường: phải là thành viên.
assert.equal(assistantRoomDecision({ ...base, roomId: 'g1', type: 'GROUP', memberUids: ['u1', 'u2'] }).ok, true);
assert.equal(assistantRoomDecision({ ...base, roomId: 'g1', type: 'GROUP', memberUids: ['u2'] }).ok, false);
assert.equal(assistantRoomDecision({ ...base, roomId: 'dept_X', type: 'DEPT', memberUids: ['u1'] }).ok, true);

// Phòng AI: chỉ phòng riêng của chính mình.
assert.equal(assistantRoomDecision({ ...base, roomId: 'ai_u1', type: 'AI', memberUids: ['u1'] }).ok, true);
assert.equal(assistantRoomDecision({ ...base, roomId: 'ai_u2', type: 'AI', memberUids: ['u1', 'u2'] }).ok, false);

console.log('assistant roomAccess: OK');
