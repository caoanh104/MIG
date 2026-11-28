/**
 * Rules nhắn tin (chat_rooms, messages, reads, calls, chat_ai_logs). Chạy trong npm run test:rules.
 * Hợp đồng: docs/chat/HOP_DONG_CHUNG.md
 */
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import {
  Timestamp, collection, deleteDoc, doc, getDoc, getDocs, orderBy, query, serverTimestamp, setDoc, updateDoc, where,
} from 'firebase/firestore';
import { dmKeyOf, dmRoomId } from './src/chat/types';

async function main() {
  const testEnv: RulesTestEnvironment = await initializeTestEnvironment({
    projectId: 'demo-mig-rules',
    firestore: {
      rules: readFileSync('firestore.rules', 'utf8'),
      host: '127.0.0.1',
      port: 8080,
    },
  });

  let allowed = 0;
  let denied = 0;
  const expectDeny = async (name: string, promise: Promise<unknown>) => {
    try {
      await promise;
    } catch {
      denied++;
      return;
    }
    throw new Error(`EXPECTED DENY: ${name}`);
  };
  const expectAllow = async (name: string, promise: Promise<unknown>) => {
    try {
      await promise;
      allowed++;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`EXPECTED ALLOW: ${name}\n${message}`);
    }
  };

  await testEnv.clearFirestore();

  const ctx = (uid: string, email: string, extra: Record<string, unknown> = {}) =>
    testEnv.authenticatedContext(uid, { email, email_verified: true, ...extra }).firestore();

  const guest = testEnv.unauthenticatedContext().firestore();
  const alice = ctx('alice', 'alice@mig.com.vn');
  const bob = ctx('bob', 'bob@mig.com.vn');
  const carol = ctx('carol', 'carol@mig.com.vn');
  const hr = ctx('hr', 'hr@mig.com.vn');
  const boss = ctx('boss', 'boss@mig.com.vn', { admin: true });
  const cust = ctx('cust', 'cust@khach.vn');
  const locked = ctx('locked', 'locked@mig.com.vn');
  const nobody = ctx('nobody', 'nobody@example.com');

  const now = Date.now();
  const recent = Timestamp.fromMillis(now - 60_000);
  const old = Timestamp.fromMillis(now - 20 * 60_000);

  await testEnv.withSecurityRulesDisabled(async (admin) => {
    const db = admin.firestore();
    const staff = (id: string, extra: Record<string, unknown> = {}) =>
      setDoc(doc(db, 'erp_users', id), {
        id, fullName: id, email: `${id}@mig.com.vn`, role: 'STAFF', roleCode: 'STAFF',
        accountKind: 'STAFF', departmentCode: 'PHONG_KINH_DOANH', entity: 'MIG', status: 'ACTIVE', ...extra,
      });
    await staff('alice');
    await staff('bob');
    await staff('carol');
    await staff('hr', { departmentCode: 'PHONG_HANH_CHINH_NHAN_SU' });
    await staff('boss', { role: 'SUPREME_ADMIN', roleCode: 'SUPREME_ADMIN', departmentCode: 'BAN_TONG_GIAM_DOC', entity: 'ALL' });
    await staff('locked', { status: 'LOCKED' });
    await setDoc(doc(db, 'erp_users', 'cust'), {
      id: 'cust', fullName: 'Khach', email: 'cust@khach.vn', role: 'CUSTOMER', accountKind: 'CUSTOMER', status: 'ACTIVE',
    });

    await setDoc(doc(db, 'chat_rooms', 'g1'), {
      type: 'GROUP', name: 'Nhom du an', memberUids: ['alice', 'bob', 'cust', 'locked'], adminUids: ['alice'],
      entity: 'MIG', createdBy: 'alice', createdAt: old, lastMessageAt: old,
    });
    await setDoc(doc(db, 'chat_rooms', 'company'), {
      type: 'COMPANY', name: 'Toan cong ty', createdBy: 'system', createdAt: old,
    });
    await setDoc(doc(db, 'chat_rooms', 'dept_PHONG_KINH_DOANH'), {
      type: 'DEPT', name: 'Kinh doanh', departmentCode: 'PHONG_KINH_DOANH', memberUids: ['alice', 'bob', 'carol'],
      createdBy: 'system', createdAt: old,
    });
    await setDoc(doc(db, 'chat_rooms', 'ai_alice'), {
      type: 'AI', name: 'Tro ly', memberUids: ['alice'], createdBy: 'system', createdAt: old,
    });
    await setDoc(doc(db, 'chat_rooms', 'g1', 'messages', 'm-recent'), {
      senderUid: 'alice', senderName: 'alice', kind: 'TEXT', text: 'moi gui', createdAt: recent,
    });
    await setDoc(doc(db, 'chat_rooms', 'g1', 'messages', 'm-recent2'), {
      senderUid: 'alice', senderName: 'alice', kind: 'FILE', text: 'tep',
      attachments: [{ path: 'chat/g1/m-recent2/a.pdf', name: 'a.pdf', size: 10, contentType: 'application/pdf' }],
      createdAt: recent,
    });
    await setDoc(doc(db, 'chat_rooms', 'g1', 'messages', 'm-old'), {
      senderUid: 'alice', senderName: 'alice', kind: 'TEXT', text: 'cu', createdAt: old,
    });
    await setDoc(doc(db, 'chat_rooms', 'g1', 'messages', 'm-ai'), {
      senderUid: 'mig-assistant', senderName: 'Tro ly MIG', kind: 'AI', text: '', ai: { blocks: [] }, createdAt: recent,
    });
    await setDoc(doc(db, 'chat_rooms', 'company', 'messages', 'c1'), {
      senderUid: 'hr', senderName: 'hr', kind: 'TEXT', text: 'Thong bao', createdAt: old,
    });
    await setDoc(doc(db, 'chat_rooms', 'g1', 'calls', 'call1'), {
      startedBy: 'alice', startedAt: old, participantUids: ['alice', 'bob'], livekitRoom: 'g1-call1', kind: 'AUDIO',
    });
    await setDoc(doc(db, 'chat_ai_logs', 'log1'), {
      uid: 'alice', roomId: 'ai_alice', question: 'Doanh thu?', toolsCalled: [], scope: 'PRIVATE', createdAt: old,
    });
  });

  const msg = (sender: string, extra: Record<string, unknown> = {}) => ({
    senderUid: sender, senderName: sender, kind: 'TEXT', text: 'Xin chao', createdAt: serverTimestamp(), ...extra,
  });

  // ---------- Đọc phòng ----------
  await expectAllow('thành viên đọc phòng GROUP', getDoc(doc(alice, 'chat_rooms', 'g1')));
  await expectAllow('nhân sự đọc phòng COMPANY', getDoc(doc(carol, 'chat_rooms', 'company')));
  await expectAllow('thành viên đọc phòng DEPT', getDoc(doc(carol, 'chat_rooms', 'dept_PHONG_KINH_DOANH')));
  await expectAllow('chủ phòng AI đọc phòng AI', getDoc(doc(alice, 'chat_rooms', 'ai_alice')));
  await expectAllow('mở DM chưa có của chính mình', getDoc(doc(alice, 'chat_rooms', dmRoomId('alice', 'carol'))));
  await expectDeny('mở DM chưa có của người khác', getDoc(doc(alice, 'chat_rooms', dmRoomId('bob', 'carol'))));
  await expectDeny('người ngoài phòng đọc GROUP', getDoc(doc(carol, 'chat_rooms', 'g1')));
  await expectDeny('admin không là thành viên không đọc GROUP', getDoc(doc(boss, 'chat_rooms', 'g1')));
  await expectDeny('người khác đọc phòng AI', getDoc(doc(bob, 'chat_rooms', 'ai_alice')));
  await expectDeny('khách CUSTOMER là thành viên vẫn bị chặn', getDoc(doc(cust, 'chat_rooms', 'g1')));
  await expectDeny('khách CUSTOMER đọc COMPANY', getDoc(doc(cust, 'chat_rooms', 'company')));
  await expectDeny('hồ sơ LOCKED là thành viên bị chặn', getDoc(doc(locked, 'chat_rooms', 'g1')));
  await expectDeny('tài khoản không có hồ sơ đọc COMPANY', getDoc(doc(nobody, 'chat_rooms', 'company')));
  await expectDeny('khách chưa đăng nhập đọc COMPANY', getDoc(doc(guest, 'chat_rooms', 'company')));

  // ---------- Truy vấn danh sách phòng ----------
  await expectAllow('truy vấn memberUids array-contains chính mình',
    getDocs(query(collection(alice, 'chat_rooms'), where('memberUids', 'array-contains', 'alice'), orderBy('lastMessageAt', 'desc'))));
  await expectDeny('truy vấn không có array-contains', getDocs(collection(alice, 'chat_rooms')));
  await expectDeny('truy vấn theo type COMPANY', getDocs(query(collection(alice, 'chat_rooms'), where('type', '==', 'COMPANY'))));
  await expectDeny('truy vấn array-contains uid người khác',
    getDocs(query(collection(carol, 'chat_rooms'), where('memberUids', 'array-contains', 'alice'))));
  await expectDeny('khách CUSTOMER truy vấn phòng của mình',
    getDocs(query(collection(cust, 'chat_rooms'), where('memberUids', 'array-contains', 'cust'))));

  // ---------- Đọc tin ----------
  await expectAllow('thành viên đọc tin GROUP', getDocs(collection(bob, 'chat_rooms', 'g1', 'messages')));
  await expectAllow('nhân sự đọc tin COMPANY', getDocs(collection(carol, 'chat_rooms', 'company', 'messages')));
  await expectDeny('người ngoài đọc tin GROUP', getDocs(collection(carol, 'chat_rooms', 'g1', 'messages')));
  await expectDeny('người ngoài get một tin GROUP', getDoc(doc(carol, 'chat_rooms', 'g1', 'messages', 'm-old')));
  await expectDeny('khách CUSTOMER đọc tin GROUP', getDocs(collection(cust, 'chat_rooms', 'g1', 'messages')));
  await expectDeny('hồ sơ LOCKED đọc tin GROUP', getDocs(collection(locked, 'chat_rooms', 'g1', 'messages')));
  await expectDeny('admin không là thành viên đọc tin GROUP', getDocs(collection(boss, 'chat_rooms', 'g1', 'messages')));

  // ---------- Gửi tin ----------
  await expectAllow('thành viên gửi TEXT', setDoc(doc(bob, 'chat_rooms', 'g1', 'messages', 'n1'), msg('bob', {
    mentions: ['alice'], replyTo: 'm-old',
  })));
  await expectAllow('thành viên gửi FILE đúng đường dẫn', setDoc(doc(alice, 'chat_rooms', 'g1', 'messages', 'n2'), msg('alice', {
    kind: 'FILE',
    attachments: [
      { path: 'chat/g1/n2/bao-cao.pdf', name: 'bao-cao.pdf', size: 1200, contentType: 'application/pdf' },
      { path: 'chat/g1/n2/anh.png', name: 'anh.png', size: 50, contentType: 'image/png' },
    ],
  })));
  await expectAllow('thành viên gửi RECORD', setDoc(doc(alice, 'chat_rooms', 'g1', 'messages', 'n3'), msg('alice', {
    kind: 'RECORD', record: { collection: 'erp_projects', id: 'p1', label: 'Du an 1' },
  })));
  await expectAllow('thành viên gửi vào DEPT', setDoc(doc(carol, 'chat_rooms', 'dept_PHONG_KINH_DOANH', 'messages', 'd1'), msg('carol')));
  await expectAllow('Hành chính nhân sự đăng COMPANY', setDoc(doc(hr, 'chat_rooms', 'company', 'messages', 'c2'), msg('hr')));
  await expectAllow('SUPREME_ADMIN đăng COMPANY', setDoc(doc(boss, 'chat_rooms', 'company', 'messages', 'c3'), msg('boss')));
  await expectDeny('nhân viên kinh doanh đăng COMPANY', setDoc(doc(alice, 'chat_rooms', 'company', 'messages', 'c4'), msg('alice')));
  await expectDeny('người ngoài phòng gửi tin', setDoc(doc(carol, 'chat_rooms', 'g1', 'messages', 'x1'), msg('carol')));
  await expectDeny('khách CUSTOMER gửi tin', setDoc(doc(cust, 'chat_rooms', 'g1', 'messages', 'x2'), msg('cust')));
  await expectDeny('hồ sơ LOCKED gửi tin', setDoc(doc(locked, 'chat_rooms', 'g1', 'messages', 'x3'), msg('locked')));
  await expectDeny('giả senderUid', setDoc(doc(alice, 'chat_rooms', 'g1', 'messages', 'x4'), msg('bob')));
  await expectDeny('giả trợ lý', setDoc(doc(alice, 'chat_rooms', 'g1', 'messages', 'x5'), msg('mig-assistant')));
  for (const kind of ['AI', 'CALL', 'SYSTEM']) {
    await expectDeny(`client tạo tin ${kind}`, setDoc(doc(alice, 'chat_rooms', 'g1', 'messages', `k-${kind}`), msg('alice', { kind })));
  }
  await expectDeny('createdAt không phải giờ máy chủ', setDoc(doc(alice, 'chat_rooms', 'g1', 'messages', 'x6'), msg('alice', {
    createdAt: Timestamp.fromMillis(now - 3600_000),
  })));
  await expectDeny('text quá 4000 ký tự', setDoc(doc(alice, 'chat_rooms', 'g1', 'messages', 'x7'), msg('alice', {
    text: 'a'.repeat(4001),
  })));
  await expectAllow('text đúng 4000 ký tự', setDoc(doc(alice, 'chat_rooms', 'g1', 'messages', 'x7ok'), msg('alice', {
    text: 'a'.repeat(4000),
  })));
  await expectDeny('senderName quá 120 ký tự', setDoc(doc(alice, 'chat_rooms', 'g1', 'messages', 'x8'), msg('alice', {
    senderName: 'a'.repeat(121),
  })));
  await expectDeny('tệp đính kèm sai phòng', setDoc(doc(alice, 'chat_rooms', 'g1', 'messages', 'x9'), msg('alice', {
    kind: 'FILE', attachments: [{ path: 'chat/khac/x9/a.pdf', name: 'a.pdf', size: 1, contentType: 'application/pdf' }],
  })));
  await expectDeny('tệp đính kèm sai messageId', setDoc(doc(alice, 'chat_rooms', 'g1', 'messages', 'x10'), msg('alice', {
    kind: 'FILE', attachments: [{ path: 'chat/g1/khac/a.pdf', name: 'a.pdf', size: 1, contentType: 'application/pdf' }],
  })));
  await expectDeny('tệp đính kèm thừa trường', setDoc(doc(alice, 'chat_rooms', 'g1', 'messages', 'x11'), msg('alice', {
    kind: 'FILE', attachments: [{ path: 'chat/g1/x11/a.pdf', name: 'a.pdf', size: 1, contentType: 'application/pdf', url: 'http://x' }],
  })));
  const att = (i: number) => ({ path: `chat/g1/x12/f${i}`, name: `f${i}`, size: 1, contentType: 'text/plain' });
  await expectDeny('quá 10 tệp đính kèm', setDoc(doc(alice, 'chat_rooms', 'g1', 'messages', 'x12'), msg('alice', {
    kind: 'FILE', attachments: Array.from({ length: 11 }, (_, i) => att(i)),
  })));
  await expectDeny('quá 50 mentions', setDoc(doc(alice, 'chat_rooms', 'g1', 'messages', 'x13'), msg('alice', {
    mentions: Array.from({ length: 51 }, (_, i) => `u${i}`),
  })));
  await expectDeny('trường lạ trong tin', setDoc(doc(alice, 'chat_rooms', 'g1', 'messages', 'x14'), msg('alice', {
    ai: { blocks: [] },
  })));
  await expectDeny('thẻ hồ sơ sai hình dạng', setDoc(doc(alice, 'chat_rooms', 'g1', 'messages', 'x15'), msg('alice', {
    kind: 'RECORD', record: { collection: 'erp_projects' },
  })));
  await expectDeny('client gửi vào phòng AI', setDoc(doc(alice, 'chat_rooms', 'ai_alice', 'messages', 'x16'), msg('alice')));
  await expectDeny('gửi vào phòng không tồn tại', setDoc(doc(alice, 'chat_rooms', 'khong-co', 'messages', 'x17'), msg('alice')));

  // ---------- Thu hồi, sửa, giao việc ----------
  await expectDeny('người khác sửa tin', updateDoc(doc(bob, 'chat_rooms', 'g1', 'messages', 'm-recent'), {
    text: 'sua ho', editedAt: serverTimestamp(),
  }));
  await expectDeny('người khác thu hồi tin', updateDoc(doc(bob, 'chat_rooms', 'g1', 'messages', 'm-recent'), {
    recalledAt: serverTimestamp(), text: '',
  }));
  await expectDeny('sửa tin sau 15 phút', updateDoc(doc(alice, 'chat_rooms', 'g1', 'messages', 'm-old'), {
    text: 'muon', editedAt: serverTimestamp(),
  }));
  await expectDeny('thu hồi sau 15 phút', updateDoc(doc(alice, 'chat_rooms', 'g1', 'messages', 'm-old'), {
    recalledAt: serverTimestamp(), text: '',
  }));
  await expectDeny('sửa kèm đổi kind', updateDoc(doc(alice, 'chat_rooms', 'g1', 'messages', 'm-recent'), {
    text: 'moi', editedAt: serverTimestamp(), kind: 'SYSTEM',
  }));
  await expectDeny('editedAt không phải giờ máy chủ', updateDoc(doc(alice, 'chat_rooms', 'g1', 'messages', 'm-recent'), {
    text: 'moi', editedAt: Timestamp.fromMillis(now),
  }));
  await expectAllow('người gửi sửa trong 15 phút', updateDoc(doc(alice, 'chat_rooms', 'g1', 'messages', 'm-recent'), {
    text: 'da sua', editedAt: serverTimestamp(),
  }));
  await expectDeny('thu hồi mà vẫn giữ tệp', updateDoc(doc(alice, 'chat_rooms', 'g1', 'messages', 'm-recent2'), {
    recalledAt: serverTimestamp(), text: '',
  }));
  await expectAllow('người gửi thu hồi trong 15 phút', updateDoc(doc(alice, 'chat_rooms', 'g1', 'messages', 'm-recent2'), {
    recalledAt: serverTimestamp(), text: '', attachments: [],
  }));
  await expectDeny('sửa tin đã thu hồi', updateDoc(doc(alice, 'chat_rooms', 'g1', 'messages', 'm-recent2'), {
    text: 'hoi lai', editedAt: serverTimestamp(),
  }));
  await expectDeny('người khác đặt taskId', updateDoc(doc(bob, 'chat_rooms', 'g1', 'messages', 'm-old'), { taskId: 't1' }));
  await expectAllow('người gửi đặt taskId', updateDoc(doc(alice, 'chat_rooms', 'g1', 'messages', 'm-old'), { taskId: 't1' }));
  await expectDeny('đặt taskId lần hai', updateDoc(doc(alice, 'chat_rooms', 'g1', 'messages', 'm-old'), { taskId: 't2' }));
  await expectDeny('xoá tin', deleteDoc(doc(alice, 'chat_rooms', 'g1', 'messages', 'm-recent')));
  await expectDeny('sửa tin của trợ lý', updateDoc(doc(alice, 'chat_rooms', 'g1', 'messages', 'm-ai'), { taskId: 't3' }));

  // ---------- Tạo phòng ----------
  const dmAC = dmKeyOf('alice', 'carol');
  const dm = (key: string, members: string[], extra: Record<string, unknown> = {}) => ({
    type: 'DM', name: '', memberUids: members, dmKey: key, entity: 'MIG',
    createdBy: 'alice', createdAt: serverTimestamp(), lastMessageAt: serverTimestamp(), ...extra,
  });
  await expectDeny('DM dmKey không sắp xếp', setDoc(doc(alice, 'chat_rooms', 'dm_carol_alice'), dm('carol_alice', ['alice', 'carol'])));
  await expectDeny('DM roomId không khớp dmKey', setDoc(doc(alice, 'chat_rooms', 'dm_khac'), dm(dmAC, ['alice', 'carol'])));
  await expectDeny('DM không có mình', setDoc(doc(alice, 'chat_rooms', dmRoomId('bob', 'carol')),
    dm(dmKeyOf('bob', 'carol'), ['bob', 'carol'])));
  await expectDeny('DM ba người', setDoc(doc(alice, 'chat_rooms', 'dm_' + dmAC), dm(dmAC, ['alice', 'carol', 'bob'])));
  await expectDeny('DM với chính mình', setDoc(doc(alice, 'chat_rooms', 'dm_alice_alice'), dm('alice_alice', ['alice', 'alice'])));
  await expectDeny('DM createdBy người khác', setDoc(doc(alice, 'chat_rooms', 'dm_' + dmAC), dm(dmAC, ['alice', 'carol'], { createdBy: 'carol' })));
  await expectDeny('DM có tên', setDoc(doc(alice, 'chat_rooms', 'dm_' + dmAC), dm(dmAC, ['alice', 'carol'], { name: 'X' })));
  await expectDeny('khách CUSTOMER tạo DM', setDoc(doc(cust, 'chat_rooms', dmRoomId('cust', 'alice')),
    dm(dmKeyOf('cust', 'alice'), ['alice', 'cust'], { createdBy: 'cust' })));
  await expectAllow('tạo DM đúng dmKey', setDoc(doc(alice, 'chat_rooms', dmRoomId('alice', 'carol')), dm(dmAC, ['alice', 'carol'])));

  const group = (extra: Record<string, unknown> = {}) => ({
    type: 'GROUP', name: 'Nhom moi', memberUids: ['alice', 'carol'], adminUids: ['alice'], entity: 'MIG',
    createdBy: 'alice', createdAt: serverTimestamp(), lastMessageAt: serverTimestamp(), ...extra,
  });
  await expectAllow('tạo GROUP', setDoc(doc(alice, 'chat_rooms', 'g2'), group()));
  await expectDeny('GROUP người tạo không là admin', setDoc(doc(alice, 'chat_rooms', 'g3'), group({ adminUids: ['carol'] })));
  await expectDeny('GROUP người tạo không là thành viên', setDoc(doc(alice, 'chat_rooms', 'g4'), group({ memberUids: ['carol'], adminUids: ['carol'] })));
  await expectDeny('GROUP admin ngoài danh sách thành viên', setDoc(doc(alice, 'chat_rooms', 'g5'), group({ adminUids: ['alice', 'bob'] })));
  await expectDeny('GROUP tên quá 120 ký tự', setDoc(doc(alice, 'chat_rooms', 'g6'), group({ name: 'a'.repeat(121) })));
  await expectDeny('GROUP quá 300 thành viên', setDoc(doc(alice, 'chat_rooms', 'g7'),
    group({ memberUids: ['alice', ...Array.from({ length: 300 }, (_, i) => `u${i}`)] })));
  await expectDeny('GROUP chiếm id dm_', setDoc(doc(alice, 'chat_rooms', 'dm_x_y'), group()));
  await expectDeny('GROUP chiếm id ai_', setDoc(doc(alice, 'chat_rooms', 'ai_carol'), group()));
  await expectDeny('GROUP chiếm id dept_', setDoc(doc(alice, 'chat_rooms', 'dept_MOI'), group()));
  await expectDeny('GROUP createdAt sai', setDoc(doc(alice, 'chat_rooms', 'g8'), group({ createdAt: Timestamp.fromMillis(now) })));
  await expectDeny('client tạo phòng DEPT', setDoc(doc(alice, 'chat_rooms', 'dept_X'), group({ type: 'DEPT', departmentCode: 'X' })));
  await expectDeny('client tạo phòng COMPANY', setDoc(doc(boss, 'chat_rooms', 'company'), {
    type: 'COMPANY', name: 'Cong ty', createdBy: 'boss', createdAt: serverTimestamp(),
  }));
  await expectDeny('client tạo phòng AI', setDoc(doc(bob, 'chat_rooms', 'ai_bob'), {
    type: 'AI', name: 'Tro ly', memberUids: ['bob'], createdBy: 'bob', createdAt: serverTimestamp(),
  }));

  // ---------- Sửa phòng ----------
  await expectAllow('thành viên ghim tin và cập nhật tin cuối', updateDoc(doc(bob, 'chat_rooms', 'g1'), {
    pinnedMessageIds: ['m-old'], lastMessageAt: serverTimestamp(), lastMessagePreview: 'Xin chao',
  }));
  await expectDeny('lastMessageAt không phải giờ máy chủ', updateDoc(doc(bob, 'chat_rooms', 'g1'), {
    lastMessageAt: Timestamp.fromMillis(now + 86400_000),
  }));
  await expectDeny('quá 20 tin ghim', updateDoc(doc(bob, 'chat_rooms', 'g1'), {
    pinnedMessageIds: Array.from({ length: 21 }, (_, i) => `m${i}`),
  }));
  await expectDeny('preview quá 140 ký tự', updateDoc(doc(bob, 'chat_rooms', 'g1'), { lastMessagePreview: 'a'.repeat(141) }));
  await expectDeny('thành viên thường đổi tên nhóm', updateDoc(doc(bob, 'chat_rooms', 'g1'), { name: 'Doi ten' }));
  await expectDeny('thành viên thường tự thêm người', updateDoc(doc(bob, 'chat_rooms', 'g1'), {
    memberUids: ['alice', 'bob', 'cust', 'locked', 'carol'],
  }));
  await expectAllow('admin nhóm đổi tên và thêm thành viên', updateDoc(doc(alice, 'chat_rooms', 'g1'), {
    name: 'Nhom da doi', memberUids: ['alice', 'bob', 'cust', 'locked', 'hr'],
  }));
  await expectDeny('admin nhóm đổi type', updateDoc(doc(alice, 'chat_rooms', 'g1'), { type: 'COMPANY' }));
  await expectDeny('admin nhóm đổi createdBy', updateDoc(doc(alice, 'chat_rooms', 'g1'), { createdBy: 'bob' }));
  await expectDeny('người ngoài ghim tin', updateDoc(doc(carol, 'chat_rooms', 'g1'), { pinnedMessageIds: [] }));
  await expectDeny('thành viên DEPT tự sửa memberUids', updateDoc(doc(alice, 'chat_rooms', 'dept_PHONG_KINH_DOANH'), {
    memberUids: ['alice'],
  }));
  await expectDeny('nhân viên thường ghim tin COMPANY', updateDoc(doc(carol, 'chat_rooms', 'company'), { pinnedMessageIds: ['c1'] }));
  await expectAllow('người được đăng cập nhật tin cuối COMPANY', updateDoc(doc(hr, 'chat_rooms', 'company'), {
    lastMessageAt: serverTimestamp(), lastMessagePreview: 'Thong bao',
  }));
  await expectDeny('xoá phòng', deleteDoc(doc(alice, 'chat_rooms', 'g2')));

  // ---------- reads ----------
  await expectAllow('tự ghi reads của mình', setDoc(doc(alice, 'chat_rooms', 'g1', 'reads', 'alice'), {
    lastReadAt: serverTimestamp(), muted: false,
  }));
  await expectAllow('tự tắt thông báo', updateDoc(doc(alice, 'chat_rooms', 'g1', 'reads', 'alice'), { muted: true }));
  await expectAllow('thành viên đọc reads người khác', getDoc(doc(bob, 'chat_rooms', 'g1', 'reads', 'alice')));
  await expectDeny('ghi reads của người khác', setDoc(doc(alice, 'chat_rooms', 'g1', 'reads', 'bob'), {
    lastReadAt: serverTimestamp(), muted: false,
  }));
  await expectDeny('lastReadAt không phải giờ máy chủ', setDoc(doc(bob, 'chat_rooms', 'g1', 'reads', 'bob'), {
    lastReadAt: Timestamp.fromMillis(now), muted: false,
  }));
  await expectDeny('người ngoài đọc reads', getDoc(doc(carol, 'chat_rooms', 'g1', 'reads', 'alice')));
  await expectDeny('người ngoài ghi reads phòng', setDoc(doc(carol, 'chat_rooms', 'g1', 'reads', 'carol'), {
    lastReadAt: serverTimestamp(),
  }));

  // ---------- calls, chat_ai_logs ----------
  await expectAllow('thành viên đọc cuộc gọi', getDoc(doc(bob, 'chat_rooms', 'g1', 'calls', 'call1')));
  await expectDeny('người ngoài đọc cuộc gọi', getDoc(doc(carol, 'chat_rooms', 'g1', 'calls', 'call1')));
  await expectDeny('client ghi cuộc gọi', setDoc(doc(alice, 'chat_rooms', 'g1', 'calls', 'call2'), {
    startedBy: 'alice', startedAt: serverTimestamp(), participantUids: ['alice'], livekitRoom: 'x', kind: 'AUDIO',
  }));
  await expectDeny('client sửa cuộc gọi', updateDoc(doc(alice, 'chat_rooms', 'g1', 'calls', 'call1'), { endedAt: serverTimestamp() }));
  await expectAllow('admin đọc nhật ký trợ lý', getDoc(doc(boss, 'chat_ai_logs', 'log1')));
  await expectAllow('admin liệt kê nhật ký trợ lý', getDocs(collection(boss, 'chat_ai_logs')));
  await expectDeny('nhân viên đọc nhật ký trợ lý của mình', getDoc(doc(alice, 'chat_ai_logs', 'log1')));
  await expectDeny('admin ghi nhật ký trợ lý', setDoc(doc(boss, 'chat_ai_logs', 'log2'), {
    uid: 'boss', roomId: 'ai_boss', question: 'x', toolsCalled: [], scope: 'PRIVATE', createdAt: serverTimestamp(),
  }));

  await testEnv.cleanup();
  console.log(`chat.rules.test.ts: all assertions passed (${allowed} allow, ${denied} deny)`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
