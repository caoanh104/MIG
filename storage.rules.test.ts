/**
 * Chạy: npm run test:rules
 * Storage rules không gọi firestore.get/exists (MIG dùng CSDL Firestore có tên).
 * Quyền dựa trên đăng nhập, claim và metadata uploaderUid/ticketId.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';

const BUCKET = 'gs://mig-enterprise-support';
const MAX_BYTES = 100 * 1024 * 1024;
const TICKET = 'GY-0042';
const OWN_FILE = `mig-support/${TICKET}/file12345678`;
const UPLOADER = 'uploader-1';

const ALLOWED_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/heic',
  'image/heif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
] as const;

function uploadMeta(uid: string, ticketId: string, contentType = 'image/png') {
  return {
    contentType,
    customMetadata: { uploaderUid: uid, ticketId },
  };
}

async function main() {
  const rulesSource = readFileSync('storage.rules', 'utf8');
  assert.doesNotMatch(rulesSource, /firestore\s*\.\s*get\s*\(/);
  assert.doesNotMatch(rulesSource, /firestore\s*\.\s*exists\s*\(/);

  const testEnv: RulesTestEnvironment = await initializeTestEnvironment({
    projectId: 'demo-mig-rules',
    storage: {
      rules: rulesSource,
      host: '127.0.0.1',
      port: 9199,
    },
  });

  const expectDeny = async (name: string, promise: Promise<unknown>) => {
    try {
      await promise;
      throw new Error(`EXPECTED DENY: ${name}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.startsWith('EXPECTED DENY')) throw error;
      const code = (error as { code?: string }).code || '';
      const allowed = ['storage/unauthorized', 'storage/unauthenticated'];
      if (!allowed.some((item) => code.includes(item) || message.includes(item))) {
        throw new Error(`EXPECTED DENY ${name} but got ${code || message}`);
      }
    }
  };

  const expectAllow = async (name: string, promise: Promise<unknown>) => {
    try {
      await promise;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const code = (error as { code?: string }).code || '';
      throw new Error(`EXPECTED ALLOW: ${name}\n${code} ${message}`);
    }
  };

  const storage = (uid: string, claims: Record<string, unknown> = {}) =>
    testEnv.authenticatedContext(uid, {
      email: `${uid}@qa.invalid`,
      email_verified: true,
      ...claims,
    }).storage(BUCKET);

  try {
    await testEnv.clearStorage();

    const guest = testEnv.unauthenticatedContext().storage(BUCKET);
    const uploader = storage(UPLOADER);
    const other = storage('other-staff');
    const support = storage('support-1', { support: true });
    const admin = storage('admin-1', { admin: true });
    const office = storage('office-1', { departmentCode: 'BAN_TONG_GIAM_DOC' });
    const otherDept = storage('dept-1', { departmentCode: 'PHONG_KINH_DOANH', role: 'DEPT_HEAD' });
    const roleSupport = storage('role-support', { role: 'SUPPORT' });
    const supreme = storage('supreme-1', { role: 'SUPREME_ADMIN' });
    const vendorEmail = testEnv.authenticatedContext('vendor-email', {
      email: 'admin@mig.com.vn',
      email_verified: true,
    }).storage(BUCKET);
    const vendorGmail = testEnv.authenticatedContext('vendor-gmail', {
      email: 'caoanh104@gmail.com',
      email_verified: true,
    }).storage(BUCKET);
    const unverifiedVendor = testEnv.authenticatedContext('vendor-unverified', {
      email: 'admin@mig.com.vn',
      email_verified: false,
    }).storage(BUCKET);
    const lockedUploader = storage(UPLOADER, { locked: true });
    const lockedAdmin = storage('locked-admin', { admin: true, locked: true });
    const lockedSupport = storage('locked-support', { support: true, locked: true });

    await expectDeny(
      'anonymous cannot write outside the support path',
      guest.ref('other-app/secret.txt').putString('no')
    );
    await expectDeny(
      'anonymous cannot create a support file',
      guest.ref(OWN_FILE).putString('x', 'raw', uploadMeta(UPLOADER, TICKET))
    );
    await expectDeny('anonymous cannot read a support file', guest.ref(OWN_FILE).getMetadata());
    await expectDeny('anonymous cannot delete a support file', guest.ref(OWN_FILE).delete());

    await expectDeny(
      'staff cannot write another app path',
      other.ref('profiles/avatar.png').putString('no', 'raw', uploadMeta('other-staff', TICKET))
    );
    await expectDeny(
      'nested path under a ticket is denied',
      uploader.ref(`mig-support/${TICKET}/file123456/extra.png`).putString('x', 'raw', uploadMeta(UPLOADER, TICKET))
    );
    await expectDeny(
      'disallowed content type is denied',
      uploader.ref(`mig-support/${TICKET}/plain12345`).putString('no', 'raw', uploadMeta(UPLOADER, TICKET, 'text/plain'))
    );
    await expectDeny(
      'image/jpg is not an allowed type',
      uploader.ref(`mig-support/${TICKET}/jpgalias1`).putString('no', 'raw', uploadMeta(UPLOADER, TICKET, 'image/jpg'))
    );
    await expectDeny(
      'missing content type is denied',
      uploader.ref(`mig-support/${TICKET}/notype1234`).putString('no', 'raw', {
        customMetadata: { uploaderUid: UPLOADER, ticketId: TICKET },
      })
    );
    await expectDeny(
      'other staff cannot spoof uploaderUid',
      other.ref(`mig-support/${TICKET}/spoof123456`).putString('x', 'raw', uploadMeta(UPLOADER, TICKET))
    );
    await expectDeny(
      'ticketId metadata must match the path segment',
      uploader.ref(`mig-support/${TICKET}/mismatch12`).putString('x', 'raw', uploadMeta(UPLOADER, 'GY-0001'))
    );
    await expectDeny(
      'missing uploader metadata is denied',
      uploader.ref(`mig-support/${TICKET}/nometa1234`).putString('x', 'raw', { contentType: 'image/png' })
    );
    await expectDeny(
      'ticket id shorter than 4 digits is denied',
      uploader.ref('mig-support/GY-123/shortid123').putString('x', 'raw', uploadMeta(UPLOADER, 'GY-123'))
    );
    await expectDeny(
      'ticket id longer than 8 digits is denied',
      uploader.ref('mig-support/GY-123456789/longid1234').putString('x', 'raw', uploadMeta(UPLOADER, 'GY-123456789'))
    );
    await expectDeny(
      'non GY ticket id is denied',
      uploader.ref('mig-support/XX-0001/badticket1').putString('x', 'raw', uploadMeta(UPLOADER, 'XX-0001'))
    );
    await expectDeny(
      'file id shorter than 8 characters is denied',
      uploader.ref(`mig-support/${TICKET}/abc1234`).putString('x', 'raw', uploadMeta(UPLOADER, TICKET))
    );
    await expectDeny(
      'file id longer than 160 characters is denied',
      uploader.ref(`mig-support/${TICKET}/${'a'.repeat(161)}`).putString('x', 'raw', uploadMeta(UPLOADER, TICKET))
    );
    await expectDeny(
      'file id with invalid characters is denied',
      uploader.ref(`mig-support/${TICKET}/file 1234`).putString('x', 'raw', uploadMeta(UPLOADER, TICKET))
    );
    await expectDeny(
      'empty file is denied',
      uploader.ref(`mig-support/${TICKET}/emptyfile1`).put(new Uint8Array(0), uploadMeta(UPLOADER, TICKET))
    );
    await expectDeny(
      'file of 100MB is denied',
      uploader.ref(`mig-support/${TICKET}/toobigfile1`).put(new Uint8Array(MAX_BYTES), uploadMeta(UPLOADER, TICKET))
    );
    await expectDeny(
      'locked claim cannot create',
      lockedUploader.ref(`mig-support/${TICKET}/lockedfile1`).putString('x', 'raw', uploadMeta(UPLOADER, TICKET))
    );

    await expectAllow(
      'uploader can create a png under 100MB',
      uploader.ref(OWN_FILE).putString('png-bytes', 'raw', uploadMeta(UPLOADER, TICKET, 'image/png'))
    );
    for (const [index, contentType] of ALLOWED_TYPES.entries()) {
      const fileId = `type${index}ok`.padEnd(8, 'x');
      await expectAllow(
        `uploader can create ${contentType}`,
        uploader.ref(`mig-support/${TICKET}/${fileId}`).putString('a', 'raw', uploadMeta(UPLOADER, TICKET, contentType))
      );
    }
    await expectAllow(
      'ticket id of 8 digits is allowed',
      uploader.ref('mig-support/GY-12345678/eight12345').putString('a', 'raw', uploadMeta(UPLOADER, 'GY-12345678'))
    );
    await expectAllow(
      'ticket id of 4 digits is allowed',
      uploader.ref('mig-support/GY-0001/four12345').putString('a', 'raw', uploadMeta(UPLOADER, 'GY-0001'))
    );
    await expectAllow(
      'file id of 160 characters is allowed',
      uploader.ref(`mig-support/${TICKET}/${'b'.repeat(160)}`).putString('a', 'raw', uploadMeta(UPLOADER, TICKET))
    );
    await expectAllow(
      'other staff can create with their own uploaderUid',
      other.ref(`mig-support/${TICKET}/otherfile1`).putString('a', 'raw', uploadMeta('other-staff', TICKET))
    );

    const ownMeta = await uploader.ref(OWN_FILE).getMetadata();
    assert.equal(ownMeta.customMetadata?.uploaderUid, UPLOADER);
    assert.equal(ownMeta.customMetadata?.ticketId, TICKET);
    await expectAllow('uploader can read own file', uploader.ref(OWN_FILE).getMetadata());

    await expectDeny('other staff cannot read a file they did not upload', other.ref(OWN_FILE).getMetadata());
    await expectDeny('dept head of another department cannot read', otherDept.ref(OWN_FILE).getMetadata());
    await expectDeny('unverified vendor email cannot read', unverifiedVendor.ref(OWN_FILE).getMetadata());
    await expectDeny('locked uploader cannot read own file', lockedUploader.ref(OWN_FILE).getMetadata());
    await expectDeny('locked support claim cannot read', lockedSupport.ref(OWN_FILE).getMetadata());
    await expectDeny('locked admin claim cannot read', lockedAdmin.ref(OWN_FILE).getMetadata());

    await expectAllow('support claim can read', support.ref(OWN_FILE).getMetadata());
    await expectAllow('admin claim can read', admin.ref(OWN_FILE).getMetadata());
    await expectAllow('role SUPPORT can read', roleSupport.ref(OWN_FILE).getMetadata());
    await expectAllow('role SUPREME_ADMIN can read', supreme.ref(OWN_FILE).getMetadata());
    await expectAllow('verified admin@mig.com.vn can read', vendorEmail.ref(OWN_FILE).getMetadata());
    await expectAllow('verified caoanh104@gmail.com can read', vendorGmail.ref(OWN_FILE).getMetadata());
    await expectAllow('departmentCode BAN_TONG_GIAM_DOC can read', office.ref(OWN_FILE).getMetadata());

    // Storage rules: `update` is a metadata change. Replacing bytes is `create`.
    await expectDeny(
      'uploader cannot update metadata',
      uploader.ref(OWN_FILE).updateMetadata({ customMetadata: { uploaderUid: UPLOADER, ticketId: TICKET } })
    );
    await expectDeny(
      'admin cannot update metadata',
      admin.ref(OWN_FILE).updateMetadata({ contentType: 'image/jpeg' })
    );
    await expectDeny(
      'support cannot update metadata',
      support.ref(OWN_FILE).updateMetadata({ contentType: 'image/webp' })
    );
    await expectDeny(
      'BAN_TONG_GIAM_DOC cannot update metadata',
      office.ref(OWN_FILE).updateMetadata({ contentType: 'image/png' })
    );
    await expectDeny(
      'locked admin cannot update metadata',
      lockedAdmin.ref(OWN_FILE).updateMetadata({ contentType: 'image/png' })
    );

    await expectDeny('uploader cannot delete', uploader.ref(OWN_FILE).delete());
    await expectDeny('other staff cannot delete', other.ref(OWN_FILE).delete());
    await expectDeny('support claim cannot delete', support.ref(OWN_FILE).delete());
    await expectDeny('role SUPPORT cannot delete', roleSupport.ref(OWN_FILE).delete());
    await expectDeny('role SUPREME_ADMIN cannot delete without admin claim', supreme.ref(OWN_FILE).delete());
    await expectDeny('vendor email cannot delete', vendorEmail.ref(OWN_FILE).delete());
    await expectDeny('BAN_TONG_GIAM_DOC cannot delete', office.ref(OWN_FILE).delete());
    await expectDeny('locked admin cannot delete', lockedAdmin.ref(OWN_FILE).delete());
    await expectAllow('admin claim can delete', admin.ref(OWN_FILE).delete());
    await expectDeny('anonymous cannot list the bucket', guest.ref('').listAll());
    await expectDeny('staff cannot read an unrelated object path', other.ref('profiles/avatar.png').getMetadata());

    console.log('storage.rules.test.ts: passed');
  } finally {
    await testEnv.cleanup();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
