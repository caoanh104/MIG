import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';

const NAMED_DB = 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156';

async function seedNamedDoc(collectionName: string, id: string, fields: Record<string, string>) {
  const url = `http://127.0.0.1:8080/v1/projects/demo-mig-rules/databases/${NAMED_DB}/documents/${collectionName}?documentId=${id}`;
  const body = {
    fields: Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, { stringValue: value }]))
  };
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
    body: JSON.stringify(body)
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`seed ${collectionName}/${id} failed ${response.status}: ${text.slice(0, 240)}`);
  }
}

async function main() {
  const testEnv: RulesTestEnvironment = await initializeTestEnvironment({
    projectId: 'demo-mig-rules',
    storage: {
      rules: readFileSync('storage.rules', 'utf8'),
      host: '127.0.0.1',
      port: 9199,
    },
  });

  const expectCode = async (name: string, promise: Promise<unknown>, allowedCodes: string[]) => {
    try {
      await promise;
      throw new Error(`EXPECTED DENY: ${name}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.startsWith('EXPECTED DENY')) throw error;
      const code = (error as { code?: string }).code || '';
      if (!allowedCodes.some((item) => code.includes(item) || message.includes(item))) {
        throw new Error(`EXPECTED DENY ${name} but got ${code || message}`);
      }
    }
  };

  const guest = testEnv.unauthenticatedContext().storage('gs://mig-enterprise-support');
  const staff = testEnv.authenticatedContext('staff-1', {
    email: 'staff@mig.com.vn',
    email_verified: true,
  }).storage('gs://mig-enterprise-support');

  await expectCode(
    'guest cannot upload outside the support path',
    guest.ref('other-app/secret.txt').putString('no'),
    ['storage/unauthorized', 'storage/unauthenticated']
  );
  await expectCode(
    'guest cannot upload a support file',
    guest.ref('mig-support/GY-0001/file123456').putString('no', 'raw', { contentType: 'image/png' }),
    ['storage/unauthorized', 'storage/unauthenticated']
  );
  await expectCode(
    'staff cannot upload a disallowed type',
    staff.ref('mig-support/GY-0001/file123456').putString('no', 'raw', {
      contentType: 'text/plain',
      customMetadata: { uploaderUid: 'staff-1', ticketId: 'GY-0001' },
    }),
    ['storage/unauthorized']
  );
  await expectCode(
    'staff cannot write another app path',
    staff.ref('profiles/avatar.png').putString('no', 'raw', { contentType: 'image/png' }),
    ['storage/unauthorized']
  );

  await seedNamedDoc('erp_users', 'locked-storage', { status: 'LOCKED', entity: 'MIG', role: 'STAFF' });
  await seedNamedDoc('erp_users', 'active-storage', { status: 'ACTIVE', entity: 'MIG', role: 'STAFF' });
  await seedNamedDoc('support_tickets', 'GY-0042', {
    reporterUid: 'active-storage',
    departmentCode: 'PHONG_KINH_DOANH',
    status: 'NEW'
  });
  const filePath = 'mig-support/GY-0042/file12345678';
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await context.storage('gs://mig-enterprise-support').ref(filePath).putString('png-bytes', 'raw', {
      contentType: 'image/png',
      customMetadata: { uploaderUid: 'active-storage', ticketId: 'GY-0042' }
    });
  });
  const locked = testEnv.authenticatedContext('locked-storage', {
    email: 'locked-storage@qa.invalid',
    email_verified: true
  }).storage('gs://mig-enterprise-support');
  const active = testEnv.authenticatedContext('active-storage', {
    email: 'active-storage@qa.invalid',
    email_verified: true
  }).storage('gs://mig-enterprise-support');
  await expectCode(
    'locked profile cannot read a support file',
    locked.ref(filePath).getMetadata(),
    ['storage/unauthorized']
  );
  await active.ref(filePath).getMetadata();

  console.log('storage.rules.test.ts: deny checks passed');
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
