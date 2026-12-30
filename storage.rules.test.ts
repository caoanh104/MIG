/**
 * Chạy: npm run test:rules
 * Storage rules không gọi firestore.get/exists (MIG dùng CSDL Firestore có tên).
 * Create cần claim migUploadTicket do grantSupportUpload cấp, đúng uid, email đã xác minh
 * hoặc support/admin, và metadata uploaderUid/ticketId.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';

const BUCKET = 'gs://mig-enterprise-support';
const MAX_BYTES = 100 * 1024 * 1024;
const TICKET = 'GY-0042';
const UPLOADER = 'uploader-1';
const at = (uid: string, ticketId: string, fileId: string) => `mig-support/${ticketId}/${uid}/${fileId}`;
const OWN_FILE = at(UPLOADER, TICKET, 'file12345678');
const LEGACY_FILE = `mig-support/${TICKET}/legacyfile1`;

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
  assert.match(rulesSource, /migUploadTicket/);
  assert.match(rulesSource, /migUploadOrder/);
  assert.match(rulesSource, /mig-ncr/);
  assert.match(rulesSource, /migNcrUp/);
  assert.match(rulesSource, /migNcrRd/);
  assert.match(rulesSource, /mig-pcost/);
  assert.match(rulesSource, /migPcostUp/);
  assert.match(rulesSource, /migPcostRdScope/);
  assert.match(rulesSource, /mig-rfq/);
  assert.match(rulesSource, /migRfqUp/);
  assert.match(rulesSource, /migRfqRd/);
  assert.match(rulesSource, /mig-hr/);
  assert.match(rulesSource, /migHrUp/);
  assert.match(rulesSource, /migHrRd/);
  assert.match(rulesSource, /email_verified/);
  assert.match(rulesSource, /uid == request\.auth\.uid/);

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

  const storageFor = (uid: string, ticketId: string, claims: Record<string, unknown> = {}) =>
    testEnv.authenticatedContext(uid, {
      email: `${uid}@qa.invalid`,
      email_verified: true,
      migUploadTicket: ticketId,
      migUploadExp: Date.now() + 15 * 60 * 1000,
      ...claims,
    }).storage(BUCKET);
  const storage = (uid: string, claims: Record<string, unknown> = {}) => storageFor(uid, TICKET, claims);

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
      uploader.ref(`mig-support/${TICKET}/${UPLOADER}/file123456/extra.png`).putString('x', 'raw', uploadMeta(UPLOADER, TICKET))
    );
    await expectDeny(
      'disallowed content type is denied',
      uploader.ref(`mig-support/${TICKET}/${UPLOADER}/plain12345`).putString('no', 'raw', uploadMeta(UPLOADER, TICKET, 'text/plain'))
    );
    await expectDeny(
      'image/jpg is not an allowed type',
      uploader.ref(`mig-support/${TICKET}/${UPLOADER}/jpgalias1`).putString('no', 'raw', uploadMeta(UPLOADER, TICKET, 'image/jpg'))
    );
    await expectDeny(
      'missing content type is denied',
      uploader.ref(`mig-support/${TICKET}/${UPLOADER}/notype1234`).putString('no', 'raw', {
        customMetadata: { uploaderUid: UPLOADER, ticketId: TICKET },
      })
    );
    await expectDeny(
      'other staff cannot spoof uploaderUid',
      other.ref(`mig-support/${TICKET}/${UPLOADER}/spoof123456`).putString('x', 'raw', uploadMeta(UPLOADER, TICKET))
    );
    await expectDeny(
      'ticketId metadata must match the path segment',
      uploader.ref(`mig-support/${TICKET}/${UPLOADER}/mismatch12`).putString('x', 'raw', uploadMeta(UPLOADER, 'GY-0001'))
    );
    await expectDeny(
      'missing uploader metadata is denied',
      uploader.ref(`mig-support/${TICKET}/${UPLOADER}/nometa1234`).putString('x', 'raw', { contentType: 'image/png' })
    );
    await expectDeny(
      'ticket id shorter than 4 digits is denied',
      storageFor(UPLOADER, 'GY-123').ref(at(UPLOADER, 'GY-123', 'shortid123')).putString('x', 'raw', uploadMeta(UPLOADER, 'GY-123'))
    );
    await expectDeny(
      'ticket id longer than 8 digits is denied',
      storageFor(UPLOADER, 'GY-123456789').ref(at(UPLOADER, 'GY-123456789', 'longid1234')).putString('x', 'raw', uploadMeta(UPLOADER, 'GY-123456789'))
    );
    await expectDeny(
      'non GY ticket id is denied',
      storageFor(UPLOADER, 'XX-0001').ref(at(UPLOADER, 'XX-0001', 'badticket1')).putString('x', 'raw', uploadMeta(UPLOADER, 'XX-0001'))
    );
    await expectDeny(
      'file id shorter than 8 characters is denied',
      uploader.ref(`mig-support/${TICKET}/${UPLOADER}/abc1234`).putString('x', 'raw', uploadMeta(UPLOADER, TICKET))
    );
    await expectDeny(
      'file id longer than 160 characters is denied',
      uploader.ref(`mig-support/${TICKET}/${UPLOADER}/${'a'.repeat(161)}`).putString('x', 'raw', uploadMeta(UPLOADER, TICKET))
    );
    await expectDeny(
      'file id with invalid characters is denied',
      uploader.ref(`mig-support/${TICKET}/${UPLOADER}/file 1234`).putString('x', 'raw', uploadMeta(UPLOADER, TICKET))
    );
    await expectDeny(
      'empty file is denied',
      uploader.ref(`mig-support/${TICKET}/${UPLOADER}/emptyfile1`).put(new Uint8Array(0), uploadMeta(UPLOADER, TICKET))
    );
    await expectDeny(
      'file of 100MB is denied',
      uploader.ref(`mig-support/${TICKET}/${UPLOADER}/toobigfile1`).put(new Uint8Array(MAX_BYTES), uploadMeta(UPLOADER, TICKET))
    );
    await expectDeny(
      'locked claim cannot create',
      lockedUploader.ref(`mig-support/${TICKET}/${UPLOADER}/lockedfile1`).putString('x', 'raw', uploadMeta(UPLOADER, TICKET))
    );

    await expectAllow(
      'uploader can create a png under 100MB',
      uploader.ref(OWN_FILE).putString('png-bytes', 'raw', uploadMeta(UPLOADER, TICKET, 'image/png'))
    );
    for (const [index, contentType] of ALLOWED_TYPES.entries()) {
      const fileId = `type${index}ok`.padEnd(8, 'x');
      await expectAllow(
        `uploader can create ${contentType}`,
        uploader.ref(`mig-support/${TICKET}/${UPLOADER}/${fileId}`).putString('a', 'raw', uploadMeta(UPLOADER, TICKET, contentType))
      );
    }
    const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    const MB20 = 20 * 1024 * 1024;
    for (const [ext, contentType] of [
      ['xlsx', XLSX], ['xls', 'application/vnd.ms-excel'], ['docx', DOCX], ['pdf', 'application/pdf'], ['csv', 'text/csv'],
    ]) {
      await expectAllow(
        `uploader can create a ${ext} document`,
        uploader.ref(at(UPLOADER, TICKET, `tailieu01-so.${ext}`)).putString('a', 'raw', uploadMeta(UPLOADER, TICKET, contentType))
      );
      await expectDeny(
        `${ext} content type with another extension is denied`,
        uploader.ref(at(UPLOADER, TICKET, `tailieu02-${ext}.txt`)).putString('a', 'raw', uploadMeta(UPLOADER, TICKET, contentType))
      );
    }
    await expectAllow(
      'document of exactly 20MB is allowed',
      uploader.ref(at(UPLOADER, TICKET, 'tailieu03-so.xlsx')).put(new Uint8Array(MB20), uploadMeta(UPLOADER, TICKET, XLSX))
    );
    await expectDeny(
      'document over 20MB is denied',
      uploader.ref(at(UPLOADER, TICKET, 'tailieu04-so.xlsx')).put(new Uint8Array(MB20 + 1), uploadMeta(UPLOADER, TICKET, XLSX))
    );
    await expectDeny(
      'document without a ticket grant is denied',
      testEnv.authenticatedContext(UPLOADER, { email: 'uploader@qa.invalid', email_verified: true })
        .storage(BUCKET).ref(at(UPLOADER, TICKET, 'tailieu05-so.xlsx')).putString('a', 'raw', uploadMeta(UPLOADER, TICKET, XLSX))
    );
    for (const [name, contentType] of [
      ['macro.xlsm', XLSX], ['macro.xlsm', 'application/vnd.ms-excel.sheet.macroEnabled.12'], ['macro.docm', DOCX],
      ['trang.html', 'text/html'], ['trang.html', 'image/png'], ['TRANG.HTML', 'image/png'],
      ['so.xlsx', 'image/png'], ['SO.PDF', 'video/mp4'], ['hinh.svg', 'image/svg+xml'], ['hinh.svg', 'image/png'], ['cai.exe', 'application/pdf'], ['cai.exe', 'image/png'],
    ]) {
      await expectDeny(
        `${name} as ${contentType} is denied`,
        uploader.ref(at(UPLOADER, TICKET, `chan00001-${name}`)).putString('a', 'raw', uploadMeta(UPLOADER, TICKET, contentType))
      );
    }
    await expectAllow(
      'ticket id of 8 digits is allowed',
      storageFor(UPLOADER, 'GY-12345678').ref(at(UPLOADER, 'GY-12345678', 'eight12345')).putString('a', 'raw', uploadMeta(UPLOADER, 'GY-12345678'))
    );
    await expectAllow(
      'ticket id of 4 digits is allowed',
      storageFor(UPLOADER, 'GY-0001').ref(at(UPLOADER, 'GY-0001', 'four12345')).putString('a', 'raw', uploadMeta(UPLOADER, 'GY-0001'))
    );
    await expectAllow(
      'file id of 160 characters is allowed',
      uploader.ref(`mig-support/${TICKET}/${UPLOADER}/${'b'.repeat(160)}`).putString('a', 'raw', uploadMeta(UPLOADER, TICKET))
    );
    await expectAllow(
      'staff with a grant can create inside their own uid folder',
      other.ref(at('other-staff', TICKET, 'otherfile1')).putString('a', 'raw', uploadMeta('other-staff', TICKET))
    );
    await expectDeny(
      'staff cannot create inside another uid folder',
      other.ref(at(UPLOADER, TICKET, 'outsiderfile1')).putString('a', 'raw', uploadMeta('other-staff', TICKET))
    );
    await expectDeny(
      'verified user without an upload grant cannot create',
      testEnv.authenticatedContext('nogrant-1', {
        email: 'nogrant-1@qa.invalid',
        email_verified: true,
      }).storage(BUCKET).ref(at('nogrant-1', TICKET, 'nogrant123')).putString('a', 'raw', uploadMeta('nogrant-1', TICKET))
    );
    await expectDeny(
      'expired upload grant cannot create',
      storage(UPLOADER, { migUploadExp: Date.now() - 60_000 }).ref(at(UPLOADER, TICKET, 'expired123')).putString('a', 'raw', uploadMeta(UPLOADER, TICKET))
    );
    await expectDeny(
      'grant for another ticket cannot create a fake ticket file',
      uploader.ref(at(UPLOADER, 'GY-98765432', 'fakefile100')).putString('a', 'raw', uploadMeta(UPLOADER, 'GY-98765432'))
    );
    await expectDeny(
      'unverified user cannot create even with a grant',
      testEnv.authenticatedContext('unverified-grant', {
        email: 'unverified-grant@qa.invalid',
        email_verified: false,
        migUploadTicket: TICKET,
        migUploadExp: Date.now() + 15 * 60 * 1000,
      }).storage(BUCKET).ref(at('unverified-grant', TICKET, 'unverified1')).putString('a', 'raw', uploadMeta('unverified-grant', TICKET))
    );
    await expectAllow(
      'support claim can create without email_verified when a grant exists',
      testEnv.authenticatedContext('support-unverified', {
        email: 'support-unverified@qa.invalid',
        email_verified: false,
        support: true,
        migUploadTicket: TICKET,
        migUploadExp: Date.now() + 15 * 60 * 1000,
      }).storage(BUCKET).ref(at('support-unverified', TICKET, 'supportok1')).putString('a', 'raw', uploadMeta('support-unverified', TICKET))
    );
    await expectDeny(
      'legacy two-segment path cannot be created',
      uploader.ref(LEGACY_FILE).putString('a', 'raw', uploadMeta(UPLOADER, TICKET))
    );

    const ownMeta = await uploader.ref(OWN_FILE).getMetadata();
    assert.equal(ownMeta.customMetadata?.uploaderUid, UPLOADER);
    assert.equal(ownMeta.customMetadata?.ticketId, TICKET);
    await expectAllow('uploader can read own file', uploader.ref(OWN_FILE).getMetadata());

    await testEnv.withSecurityRulesDisabled(async (context) => {
      await context.storage(BUCKET).ref(LEGACY_FILE).putString('legacy', 'raw', uploadMeta(UPLOADER, TICKET));
    });
    await expectAllow('uploader can read a legacy two-segment file', uploader.ref(LEGACY_FILE).getMetadata());
    await expectDeny('other staff cannot read a legacy file they did not upload', other.ref(LEGACY_FILE).getMetadata());
    await expectDeny('legacy file metadata cannot be updated', uploader.ref(LEGACY_FILE).updateMetadata({ contentType: 'image/jpeg' }));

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
    const orderMeta = (
      uid: string,
      recordId: string,
      entity = 'MIG',
      contentType = 'application/pdf',
      collectionName = 'erp_order_shipments'
    ) => ({
      contentType,
      customMetadata: { uploaderUid: uid, recordId, entity, collection: collectionName },
    });
    const orderAt = (entity: string, uid: string, recordId: string, fileId: string) =>
      `mig-orders/${entity}/${recordId}/${uid}/${fileId}`;
    const orderStorage = (uid: string, recordId: string, entity = 'MIG', claims: Record<string, unknown> = {}) =>
      testEnv.authenticatedContext(uid, {
        email: `${uid}@qa.invalid`,
        email_verified: true,
        migUploadOrder: recordId,
        migUploadOrderEntity: entity,
        migUploadOrderCollection: 'erp_order_shipments',
        migUploadOrderExp: Date.now() + 15 * 60 * 1000,
        ...claims,
      }).storage(BUCKET);
    const orderUser = orderStorage('order-1', 'plan-new-1', 'MIG');
    const orderFile = orderAt('MIG', 'order-1', 'plan-new-1', 'bienban01');
    await expectDeny(
      'order upload without grant is denied',
      testEnv.authenticatedContext('order-nogrant', { email: 'order-nogrant@qa.invalid', email_verified: true })
        .storage(BUCKET)
        .ref(orderAt('MIG', 'order-nogrant', 'plan-new-1', 'nogrant01'))
        .putString('a', 'raw', orderMeta('order-nogrant', 'plan-new-1'))
    );
    await expectDeny(
      'order upload with the wrong entity claim is denied',
      orderStorage('order-mvn', 'plan-new-1', 'MVN').ref(orderFile).putString('a', 'raw', orderMeta('order-mvn', 'plan-new-1'))
    );
    await expectDeny(
      'order upload into another uid folder is denied',
      orderUser.ref(orderAt('MIG', 'other-1', 'plan-new-1', 'spooforder')).putString('a', 'raw', orderMeta('order-1', 'plan-new-1'))
    );
    await expectDeny(
      'plain text is not an order document',
      orderUser.ref(orderAt('MIG', 'order-1', 'plan-new-1', 'notes1234')).putString('a', 'raw', orderMeta('order-1', 'plan-new-1', 'MIG', 'text/plain'))
    );
    await expectDeny(
      'order file of 30MB is denied',
      orderUser.ref(orderAt('MIG', 'order-1', 'plan-new-1', 'toobigord1')).put(new Uint8Array(30 * 1024 * 1024), orderMeta('order-1', 'plan-new-1'))
    );
    await expectAllow(
      'staff can upload a pdf onto an order record',
      orderUser.ref(orderFile).putString('%PDF', 'raw', orderMeta('order-1', 'plan-new-1'))
    );
    await expectDeny('uploader cannot read an order file without a read grant', orderUser.ref(orderFile).getMetadata());
    await expectDeny(
      'another staff member cannot read the order file',
      orderStorage('order-2', 'plan-new-1').ref(orderFile).getMetadata()
    );
    await expectDeny(
      'migStaff claim cannot read an order file',
      orderStorage('order-staff', 'plan-new-1', 'MIG', { migStaff: true }).ref(orderFile).getMetadata()
    );
    const readClaims = (
      entity: string,
      recordId: string,
      exp: number,
      collectionName = 'erp_order_shipments'
    ) => ({
      migOrderReadEntity: entity,
      migOrderReadRecord: recordId,
      migOrderReadCollection: collectionName,
      migOrderReadExp: exp,
    });
    const otherFile = orderAt('MIG', 'order-1', 'plan-other', 'bienban01');
    await expectAllow(
      'staff can upload a second order record',
      orderStorage('order-1', 'plan-other', 'MIG').ref(otherFile).putString('%PDF', 'raw', orderMeta('order-1', 'plan-other'))
    );
    const mvnFile = orderAt('MVN', 'order-1', 'plan-mvn-1', 'bienban01');
    await expectAllow(
      'staff can upload a file in another entity',
      orderStorage('order-1', 'plan-mvn-1', 'MVN').ref(mvnFile).putString('%PDF', 'raw', orderMeta('order-1', 'plan-mvn-1', 'MVN'))
    );
    await expectDeny(
      'a read claim for another entity cannot read the file',
      orderStorage('order-other-entity', 'plan-new-1', 'MIG', readClaims('MVN', 'plan-new-1', Date.now() + 60 * 60 * 1000)).ref(orderFile).getMetadata()
    );
    await expectDeny(
      'an expired read claim is denied',
      orderStorage('order-expired', 'plan-new-1', 'MIG', readClaims('MIG', 'plan-new-1', Date.now() - 1000)).ref(orderFile).getMetadata()
    );
    await expectAllow(
      'accounting read claim can open a shipment file without uploading it',
      orderStorage('order-accountant', 'other-rec', 'MVN', readClaims('MIG', 'plan-new-1', Date.now() + 60 * 60 * 1000)).ref(orderFile).getMetadata()
    );
    await expectDeny(
      'a read claim for record A cannot open record B',
      orderStorage('order-accountant', 'other-rec', 'MVN', readClaims('MIG', 'plan-new-1', Date.now() + 60 * 60 * 1000)).ref(otherFile).getMetadata()
    );
    await expectAllow(
      'a Board claim for the record entity can open that entity file',
      orderStorage('order-board', 'plan-mvn-1', 'MIG', readClaims('MVN', 'plan-mvn-1', Date.now() + 60 * 60 * 1000)).ref(mvnFile).getMetadata()
    );
    await expectDeny(
      'a read claim cannot list order files',
      orderStorage('order-accountant', 'other-rec', 'MVN', readClaims('MIG', 'plan-new-1', Date.now() + 60 * 60 * 1000)).ref('mig-orders/MIG/plan-new-1/order-1').listAll()
    );
    await expectAllow(
      'uploader reads the order file with a read grant',
      orderStorage('order-1', 'plan-new-1', 'MIG', readClaims('MIG', 'plan-new-1', Date.now() + 10 * 60 * 1000)).ref(orderFile).getMetadata()
    );
    await expectDeny(
      'admin claim cannot read an order file without a read grant',
      orderStorage('order-admin', 'plan-new-1', 'MIG', { admin: true }).ref(orderFile).getMetadata()
    );
    await expectAllow(
      'admin with a read grant can read the order file',
      orderStorage('order-admin', 'plan-new-1', 'MIG', {
        admin: true,
        ...readClaims('MIG', 'plan-new-1', Date.now() + 10 * 60 * 1000),
      }).ref(orderFile).getMetadata()
    );
    await expectAllow(
      'admin can list order files',
      orderStorage('order-admin', 'plan-new-1', 'MIG', { admin: true }).ref('mig-orders/MIG/plan-new-1/order-1').listAll()
    );
    await expectDeny('order uploader cannot delete', orderUser.ref(orderFile).delete());

    await expectDeny('anonymous cannot list the bucket', guest.ref('').listAll());
    await expectDeny('staff cannot read an unrelated object path', other.ref('profiles/avatar.png').getMetadata());

    const DOC = 'doc-mig-kh-04';
    const REV = 'doc-mig-kh-04-r-a';
    const docPath = (fileId: string) => `mig-docs/MIG/${DOC}/${REV}/doc-user/${fileId}`;
    const future = Date.now() + 10 * 60 * 1000;
    const docUser = testEnv.authenticatedContext('doc-user', {
      email: 'doc-user@mig.com.vn',
      email_verified: true,
      migDocUp: `MIG/${DOC}/${REV}`,
      migDocUpExp: future,
      migDocRd: `MIG/${DOC}/${REV}`,
      migDocRdExp: future,
    }).storage(BUCKET);
    const docTypes: Array<[string, string, number]> = [
      ['pdf', 'application/pdf', 50 * 1024 * 1024],
      ['png', 'image/png', 20 * 1024 * 1024],
      ['jpg', 'image/jpeg', 20 * 1024 * 1024],
      ['jpeg', 'image/jpeg', 20 * 1024 * 1024],
      ['webp', 'image/webp', 20 * 1024 * 1024],
      ['xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 30 * 1024 * 1024],
      ['docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 30 * 1024 * 1024],
      ['zip', 'application/zip', 100 * 1024 * 1024],
      ['csv', 'text/csv', 10 * 1024 * 1024],
      ['step', 'model/step', 100 * 1024 * 1024],
      ['stp', 'model/step', 100 * 1024 * 1024],
      ['igs', 'model/iges', 100 * 1024 * 1024],
      ['iges', 'model/iges', 100 * 1024 * 1024],
      ['bin', 'application/octet-stream', 32 * 1024 * 1024],
      ['hex', 'application/octet-stream', 32 * 1024 * 1024],
    ];
    for (const [ext, contentType, max] of docTypes) {
      const meta = {
        contentType,
        customMetadata: { uploaderUid: 'doc-user', entity: 'MIG', docId: DOC, revisionId: REV },
      };
      await expectAllow(`doc ${ext} within limit`, docUser.ref(docPath(`docfile01.${ext}`)).put(new Uint8Array([1]), meta));
      await expectDeny(`doc ${ext} oversize`, docUser.ref(docPath(`toobig01.${ext}`)).put(new Uint8Array(max), meta));
    }
    const pdfMeta = {
      contentType: 'application/pdf',
      customMetadata: { uploaderUid: 'doc-user', entity: 'MIG', docId: DOC, revisionId: REV },
    };
    await expectDeny('expired doc upload claim', testEnv.authenticatedContext('doc-expired', {
      email: 'doc-expired@mig.com.vn', email_verified: true,
      migDocUp: `MIG/${DOC}/${REV}`, migDocUpExp: Date.now() - 1000,
    }).storage(BUCKET).ref(docPath('expired01.pdf')).put(new Uint8Array([1]), pdfMeta));
    await expectDeny('claim for another revision', testEnv.authenticatedContext('doc-other-rev', {
      email: 'doc-other-rev@mig.com.vn', email_verified: true,
      migDocUp: `MIG/${DOC}/doc-mig-kh-04-r-b`, migDocUpExp: future,
    }).storage(BUCKET).ref(docPath('otherrev1.pdf')).put(new Uint8Array([1]), pdfMeta));
    await expectDeny('claim for another entity', testEnv.authenticatedContext('doc-other-entity', {
      email: 'doc-other-entity@mig.com.vn', email_verified: true,
      migDocUp: `MVN/${DOC}/${REV}`, migDocUpExp: future,
    }).storage(BUCKET).ref(docPath('otherent1.pdf')).put(new Uint8Array([1]), pdfMeta));
    await expectDeny('doc uid mismatch', testEnv.authenticatedContext('doc-other-uid', {
      email: 'doc-other-uid@mig.com.vn', email_verified: true,
      migDocUp: `MIG/${DOC}/${REV}`, migDocUpExp: future,
    }).storage(BUCKET).ref(docPath('uidmismatch.pdf')).put(new Uint8Array([1]), pdfMeta));
    await expectDeny('doc extension type mismatch', docUser.ref(docPath('mismatch1.zip')).put(new Uint8Array([1]), pdfMeta));
    await expectDeny('doc metadata entity mismatch', docUser.ref(docPath('metaent01.pdf')).put(new Uint8Array([1]), {
      contentType: 'application/pdf',
      customMetadata: { uploaderUid: 'doc-user', entity: 'MVN', docId: DOC, revisionId: REV },
    }));
    await expectAllow('doc read grant can get', docUser.ref(docPath('docfile01.pdf')).getMetadata());
    await expectDeny('doc get without read claim', testEnv.authenticatedContext('doc-noread', {
      email: 'doc-noread@mig.com.vn', email_verified: true,
      migDocUp: `MIG/${DOC}/${REV}`, migDocUpExp: future,
    }).storage(BUCKET).ref(docPath('docfile01.pdf')).getMetadata());
    await expectDeny('staff cannot list doc files', docUser.ref(`mig-docs/MIG/${DOC}/${REV}/doc-user`).listAll());
    await expectAllow('admin can list doc files', testEnv.authenticatedContext('doc-admin', {
      email: 'doc-admin@mig.com.vn', email_verified: true, admin: true,
    }).storage(BUCKET).ref(`mig-docs/MIG/${DOC}/${REV}/doc-user`).listAll());
    await expectDeny('doc update denied', docUser.ref(docPath('docfile01.pdf')).updateMetadata({ contentType: 'application/pdf' }));

    const ncrId = 'ncr-rules-1';
    const ncrPath = (uid: string, fileId: string) => `mig-ncr/MIG/${ncrId}/${uid}/${fileId}`;
    const ncrFuture = Date.now() + 10 * 60 * 1000;
    const ncrMeta = (uid: string, contentType: string) => ({
      contentType,
      customMetadata: { uploaderUid: uid, entity: 'MIG', ncrId }
    });
    const ncrUser = testEnv.authenticatedContext('ncr-user', {
      email: 'ncr-user@mig.com.vn',
      email_verified: true,
      migNcrUp: `MIG/${ncrId}`,
      migNcrUpExp: ncrFuture
    }).storage(BUCKET);
    const ncrReader = testEnv.authenticatedContext('ncr-reader', {
      email: 'ncr-reader@mig.com.vn',
      email_verified: true,
      migNcrRd: `MIG/${ncrId}`,
      migNcrRdExp: ncrFuture
    }).storage(BUCKET);
    for (const contentType of ['image/png', 'image/jpeg', 'image/webp', 'image/heic', 'image/heif', 'application/pdf']) {
      const leaf = `ncr${contentType.replace(/\W/g, '').slice(0, 12)}1`;
      await expectAllow(`ncr ${contentType}`, ncrUser.ref(ncrPath('ncr-user', leaf)).put(new Uint8Array([1, 2, 3]), ncrMeta('ncr-user', contentType)));
    }
    await expectAllow(
      'ncr file of exactly 10 MB',
      ncrUser.ref(ncrPath('ncr-user', 'exact10mb1')).put(new Uint8Array(10 * 1024 * 1024), ncrMeta('ncr-user', 'image/png'))
    );
    await expectDeny(
      'ncr file over 10 MB',
      ncrUser.ref(ncrPath('ncr-user', 'over10mb01')).put(new Uint8Array(10 * 1024 * 1024 + 1), ncrMeta('ncr-user', 'image/png'))
    );
    await expectDeny(
      'ncr excel is denied',
      ncrUser.ref(ncrPath('ncr-user', 'sheet00001')).put(new Uint8Array([1]), ncrMeta('ncr-user', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'))
    );
    await expectDeny(
      'ncr video is denied',
      ncrUser.ref(ncrPath('ncr-user', 'video00001')).put(new Uint8Array([1]), ncrMeta('ncr-user', 'video/mp4'))
    );
    await expectDeny(
      'ncr upload without claim',
      testEnv.authenticatedContext('ncr-noclaim', { email: 'ncr-noclaim@mig.com.vn', email_verified: true })
        .storage(BUCKET).ref(ncrPath('ncr-noclaim', 'noclaim01')).put(new Uint8Array([1]), ncrMeta('ncr-noclaim', 'image/png'))
    );
    await expectDeny(
      'expired ncr upload claim',
      testEnv.authenticatedContext('ncr-expired', {
        email: 'ncr-expired@mig.com.vn', email_verified: true,
        migNcrUp: `MIG/${ncrId}`, migNcrUpExp: Date.now() - 1000
      }).storage(BUCKET).ref(ncrPath('ncr-expired', 'expired001')).put(new Uint8Array([1]), ncrMeta('ncr-expired', 'image/png'))
    );
    await expectDeny(
      'ncr claim for another entity',
      testEnv.authenticatedContext('ncr-entity', {
        email: 'ncr-entity@mig.com.vn', email_verified: true,
        migNcrUp: `MVN/${ncrId}`, migNcrUpExp: ncrFuture
      }).storage(BUCKET).ref(ncrPath('ncr-entity', 'entity0001')).put(new Uint8Array([1]), ncrMeta('ncr-entity', 'image/png'))
    );
    await expectDeny(
      'ncr uid mismatch',
      ncrUser.ref(ncrPath('someone', 'uidmismatch')).put(new Uint8Array([1]), ncrMeta('ncr-user', 'image/png'))
    );
    await expectDeny(
      'order claim cannot write an ncr path',
      testEnv.authenticatedContext('ncr-order-claim', {
        email: 'ncr-order-claim@mig.com.vn', email_verified: true,
        migUploadOrder: ncrId, migUploadOrderEntity: 'MIG', migUploadOrderExp: ncrFuture, migUploadOrderCollection: 'erp_order_shipments'
      }).storage(BUCKET).ref(ncrPath('ncr-order-claim', 'ordclaim1')).put(new Uint8Array([1]), ncrMeta('ncr-order-claim', 'image/png'))
    );
    await expectDeny('ncr uploader cannot get without read claim', ncrUser.ref(ncrPath('ncr-user', 'ncrimagepng1')).getMetadata());
    await expectAllow('ncr read claim can get another uploader file', ncrReader.ref(ncrPath('ncr-user', 'ncrimagepng1')).getMetadata());
    await expectDeny('ncr read claim for another record', testEnv.authenticatedContext('ncr-other-read', {
      email: 'ncr-other-read@mig.com.vn', email_verified: true,
      migNcrRd: 'MIG/ncr-other', migNcrRdExp: ncrFuture
    }).storage(BUCKET).ref(ncrPath('ncr-user', 'ncrimagepng1')).getMetadata());
    await expectDeny('ncr list is denied', ncrReader.ref(`mig-ncr/MIG/${ncrId}/ncr-user`).listAll());
    await expectDeny('ncr admin list is denied', testEnv.authenticatedContext('ncr-admin', {
      email: 'ncr-admin@mig.com.vn', email_verified: true, admin: true
    }).storage(BUCKET).ref(`mig-ncr/MIG/${ncrId}/ncr-user`).listAll());
    await expectDeny('ncr uploader cannot delete', ncrUser.ref(ncrPath('ncr-user', 'ncrimagepng1')).delete());
    await expectAllow('ncr admin can delete', testEnv.authenticatedContext('ncr-admin', {
      email: 'ncr-admin@mig.com.vn', email_verified: true, admin: true
    }).storage(BUCKET).ref(ncrPath('ncr-user', 'ncrimagepng1')).delete());
    await expectDeny(
      'anonymous cannot write mig-ncr',
      guest.ref(ncrPath('guest', 'guest00001')).put(new Uint8Array([1]), ncrMeta('guest', 'image/png'))
    );

    const pcostAt = (entity: string, uid: string, recordId: string, fileId: string) =>
      `mig-pcost/${entity}/${recordId}/${uid}/${fileId}`;
    const pcostType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    const pcostMeta = (uid: string, recordId: string, entity = 'MIG', contentType = pcostType) => ({
      contentType,
      customMetadata: { uploaderUid: uid, recordId, entity },
    });
    const pcostUser = (uid: string, recordId: string, entity = 'MIG', claims: Record<string, unknown> = {}) =>
      testEnv.authenticatedContext(uid, {
        email: `${uid}@qa.invalid`,
        email_verified: true,
        migPcostUp: recordId,
        migPcostUpEnt: entity,
        migPcostUpExp: Date.now() + 10 * 60 * 1000,
        ...claims,
      }).storage(BUCKET);
    const pcostRead = (entity: string, recordId: string, exp: number, scope: 'record' | 'own' = 'record') => ({
      migPcostRd: recordId,
      migPcostRdEnt: entity,
      migPcostRdExp: exp,
      migPcostRdScope: scope,
    });
    const pcostFile = pcostAt('MIG', 'pcost-user', 'pcost-lead-01', 'bangtinh.xlsx');
    await expectDeny(
      'production cost upload without grant is denied',
      testEnv.authenticatedContext('pcost-nogrant', { email: 'pcost-nogrant@qa.invalid', email_verified: true })
        .storage(BUCKET)
        .ref(pcostAt('MIG', 'pcost-nogrant', 'pcost-lead-01', 'bangtinh.xlsx'))
        .put(new Uint8Array([1]), pcostMeta('pcost-nogrant', 'pcost-lead-01'))
    );
    await expectDeny(
      'production cost upload with the wrong entity claim is denied',
      pcostUser('pcost-mvn', 'pcost-lead-01', 'MVN')
        .ref(pcostAt('MIG', 'pcost-mvn', 'pcost-lead-01', 'bangtinh.xlsx'))
        .put(new Uint8Array([1]), pcostMeta('pcost-mvn', 'pcost-lead-01', 'MIG'))
    );
    await expectDeny(
      'production cost upload into another uid folder is denied',
      pcostUser('pcost-user', 'pcost-lead-01').ref(pcostAt('MIG', 'other-user', 'pcost-lead-01', 'bangtinh.xlsx'))
        .put(new Uint8Array([1]), pcostMeta('pcost-user', 'pcost-lead-01'))
    );
    await expectDeny(
      'pdf is not a production cost spreadsheet',
      pcostUser('pcost-user', 'pcost-lead-01').ref(pcostAt('MIG', 'pcost-user', 'pcost-lead-01', 'notes1234.xlsx'))
        .put(new Uint8Array([1]), pcostMeta('pcost-user', 'pcost-lead-01', 'MIG', 'application/pdf'))
    );
    await expectDeny(
      'production cost file of 10MB is denied',
      pcostUser('pcost-user', 'pcost-lead-01').ref(pcostAt('MIG', 'pcost-user', 'pcost-lead-01', 'toobig001.xlsx'))
        .put(new Uint8Array(10485760), pcostMeta('pcost-user', 'pcost-lead-01'))
    );
    await expectDeny(
      'production cost id must start with pcost-',
      pcostUser('pcost-user', 'ptech-lead-01').ref(pcostAt('MIG', 'pcost-user', 'ptech-lead-01', 'bangtinh.xlsx'))
        .put(new Uint8Array([1]), pcostMeta('pcost-user', 'ptech-lead-01'))
    );
    await expectAllow(
      'staff can upload one xlsx onto a production cost record',
      pcostUser('pcost-user', 'pcost-lead-01').ref(pcostFile).put(new Uint8Array([1]), pcostMeta('pcost-user', 'pcost-lead-01'))
    );
    await expectDeny(
      'uploader cannot read a production cost file without a read grant',
      pcostUser('pcost-user', 'pcost-lead-01').ref(pcostFile).getMetadata()
    );
    await expectDeny(
      'admin claim cannot read a production cost file without a read grant',
      pcostUser('pcost-admin', 'pcost-lead-01', 'MIG', { admin: true }).ref(pcostFile).getMetadata()
    );
    await expectAllow(
      'record-scope read grant can open the production cost spreadsheet',
      pcostUser('pcost-sales', 'other', 'MVN', pcostRead('MIG', 'pcost-lead-01', Date.now() + 10 * 60 * 1000)).ref(pcostFile).getMetadata()
    );
    await expectDeny(
      'a read grant without scope cannot open the file',
      pcostUser('pcost-noscope', 'other', 'MIG', {
        migPcostRd: 'pcost-lead-01',
        migPcostRdEnt: 'MIG',
        migPcostRdExp: Date.now() + 10 * 60 * 1000,
      }).ref(pcostFile).getMetadata()
    );
    await expectDeny(
      'own-scope cannot open a file uploaded by someone else',
      pcostUser('pcost-spoof', 'other', 'MIG', pcostRead('MIG', 'pcost-lead-01', Date.now() + 10 * 60 * 1000, 'own')).ref(pcostFile).getMetadata()
    );
    await expectAllow(
      'own-scope can open the file in the caller folder',
      pcostUser('pcost-user', 'other', 'MIG', pcostRead('MIG', 'pcost-lead-01', Date.now() + 10 * 60 * 1000, 'own')).ref(pcostFile).getMetadata()
    );
    await expectDeny(
      'a read grant for another record cannot open this spreadsheet',
      pcostUser('pcost-sales', 'other', 'MVN', pcostRead('MIG', 'pcost-other', Date.now() + 10 * 60 * 1000)).ref(pcostFile).getMetadata()
    );
    await expectDeny(
      'an expired production cost read grant is denied',
      pcostUser('pcost-old', 'pcost-lead-01', 'MIG', pcostRead('MIG', 'pcost-lead-01', Date.now() - 1000)).ref(pcostFile).getMetadata()
    );
    await expectDeny(
      'a production cost read grant cannot list files',
      pcostUser('pcost-sales', 'other', 'MVN', pcostRead('MIG', 'pcost-lead-01', Date.now() + 10 * 60 * 1000))
        .ref('mig-pcost/MIG/pcost-lead-01/pcost-user')
        .listAll()
    );
    await expectAllow(
      'admin can list production cost files',
      pcostUser('pcost-admin', 'pcost-lead-01', 'MIG', { admin: true }).ref('mig-pcost/MIG/pcost-lead-01/pcost-user').listAll()
    );
    await expectDeny(
      'uploader cannot update production cost metadata',
      pcostUser('pcost-user', 'pcost-lead-01').ref(pcostFile).updateMetadata({ contentType: pcostType })
    );
    await expectDeny('uploader cannot delete a production cost file', pcostUser('pcost-user', 'pcost-lead-01').ref(pcostFile).delete());

    // Tệp nhắn tin chỉ đi qua URL ký của grantChatFile, kể cả admin cũng không đọc/ghi trực tiếp.
    const chatPath = 'chat/dept_PHONG_KINH_DOANH/AbCdEf123456/a1b2c3d4e5-x.pdf';
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await ctx.storage(BUCKET).ref(chatPath).put(new Uint8Array([1]), { contentType: 'application/pdf' });
    });
    const chatAdmin = testEnv.authenticatedContext('chat-admin', {
      email: 'chat-admin@mig.com.vn', email_verified: true, admin: true, role: 'SUPREME_ADMIN',
    }).storage(BUCKET);
    const chatStaff = testEnv.authenticatedContext('chat-staff', {
      email: 'chat-staff@mig.com.vn', email_verified: true,
    }).storage(BUCKET);
    await expectDeny('chat staff get', chatStaff.ref(chatPath).getMetadata());
    await expectDeny('chat admin get', chatAdmin.ref(chatPath).getMetadata());
    await expectDeny('chat staff create', chatStaff.ref('chat/dept_PHONG_KINH_DOANH/AbCdEf123456/new.pdf')
      .put(new Uint8Array([1]), { contentType: 'application/pdf' }));
    await expectDeny('chat admin delete', chatAdmin.ref(chatPath).delete());
    await expectDeny('chat admin list', chatAdmin.ref('chat/dept_PHONG_KINH_DOANH').listAll());

    const hrEmp = 'emp-mig';
    const hrPath = (uid: string, fileId: string) => `mig-hr/MIG/${hrEmp}/${uid}/${fileId}`;
    const hrFuture = Date.now() + 10 * 60 * 1000;
    const hrMeta = (uid: string, contentType: string) => ({
      contentType,
      customMetadata: { uploaderUid: uid, entity: 'MIG', employeeId: hrEmp },
    });
    const hrUser = testEnv.authenticatedContext('hr-user', {
      email: 'hr-user@mig.com.vn',
      email_verified: true,
      migHrUp: `MIG/${hrEmp}`,
      migHrUpExp: hrFuture,
    }).storage(BUCKET);
    const hrReader = testEnv.authenticatedContext('hr-reader', {
      email: 'hr-reader@mig.com.vn',
      email_verified: true,
      migHrRd: `MIG/${hrEmp}`,
      migHrRdExp: hrFuture,
    }).storage(BUCKET);
    await expectAllow('hr upload png', hrUser.ref(hrPath('hr-user', 'hrfile001')).put(new Uint8Array([1, 2, 3]), hrMeta('hr-user', 'image/png')));
    await expectAllow(
      'hr upload docx',
      hrUser.ref(hrPath('hr-user', 'hrdocx001')).put(new Uint8Array([1, 2, 3]), hrMeta('hr-user', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')),
    );
    await expectDeny('hr upload without claim', testEnv.authenticatedContext('hr-noclaim', {
      email: 'hr-noclaim@mig.com.vn', email_verified: true,
    }).storage(BUCKET).ref(hrPath('hr-noclaim', 'noclaim01')).put(new Uint8Array([1]), hrMeta('hr-noclaim', 'image/png')));
    await expectDeny('hr upload expired claim', testEnv.authenticatedContext('hr-expired', {
      email: 'hr-expired@mig.com.vn', email_verified: true,
      migHrUp: `MIG/${hrEmp}`, migHrUpExp: Date.now() - 1000,
    }).storage(BUCKET).ref(hrPath('hr-expired', 'expired001')).put(new Uint8Array([1]), hrMeta('hr-expired', 'image/png')));
    await expectDeny('hr claim for another employee', testEnv.authenticatedContext('hr-other', {
      email: 'hr-other@mig.com.vn', email_verified: true,
      migHrUp: 'MIG/emp-other', migHrUpExp: hrFuture,
    }).storage(BUCKET).ref(hrPath('hr-other', 'otheremp1')).put(new Uint8Array([1]), hrMeta('hr-other', 'image/png')));
    await expectDeny('hr zip denied', hrUser.ref(hrPath('hr-user', 'hrzip0001')).put(new Uint8Array([1]), hrMeta('hr-user', 'application/zip')));
    await expectDeny('hr uploader cannot get without read claim', hrUser.ref(hrPath('hr-user', 'hrfile001')).getMetadata());
    await expectAllow('hr read claim can get', hrReader.ref(hrPath('hr-user', 'hrfile001')).getMetadata());
    await expectDeny('hr list denied', hrReader.ref(`mig-hr/MIG/${hrEmp}/hr-user`).listAll());
    await expectDeny('anonymous cannot read hr file', guest.ref(hrPath('hr-user', 'hrfile001')).getMetadata());
    await expectDeny('hr uploader cannot delete', hrUser.ref(hrPath('hr-user', 'hrfile001')).delete());

    const rfqAt = (entity: string, uid: string, leadId: string, fileId: string) =>
      `mig-rfq/${entity}/${leadId}/${uid}/${fileId}`;
    const rfqMeta = (uid: string, leadId: string, entity = 'MIG', contentType = 'image/png') => ({
      contentType,
      customMetadata: { uploaderUid: uid, leadId, entity },
    });
    const rfqUser = (uid: string, leadId: string, entity = 'MIG', claims: Record<string, unknown> = {}) =>
      testEnv.authenticatedContext(uid, {
        email: `${uid}@qa.invalid`,
        email_verified: true,
        migRfqUp: leadId,
        migRfqUpEnt: entity,
        migRfqUpExp: Date.now() + 10 * 60 * 1000,
        ...claims,
      }).storage(BUCKET);
    const rfqRead = (entity: string, leadId: string, exp: number) => ({
      migRfqRd: leadId,
      migRfqRdEnt: entity,
      migRfqRdExp: exp,
    });
    const rfqFile = rfqAt('MIG', 'rfq-user', 'lead-081', 'bangve001.png');
    await expectDeny(
      'rfq upload without grant is denied',
      testEnv.authenticatedContext('rfq-nogrant', { email: 'rfq-nogrant@qa.invalid', email_verified: true })
        .storage(BUCKET)
        .ref(rfqAt('MIG', 'rfq-nogrant', 'lead-081', 'bangve001.png'))
        .put(new Uint8Array([1]), rfqMeta('rfq-nogrant', 'lead-081'))
    );
    await expectDeny(
      'rfq upload of docx is denied',
      rfqUser('rfq-user', 'lead-081').ref(rfqAt('MIG', 'rfq-user', 'lead-081', 'notes1234.docx'))
        .put(new Uint8Array([1]), rfqMeta('rfq-user', 'lead-081', 'MIG', 'application/pdf'))
    );
    await expectDeny(
      'rfq file over 50MB is denied',
      rfqUser('rfq-user', 'lead-081').ref(rfqAt('MIG', 'rfq-user', 'lead-081', 'toobig001.png'))
        .put(new Uint8Array(52428801), rfqMeta('rfq-user', 'lead-081'))
    );
    await expectAllow(
      'sales can upload a png drawing request',
      rfqUser('rfq-user', 'lead-081').ref(rfqFile).put(new Uint8Array([1]), rfqMeta('rfq-user', 'lead-081'))
    );
    await expectAllow(
      'sales can upload a step model',
      rfqUser('rfq-user', 'lead-081').ref(rfqAt('MIG', 'rfq-user', 'lead-081', 'mohinh001.step'))
        .put(new Uint8Array([1]), rfqMeta('rfq-user', 'lead-081', 'MIG', 'model/step'))
    );
    await expectDeny(
      'uploader cannot read an rfq file without a read grant',
      rfqUser('rfq-user', 'lead-081').ref(rfqFile).getMetadata()
    );
    await expectAllow(
      'read grant can open the rfq drawing',
      rfqUser('rfq-sx', 'other', 'MVN', rfqRead('MIG', 'lead-081', Date.now() + 10 * 60 * 1000)).ref(rfqFile).getMetadata()
    );
    await expectDeny(
      'a read grant for another lead cannot open this drawing',
      rfqUser('rfq-sx', 'other', 'MIG', rfqRead('MIG', 'lead-other', Date.now() + 10 * 60 * 1000)).ref(rfqFile).getMetadata()
    );
    await expectDeny(
      'an expired rfq read grant is denied',
      rfqUser('rfq-old', 'lead-081', 'MIG', rfqRead('MIG', 'lead-081', Date.now() - 1000)).ref(rfqFile).getMetadata()
    );
    await expectDeny(
      'anonymous cannot read rfq file',
      guest.ref(rfqFile).getMetadata()
    );
    await expectDeny(
      'rfq list is denied',
      rfqUser('rfq-sx', 'lead-081', 'MIG', rfqRead('MIG', 'lead-081', Date.now() + 10 * 60 * 1000))
        .ref('mig-rfq/MIG/lead-081/rfq-user')
        .listAll()
    );

    console.log('storage.rules.test.ts: passed');
  } finally {
    await testEnv.cleanup();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
