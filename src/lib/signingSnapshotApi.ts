/**
 * Liên kết ký gửi khách của hợp đồng.
 * - Mỗi hợp đồng có một liên kết hiện hành, mã ghi ở erp_signing_secrets. Đổi mã thì liên kết đã gửi khách không ký được nữa,
 *   nên chỉ lập liên kết khi hợp đồng chưa có, hoặc khi người dùng đồng ý lập mới.
 * - Liên kết đọc bản chụp hợp đồng. Hàm máy chủ refreshSigningSnapshot (functions/src/signingSnapshot.ts) chép nội dung mới nhất vào.
 *   Máy chủ chưa có hàm này thì chỉ quản trị tự cập nhật được bản chụp.
 */
import { doc, runTransaction, updateDoc } from 'firebase/firestore';
import type { ContractAcceptance, ERPContract } from '../types/erp';
import { publicPayload } from '../../functions/src/publicPayload';
import { placeCustomerSignature } from '../utils/customerSignature';
import { auth, db, firebaseApp, generateCryptoSignToken, saveErpDocument, saveSigningSecretOnly, sanitizeDocId } from './firebase';
import { claimQuoteLink, quoteLinkContentChanged, syncQuoteLinkAfterSave } from './quoteSigningLink';

type Refresh = 'fresh' | 'untrusted' | 'unavailable';
type Claim = { token: string; created: boolean } | 'locked' | 'dead' | 'failed';

export const CONTRACT_LINK_STALE_NOTE =
  'Đã lưu hợp đồng. Liên kết ký đã gửi khách có thể còn nội dung cũ. Hãy sao chép lại liên kết hoặc gửi bản in.';

let emulatorConnected = false;

async function callRefresh(contractId: string): Promise<Refresh> {
  try {
    const { getFunctions, httpsCallable, connectFunctionsEmulator } = await import('firebase/functions');
    const functions = getFunctions(firebaseApp, 'asia-southeast1');
    if (import.meta.env.VITE_USE_FIREBASE_EMULATOR === 'true' && !emulatorConnected) {
      try {
        connectFunctionsEmulator(functions, '127.0.0.1', 5001);
      } catch {
        // Đã nối emulator ở module khác.
      }
      emulatorConnected = true;
    }
    const call = httpsCallable<{ contractId: string }, { updated: number; skipped: number }>(functions, 'refreshSigningSnapshot', { timeout: 15000 });
    return (await call({ contractId })).data.skipped ? 'untrusted' : 'fresh';
  } catch (error) {
    console.warn('Could not refresh signing link:', error);
    return 'unavailable';
  }
}

const isDenied = (error: unknown) => (error as { code?: string } | null)?.code === 'permission-denied';

/** Bản chụp do trình duyệt lập: chỉ các trường khách được xem. */
function snapshotOf(data: Record<string, unknown>, id: string): Record<string, unknown> {
  return { ...publicPayload('contract', placeCustomerSignature(data as unknown as ERPContract) as unknown as Record<string, unknown>), id };
}

/** Lấy liên kết hiện hành; chưa có thì lập. 'locked': đã có nhưng người này không được xem mã (rules). 'dead': đã có nhưng không còn dùng được. */
async function claimContractLink(contractId: string, replace = false): Promise<Claim> {
  const id = sanitizeDocId(contractId);
  const uid = auth.currentUser?.uid;
  if (!uid) return 'failed';
  const secretRef = doc(db, 'erp_signing_secrets', id);
  let reading = true;
  try {
    return await runTransaction(db, async (tx) => {
      reading = true;
      const contract = await tx.get(doc(db, 'erp_contracts', id));
      if (!contract.exists()) return 'failed';
      if (!replace) {
        const secret = await tx.get(secretRef);
        const token = String(secret.data()?.token || '');
        if (secret.data()?.status === 'ACTIVE' && token.length >= 16) {
          const link = await tx.get(doc(db, 'erp_signing_tokens', token));
          if (link.data()?.status === 'ACTIVE' && link.data()?.docId === id) return { token, created: false };
        }
        if (secret.exists()) return 'dead';
      }
      reading = false;
      const token = generateCryptoSignToken();
      const base = { docId: id, docType: 'contract', token, status: 'ACTIVE', updatedAt: new Date().toISOString() };
      tx.set(doc(db, 'erp_signing_tokens', token), { ...base, id: token, payload: snapshotOf(contract.data(), id) });
      tx.set(secretRef, { ...base, id, createdByUid: uid });
      return { token, created: true };
    });
  } catch (error) {
    console.warn('Could not open signing link:', error);
    return reading && !replace && isDenied(error) ? 'locked' : 'failed';
  }
}

/** Quản trị tự cập nhật bản chụp khi máy chủ chưa có hàm. Hợp đồng chưa có liên kết thì không có gì phải cập nhật. */
async function refreshAsAdmin(contractId: string): Promise<boolean> {
  const id = sanitizeDocId(contractId);
  try {
    const found = await runTransaction(db, async (tx) => {
      const secret = await tx.get(doc(db, 'erp_signing_secrets', id));
      const contract = await tx.get(doc(db, 'erp_contracts', id));
      const token = String(secret.data()?.token || '');
      return secret.data()?.status === 'ACTIVE' && token.length >= 16 && contract.exists() ? { token, payload: snapshotOf(contract.data(), id) } : null;
    });
    if (found) await updateDoc(doc(db, 'erp_signing_tokens', found.token), { payload: found.payload, updatedAt: new Date().toISOString() });
    return true;
  } catch {
    return false;
  }
}

/** Sau khi lưu hợp đồng. false: khách mở liên kết đã gửi có thể chưa thấy nội dung vừa lưu. */
export async function refreshContractLink(contractId: string): Promise<boolean> {
  const result = await callRefresh(contractId);
  return result === 'unavailable' ? refreshAsAdmin(contractId) : result === 'fresh';
}

const REPLACE_NOTE = 'Lập liên kết mới thì liên kết cũ không ký được nữa. Lập liên kết mới?';

/**
 * Sao chép liên kết ký của hợp đồng (hoặc một chứng từ của hợp đồng). `url` dựng sẵn, mã liên kết được thay bằng mã hiện hành.
 * Trả true khi đã có liên kết trong bộ nhớ tạm.
 */
export async function copyContractLink(contract: ERPContract, url: string, acceptance?: ContractAcceptance): Promise<boolean> {
  let link = await claimContractLink(contract.id);
  let question = '';
  if (link === 'locked') question = `Hợp đồng đã có liên kết do người khác lập. Có thể nhờ người đó hoặc trưởng phòng sao chép lại. ${REPLACE_NOTE}`;
  else if (link === 'dead') question = 'Liên kết trước đây của hợp đồng không còn dùng được. Lập liên kết mới để gửi khách?';
  else if (link !== 'failed' && !link.created && (await callRefresh(contract.id)) === 'untrusted') {
    question = `Liên kết hiện có không cập nhật được nội dung mới. ${REPLACE_NOTE}`;
  }
  if (question) {
    if (!window.confirm(question)) return false;
    link = await claimContractLink(contract.id, true);
  }
  if (typeof link === 'string') {
    window.alert('Chưa lấy được liên kết ký. Kiểm tra kết nối rồi thử lại.');
    return false;
  }
  if (acceptance) await shareAcceptance(contract, acceptance, link.token);
  await putLinkOnClipboard(url, link.token);
  return true;
}

async function putLinkOnClipboard(url: string, token: string): Promise<void> {
  const target = new URL(url);
  target.searchParams.set('token', token);
  try {
    await navigator.clipboard.writeText(target.toString());
  } catch {
    window.prompt('Sao chép liên kết này để gửi khách:', target.toString());
  }
}

/**
 * Sao chép liên kết ký của báo giá. `url` dựng sẵn, mã liên kết được thay bằng mã hiện hành (src/lib/quoteSigningLink.ts).
 * Trả true khi đã có liên kết trong bộ nhớ tạm.
 */
export async function copyQuoteLink(quoteId: string, url: string): Promise<boolean> {
  const id = sanitizeDocId(quoteId);
  const uid = auth.currentUser?.uid;
  let link = uid ? await claimQuoteLink(db, uid, id, generateCryptoSignToken) : 'failed';
  let question = '';
  if (link === 'locked') question = `Báo giá đã có liên kết do người khác lập. Có thể nhờ người đó hoặc trưởng phòng sao chép lại. ${REPLACE_NOTE}`;
  else if (link === 'dead') question = 'Liên kết trước đây của báo giá không còn dùng được. Lập liên kết mới để gửi khách?';
  if (question && uid) {
    if (!window.confirm(question)) return false;
    link = await claimQuoteLink(db, uid, id, generateCryptoSignToken, true);
  }
  if (typeof link === 'string') {
    window.alert('Chưa lấy được liên kết ký. Kiểm tra kết nối rồi thử lại.');
    return false;
  }
  await putLinkOnClipboard(url, link.token);
  return true;
}

export const QUOTE_LINK_REPLACED_NOTE =
  'Đã lưu báo giá. Nội dung khách xem đã đổi mà liên kết ký đã gửi (do người khác lập) không nhận được nội dung mới, ' +
  'nên liên kết đó không dùng để ký nữa. Hãy sao chép liên kết mới để gửi khách.';
export const QUOTE_LINK_STALE_NOTE =
  'Đã lưu báo giá. Liên kết ký đã gửi khách chưa nhận được nội dung mới, khách có thể vẫn thấy nội dung cũ. ' +
  'Hãy sao chép lại liên kết rồi gửi khách.';

/**
 * Sau khi lưu báo giá đã phát hành: chép nội dung mới vào liên kết đang có, không đổi mã liên kết.
 * Trả câu cần báo người lưu, '' khi không có gì phải làm. Chỉ báo khi nội dung khách xem vừa đổi hoặc báo giá vừa
 * phát hành lại (`wasPublished` = bản trước khi lưu đã ở trạng thái phát hành) mà liên kết đang có không cập nhật được.
 */
export async function refreshQuoteLinkAfterSave(saved: { id: string }, before: object | undefined, wasPublished: boolean): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) return '';
  const changed = Boolean(before) && (!wasPublished || quoteLinkContentChanged(before, saved));
  const result = await syncQuoteLinkAfterSave(db, uid, sanitizeDocId(saved.id), generateCryptoSignToken, changed);
  return result === 'replaced' ? QUOTE_LINK_REPLACED_NOTE : result === 'stale' ? QUOTE_LINK_STALE_NOTE : '';
}

/** Biên bản nghiệm thu, bàn giao: khách ký trên erp_acceptances, cần mã ký riêng cùng liên kết. */
async function shareAcceptance(contract: ERPContract, acceptance: ContractAcceptance, token: string): Promise<void> {
  await saveSigningSecretOnly(acceptance.id, acceptance.type === 'HANDOVER' ? 'handover' : 'acceptance', token);
  // Người không có quyền ghi biên bản vẫn sao chép được liên kết, như trước.
  await saveErpDocument('erp_acceptances', {
    ...acceptance,
    contractId: contract.id,
    entity: contract.entity,
    customerName: contract.partnerName,
    customerEmail: contract.customerEmail || '',
    viewerEmails: contract.viewerEmails || []
  }).catch(() => {});
}
