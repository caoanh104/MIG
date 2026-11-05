/**
 * Independent P0 Rules QA for PR #47/#58 (NOT #58's B1/B2/B3 tests).
 * Firestore Emulator only. No Production reads, writes or credentials.
 * All expected-deny operations are direct SDK calls, not UI checks.
 *
 * Run:
 * bunx firebase emulators:exec --only firestore --project demo-mig-rules \
 *   'bunx tsx docs/qa/tests/doc-control-foreign-admin.rules.test.ts'
 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where
} from 'firebase/firestore';

type Expectation = 'ALLOW' | 'DENY';
const outcome = { total: 0, passed: 0, failed: 0, wrongAllow: 0, wrongDeny: 0, error: 0 };

async function probe(label: string, expected: Expectation, operation: () => Promise<unknown>) {
  let actual: 'ALLOW' | 'DENY' | 'ERROR' = 'ALLOW';
  try {
    const value = await operation();
    if (value && typeof value === 'object' && 'exists' in value && typeof value.exists === 'function') {
      console.log('DOC_FOREIGN_READ_EXISTENCE|' + label + '|' + (value.exists() ? 'EXISTS' : 'MISSING'));
    }
  } catch (err) {
    actual = (err as { code?: string }).code === 'permission-denied' ? 'DENY' : 'ERROR';
    if (actual === 'ERROR') console.log('DOC_FOREIGN_EXCEPTION|' + label + '|' + String(err).slice(0, 160));
  }
  const pass = actual === expected;
  outcome.total++;
  outcome.passed += Number(pass);
  outcome.failed += Number(!pass);
  outcome.wrongAllow += Number(expected === 'DENY' && actual === 'ALLOW');
  outcome.wrongDeny += Number(expected === 'ALLOW' && actual === 'DENY');
  outcome.error += Number(actual === 'ERROR');
  console.log(['DOC_FOREIGN_ADMIN', pass ? 'PASS' : 'FAIL', label, 'expected=' + expected, 'actual=' + actual].join('|'));
}

async function main() {
  const env = await initializeTestEnvironment({
    projectId: 'demo-mig-rules',
    firestore: {
      host: '127.0.0.1',
      port: 8080,
      rules: readFileSync('firestore.rules', 'utf8'),
    },
  });
  try {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      const users = [
        ['canonical-admin', 'canonical-admin@qa.invalid', 'SUPREME_ADMIN', 'ALL', 'ACTIVE', 'STAFF'],
        ['canonical-staff', 'canonical-staff@qa.invalid', 'STAFF', 'MIG', 'ACTIVE', 'STAFF'],
        ['locked-admin', 'locked-admin@qa.invalid', 'SUPREME_ADMIN', 'ALL', 'LOCKED', 'STAFF'],
        ['customer-admin', 'customer-admin@qa.invalid', 'SUPREME_ADMIN', 'ALL', 'ACTIVE', 'CUSTOMER'],
        ['mismatch-admin', 'canonical-email@qa.invalid', 'SUPREME_ADMIN', 'ALL', 'ACTIVE', 'STAFF'],
      ] as const;
      for (const [id, email, role, entity, status, accountKind] of users) {
        await setDoc(doc(db, 'erp_users', id), {
          id, email, role, entity, status, accountKind,
          departmentCode: role === 'SUPREME_ADMIN' ? 'BAN_TONG_GIAM_DOC' : 'PHONG_KINH_DOANH',
        });
      }
      for (const entity of ['MIG', 'MVN', 'MSG']) {
        const id = 'doc-' + entity.toLowerCase() + '-qa-01';
        await setDoc(doc(db, 'erp_doc_register', id), {
          id, entity, code: 'QA-01', title: entity + ' doc', folderGroup: '01',
          status: 'NO_REVISION', currentStatus: 'NO_REVISION',
          currentRevisionId: '', archived: false,
        });
        const revision = id + '-r-a';
        await setDoc(doc(db, 'erp_doc_revisions', revision), {
          id: revision, docId: id, entity, code: 'QA-01', status: 'DRAFT',
          approvalState: 'NONE', files: [], authorUid: 'canonical-staff',
        });
      }
      await setDoc(doc(db, 'erp_doc_register', 'doc-mvn-delete-qa'), {
        id: 'doc-mvn-delete-qa', entity: 'MVN', code: 'QA-02', title: 'Isolated delete fixture',
        currentStatus: 'NO_REVISION', archived: false
      });
      for (const id of ['doc-mig-delete-a', 'doc-mig-delete-b']) {
        await setDoc(doc(db, 'erp_doc_register', id), { id, entity: 'MIG', code: 'QA-02', title: id, currentStatus: 'NO_REVISION', archived: false });
        await setDoc(doc(db, 'erp_doc_revisions', id + '-r-a'), {
          id: id + '-r-a', docId: id, entity: 'MIG', status: 'DRAFT', approvalState: 'NONE',
          files: [], authorUid: 'canonical-staff'
        });
      }
    });

    // Sanity-check all seeded record paths before testing cross-entity decisions.
    await env.withSecurityRulesDisabled(async ctx => {
      const seed = ctx.firestore();
      for (const entity of ['MIG', 'MVN', 'MSG']) {
        const code = 'doc-' + entity.toLowerCase() + '-qa-01';
        assert.equal((await getDoc(doc(seed, 'erp_doc_register', code))).exists(), true, 'missing seeded register ' + entity);
        assert.equal((await getDoc(doc(seed, 'erp_doc_revisions', code + '-r-a'))).exists(), true, 'missing seeded revision ' + entity);
      }
    });

    const db = (uid: string, claims: Record<string, unknown>) => env.authenticatedContext(uid, claims).firestore();
    const admin = db('canonical-admin', {
      email: 'canonical-admin@qa.invalid', email_verified: true, admin: true, role: 'SUPREME_ADMIN'
    });
    const staff = db('canonical-staff', { email: 'canonical-staff@qa.invalid', email_verified: true });
    const foreignMissingEmail = db('foreign-no-email', {
      email_verified: true, admin: true, role: 'SUPREME_ADMIN'
    });
    const foreignRoleOnly = db('foreign-role-no-email', {
      email_verified: true, role: 'SUPREME_ADMIN'
    });
    const foreignWithEmail = db('foreign-with-email', {
      email: 'unlinked-foreign@qa.invalid', email_verified: true, admin: true
    });
    const locked = db('locked-admin', {
      email: 'locked-admin@qa.invalid', email_verified: true, admin: true, role: 'SUPREME_ADMIN'
    });
    const customer = db('customer-admin', {
      email: 'customer-admin@qa.invalid', email_verified: true, admin: true, role: 'SUPREME_ADMIN'
    });
    const mismatched = db('mismatch-admin', {
      email: 'different-email@qa.invalid', email_verified: true, admin: true, role: 'SUPREME_ADMIN'
    });
    const unverified = db('canonical-admin', {
      email: 'canonical-admin@qa.invalid', email_verified: false, admin: true, role: 'SUPREME_ADMIN'
    });
    const reg = (entity: string) => 'doc-' + entity.toLowerCase() + '-qa-01';
    const rev = (entity: string) => reg(entity) + '-r-a';

    // Foreign/shared-Auth admin, with no MIG employee identity.
    await probe('FA-01 foreign verified token no email GET register MIG', 'DENY',
      () => getDoc(doc(foreignMissingEmail, 'erp_doc_register', reg('MIG'))));
    await probe('FA-02 foreign verified token no email GET register MVN', 'DENY',
      () => getDoc(doc(foreignMissingEmail, 'erp_doc_register', reg('MVN'))));
    await probe('FA-03 foreign verified token no email GET register MSG', 'DENY',
      () => getDoc(doc(foreignMissingEmail, 'erp_doc_register', reg('MSG'))));
    await probe('FA-04 foreign verified token no email LIST register', 'DENY',
      () => getDocs(collection(foreignMissingEmail, 'erp_doc_register')));
    await probe('FA-05 foreign verified token no email GET revision MIG', 'DENY',
      () => getDoc(doc(foreignMissingEmail, 'erp_doc_revisions', rev('MIG'))));
    await probe('FA-06 foreign verified token no email LIST revision', 'DENY',
      () => getDocs(collection(foreignMissingEmail, 'erp_doc_revisions')));
    await probe('FA-07 foreign verified token no email DELETE register', 'DENY',
      () => deleteDoc(doc(foreignMissingEmail, 'erp_doc_register', 'doc-mig-delete-a')));
    await probe('FA-08 foreign verified token no email DELETE revision', 'DENY',
      () => deleteDoc(doc(foreignMissingEmail, 'erp_doc_revisions', 'doc-mig-delete-b-r-a')));
    await probe('FA-09 foreign role-only verified token no email GET register', 'DENY',
      () => getDoc(doc(foreignRoleOnly, 'erp_doc_register', reg('MIG'))));
    await probe('FA-10 foreign role-only verified token no email DELETE revision', 'DENY',
      () => deleteDoc(doc(foreignRoleOnly, 'erp_doc_revisions', rev('MSG'))));
    await probe('FA-11 foreign email present but no MIG profile GET', 'DENY',
      () => getDoc(doc(foreignWithEmail, 'erp_doc_register', reg('MIG'))));

    // A UID profile must match the *current verified* Auth email and staff kind.
    await probe('FA-12 valid UID but mismatched email GET', 'DENY',
      () => getDoc(doc(mismatched, 'erp_doc_register', reg('MIG'))));
    await probe('FA-13 valid UID but mismatched email DELETE register', 'DENY',
      () => deleteDoc(doc(mismatched, 'erp_doc_register', 'doc-mvn-delete-qa')));
    await probe('FA-14 locked admin GET', 'DENY',
      () => getDoc(doc(locked, 'erp_doc_register', reg('MIG'))));
    await probe('FA-15 customer metadata admin GET', 'DENY',
      () => getDoc(doc(customer, 'erp_doc_register', reg('MIG'))));
    await probe('FA-16 unverified canonical admin GET', 'DENY',
      () => getDoc(doc(unverified, 'erp_doc_register', reg('MIG'))));

    // Positive cases must survive hardening.
    await probe('FA-17 canonical MIG admin GET register', 'ALLOW',
      () => getDoc(doc(admin, 'erp_doc_register', reg('MIG'))));
    await probe('FA-18 canonical MIG admin GET MSG revision', 'ALLOW',
      () => getDoc(doc(admin, 'erp_doc_revisions', rev('MSG'))));
    await probe('FA-19 canonical MIG admin LIST register all', 'ALLOW',
      () => getDocs(collection(admin, 'erp_doc_register')));
    await probe('FA-20 canonical MIG staff GET own entity', 'ALLOW',
      () => getDoc(doc(staff, 'erp_doc_register', reg('MIG'))));
    await probe('FA-21 canonical MIG staff LIST scoped MIG', 'ALLOW',
      () => getDocs(query(collection(staff, 'erp_doc_register'), where('entity', '==', 'MIG'))));
    await probe('FA-22 canonical MIG staff GET cross entity MVN', 'DENY',
      () => getDoc(doc(staff, 'erp_doc_register', reg('MVN'))));
    await probe('FA-23 anonymous GET register', 'DENY',
      () => getDoc(doc(env.unauthenticatedContext().firestore(), 'erp_doc_register', reg('MIG'))));

    console.log('DOC_FOREIGN_ADMIN_SUMMARY|' + JSON.stringify(outcome));
    if (outcome.failed > 0) process.exitCode = 1;
  } finally {
    await env.cleanup();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
