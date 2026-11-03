import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';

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

  console.log('storage.rules.test.ts: deny checks passed');
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
