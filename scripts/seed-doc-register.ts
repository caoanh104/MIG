/**
 * Nạp sổ đăng ký tài liệu kỹ thuật (chỉ thông tin, không tệp, không phiên bản).
 * Mặc định chỉ xem trước. Cần --entity. Không chạy từ giao diện.
 *
 *   export GOOGLE_APPLICATION_CREDENTIALS=/đường/dẫn/service-account.json
 *   npx tsx scripts/seed-doc-register.ts --entity=MIG
 *   npx tsx scripts/seed-doc-register.ts --entity=MIG --init-settings --apply
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx tsx scripts/seed-doc-register.ts --entity=MIG --apply
 *
 * Trên project thật, --apply còn cần --confirm-project=leafy-summer-428518-c1.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

type Entity = 'MIG' | 'MVN' | 'MSG';

interface SeedDocument {
  code: string;
  title: string;
  folderCode: string;
  docType: string;
  lifecycleClass: 'CONTROLLED' | 'RECORD' | 'LIVING' | 'REPORT';
  purpose: string;
  requiredContent: string;
  controlNotes: string;
  formatHint: string;
  cycleHint: string;
  scope: string;
  raci: Record<string, string>;
  inputCodes: string[];
  originalOwnerKey: '' | 'PHONG' | 'GIANG' | string;
  proposed: boolean;
}

interface SeedFile {
  version: number;
  roles: Record<string, string>;
  folders: Record<string, string>;
  documents: SeedDocument[];
}

function readDatabaseId(): string {
  if (process.env.FIRESTORE_DATABASE_ID) return process.env.FIRESTORE_DATABASE_ID;
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const applet = JSON.parse(readFileSync(join(root, 'firebase-applet-config.json'), 'utf8')) as {
    firestoreDatabaseId?: string;
  };
  if (!applet.firestoreDatabaseId) throw new Error('Thiếu firestoreDatabaseId.');
  return applet.firestoreDatabaseId;
}

function arg(name: string): string {
  const hit = process.argv.find((item) => item.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : '';
}

function folderGroup(folderCode: string): string {
  const head = folderCode.split('.')[0] || '';
  if (!/^[0-9]{2}$/.test(head)) throw new Error(`Thư mục không hợp lệ: ${folderCode}`);
  return head;
}

const entity = arg('entity') as Entity;
if (entity !== 'MIG' && entity !== 'MVN' && entity !== 'MSG') {
  throw new Error('Cần --entity=MIG, --entity=MVN hoặc --entity=MSG.');
}
const apply = process.argv.includes('--apply');
const updateMetadata = process.argv.includes('--update-metadata');
const initSettings = process.argv.includes('--init-settings');
const onEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
if (apply && !onEmulator && arg('confirm-project') !== 'leafy-summer-428518-c1') {
  throw new Error('Trên project thật, --apply cần --confirm-project=leafy-summer-428518-c1.');
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const seed = JSON.parse(readFileSync(join(root, 'scripts/data/doc-register-seed.json'), 'utf8')) as SeedFile;
if (!Array.isArray(seed.documents) || seed.documents.length !== 72) {
  throw new Error(`Danh mục phải có đúng 72 tài liệu, đang có ${seed.documents?.length ?? 0}.`);
}

if (onEmulator) {
  initializeApp({ projectId: process.env.GCLOUD_PROJECT || 'demo-mig-rules' });
} else {
  initializeApp({ credential: applicationDefault() });
}
const db = getFirestore(readDatabaseId());
const now = new Date().toISOString();
const settingsId = `doc-control-${entity}`;
const settingsRef = db.collection('erp_settings').doc(settingsId);
const settingsSnap = await settingsRef.get();

if (initSettings) {
  if (settingsSnap.exists) console.log(`BỎ QUA cài đặt ${settingsId} (đã có).`);
  else {
    const skeleton = {
      id: settingsId,
      kind: 'DOC_CONTROL',
      entity,
      controllerProfileIds: [],
      authorDepartments: {},
      approverProfileIds: {},
      approverDeptHeads: {},
      trialApproverMode: 'SAME',
      ownerAliases: {
        PHONG: { label: 'Anh Phong', profileId: '', roleTitle: 'Điều hành sản xuất' },
        GIANG: { label: 'Anh Giang', profileId: '', roleTitle: 'Kế toán trưởng Meritronics Sài Gòn' },
      },
      roles: seed.roles,
      defaultFileReaders: {},
      revScheme: 'ALPHA',
      reviewIntervalMonths: 12,
      ownerEntityNote: '',
      folders: seed.folders,
      updatedAt: now,
      updatedByUid: 'seed-doc-register',
    };
    console.log(`${apply ? 'GHI' : 'XEM'} cài đặt ${settingsId}`);
    if (apply) await settingsRef.set(skeleton);
  }
}

const readers = settingsSnap.exists && settingsSnap.get('kind') === 'DOC_CONTROL'
  ? (settingsSnap.get('defaultFileReaders') as Record<string, string[]> | undefined) || {}
  : {};

let created = 0;
let skipped = 0;
let updated = 0;
for (const item of seed.documents) {
  const id = `doc-${entity.toLowerCase()}-${item.code.toLowerCase()}`;
  const ref = db.collection('erp_doc_register').doc(id);
  const existing = await ref.get();
  const group = folderGroup(item.folderCode);
  if (!existing.exists) {
    created += 1;
    const docBody = {
      id,
      entity,
      code: item.code,
      title: item.title,
      folderCode: item.folderCode,
      folderGroup: group,
      docType: item.docType,
      lifecycleClass: item.lifecycleClass,
      purpose: item.purpose,
      requiredContent: item.requiredContent,
      controlNotes: item.controlNotes,
      formatHint: item.formatHint || '',
      cycleHint: item.cycleHint || '',
      scope: item.scope || '',
      raci: item.raci || {},
      inputCodes: item.inputCodes || [],
      originalOwnerKey: item.originalOwnerKey || '',
      proposed: item.proposed === true,
      fileReaderDepartments: Array.isArray(readers[group]) ? readers[group] : [],
      linkKeys: [],
      revScheme: 'ALPHA',
      currentRevisionId: '',
      currentRevLabel: '',
      currentStatus: 'NO_REVISION',
      nextReviewAt: '',
      archived: false,
      seedVersion: seed.version || 1,
      createdAt: now,
      createdByUid: 'seed-doc-register',
      updatedAt: now,
      updatedByUid: 'seed-doc-register',
    };
    console.log(`${apply ? 'GHI' : 'XEM'} tạo ${id} ${item.code}`);
    if (apply) await ref.set(docBody);
    continue;
  }
  if (!updateMetadata) {
    skipped += 1;
    console.log(`BỎ QUA ${id} (đã có).`);
    continue;
  }
  if (existing.get('seedVersion') !== (seed.version || 1)) {
    skipped += 1;
    console.log(`BỎ QUA ${id} (seedVersion khác).`);
    continue;
  }
  updated += 1;
  const patch = {
    title: item.title,
    folderCode: item.folderCode,
    folderGroup: group,
    docType: item.docType,
    lifecycleClass: item.lifecycleClass,
    purpose: item.purpose,
    requiredContent: item.requiredContent,
    controlNotes: item.controlNotes,
    formatHint: item.formatHint || '',
    cycleHint: item.cycleHint || '',
    scope: item.scope || '',
    raci: item.raci || {},
    inputCodes: item.inputCodes || [],
    originalOwnerKey: item.originalOwnerKey || '',
    proposed: item.proposed === true,
    seedVersion: seed.version || 1,
    updatedAt: now,
    updatedByUid: 'seed-doc-register',
  };
  console.log(`${apply ? 'GHI' : 'XEM'} cập nhật metadata ${id}`);
  if (apply) await ref.set(patch, { merge: true });
}

console.log(`Kết quả ${entity}: tạo ${created}, bỏ qua ${skipped}, cập nhật ${updated}. Không tạo phiên bản, tệp hay phiếu duyệt.`);
if (!apply) console.log('Chưa ghi. Thêm --apply để ghi.');
