import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, Building2, CalendarDays, Car, ClipboardList, DoorOpen, Plane, Plus } from 'lucide-react';
import { useERP } from '../../../context/ERPContext';
import { auth } from '../../../lib/firebase';
import { deleteOfficeDocs, readOfficeDoc, readTaskInfo, roomHoldsNear, saveOffice, saveOfficeBatch, saveOfficeWithApproval, subscribeOffice, vehicleSlotsNear } from '../../../lib/officeAdminApi';
import { sendMeetingNotices } from '../../../lib/meetingNotifySend';
import MeetingInvitePicker from './MeetingInvitePicker';
import { MAX_MEETING_PARTICIPANTS, meetingCancelNotices, meetingSaveNotices, type MeetingNotice } from '../../../utils/meetingNotify';
import { printHtmlDocument } from '../../../utils/printUtils';
import { downloadXlsx, xlsxFailureMessage } from '../../../utils/xlsxExport';
import { recordEntityFor } from '../../../utils/dutyRoles';
import type { LegalEntityId } from '../../../types/mig';
import {
  calendarMeetings,
  canAdvanceClaim,
  canDecideOfficeApproval,
  canRejectClaim,
  CLAIM_LIMIT_DEFAULT,
  claimLimitVnd,
  claimNeedsBoard,
  claimDocId,
  claimIssues,
  claimTotal,
  dateKey,
  entitiesFor,
  followUp,
  guestIssues,
  holdFrom,
  hourKeys,
  hoursBefore,
  meetingIssues,
  monthDays,
  newOffice,
  officeStatusFromApproval,
  OFFICE_MODULE,
  parseAttachments,
  rangesOverlap,
  shiftMonth,
  startOfWeek,
  statusLabel,
  taskFromConclusion,
  thresholdDocId,
  todayIso,
  tripIssues,
  vehicleRequestIssues,
  vehicleSlotId,
  weekDays,
  addDays,
  approvalFor,
  formatVnd,
  type CalendarMode,
  type Conclusion,
  type MoneyLine,
  type OfficeActor,
  type OfficeDoc,
  type OfficeEntity,
} from '../../../utils/officeAdmin';
import { claimExcelRows, claimSheetHtml, minutesHtml, travelOrderHtml } from '../../../utils/officeAdminPrint';
import { shiftAnchor, type CalSpan } from '../../../utils/myCalendar';
import { adoptMeetingTasks, formalizeMeetingTask } from '../../../lib/workAssignApi';
import { isAssigned } from '../../../utils/assignedTask';
import { mayAssign, viewerActor } from '../../../utils/workAssign';
import { legacyPicks, withoutLegacyTwins } from '../../../utils/loginProfiles';
import { claimActorFor, emptyVehicleHint, OFFICE_LOADING, officeAccess, officeLoadMessage, pendingSaved, vehicleCatalogState, withSaved, writeEntityWithin, type OfficeLoadState } from '../../../utils/officeAccess';
import { canCancelMeetingAs, canEditMeeting, clashingVehicleSlots, draftIsStale, followUpLabel, ifMatchOf, isPartyOf, meetingStatusOnSave, splitNotices, STALE_MEETING_MESSAGE, taskIdsToRead, vnDateTime } from '../../../utils/officeMeetingSafe';
import MyCalendar from './MyCalendar';
import { useOfficeTokenAdmin } from './useOfficeTokenAdmin';

interface Props {
  selectedEntity: LegalEntityId;
  onShowToast: (message: string, type?: 'success' | 'info' | 'error') => void;
  onOpenWorkPlan?: () => void;
}

type Tab = 'calendar' | 'rooms' | 'minutes' | 'vehicles' | 'travel' | 'guests' | 'notices';

const field = 'w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs focus:border-sky-600 focus:outline-none disabled:bg-slate-100 disabled:text-slate-600';
const btn = 'inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50';
const btnPrimary = `${btn} bg-sky-700 text-white hover:bg-sky-800`;
const btnGhost = `${btn} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`;

const TABS: Array<{ key: Tab; label: string; icon: React.ElementType }> = [
  { key: 'calendar', label: 'Lịch họp', icon: CalendarDays },
  { key: 'rooms', label: 'Phòng họp', icon: DoorOpen },
  { key: 'minutes', label: 'Biên bản', icon: ClipboardList },
  { key: 'vehicles', label: 'Xe', icon: Car },
  { key: 'travel', label: 'Công tác', icon: Plane },
  { key: 'guests', label: 'Đón tiếp', icon: Building2 },
  { key: 'notices', label: 'Thông báo', icon: Bell },
];

const PARTY_HINT = 'Bạn có tên trong phiếu này nên không tự duyệt hay chuyển Kế toán được. Nhờ người khác trong Văn phòng hoặc Ban Giám đốc.';

function clock(value: string): string {
  return value.includes('T') ? value.slice(11, 16) : value;
}

const OfficeAdminPanel: React.FC<Props> = ({ selectedEntity, onShowToast, onOpenWorkPlan }) => {
  const { currentUser, userAccounts, tasks, approvals, upsertTask, upsertApproval, decideApproval, recordAuditLog } = useERP();
  const uid = auth.currentUser?.uid || currentUser?.id || '';
  const tokenAdmin = useOfficeTokenAdmin();
  const access = officeAccess(currentUser, tokenAdmin === true);
  const { manager, board: boardViewer, accountant, claimDepartment } = access;
  // Hồ sơ quản trị: chờ đọc token rồi mới chọn truy vấn, tránh tải hai lần.
  const accessReady = currentUser?.role !== 'SUPREME_ADMIN' || tokenAdmin !== null;
  const actor: OfficeActor | null = currentUser && uid ? {
    uid,
    name: currentUser.fullName || 'Nhân sự',
    departmentCode: currentUser.departmentCode || '',
    departmentName: currentUser.departmentName || '',
    entity: currentUser.entity || 'MIG',
    role: currentUser.role,
    status: currentUser.status,
    accountKind: currentUser.accountKind,
  } : null;
  const entities = entitiesFor(actor?.entity || 'MIG', selectedEntity);
  const [chosenEntity, setWriteEntity] = useState<OfficeEntity>(recordEntityFor(currentUser, selectedEntity));
  const writeEntity = writeEntityWithin(chosenEntity, entities);
  const [docs, setDocs] = useState<OfficeDoc[]>([]);
  const [loadState, setLoadState] = useState<OfficeLoadState>(OFFICE_LOADING);
  const [tab, setTab] = useState<Tab>('calendar');
  const [anchor, setAnchor] = useState(todayIso());
  const [mode, setMode] = useState<CalendarMode>('mine');
  const [span, setSpan] = useState<CalSpan>('week');
  const [deptFilter, setDeptFilter] = useState(currentUser?.departmentCode || '');
  const [draft, setDraft] = useState<OfficeDoc | null>(null);
  // Phiếu đăng ký xe đang nhập dở, cất lại khi mở form Thêm xe rồi trả về sau khi lưu hoặc đóng.
  const [heldRequest, setHeldRequest] = useState<OfficeDoc | null>(null);
  // Xe vừa lưu, ghép vào danh mục cho tới khi máy chủ đẩy bản mới về.
  const [savedVehicles, setSavedVehicles] = useState<OfficeDoc[]>([]);
  const draftRef = useRef<OfficeDoc | null>(null);
  draftRef.current = draft;
  const [busy, setBusy] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [taskStatus, setTaskStatus] = useState<Record<string, string>>({});
  // Việc đọc thẳng từ máy chủ mà chưa giao chính thức (việc của cuộc họp cũ có thể không nằm trong danh sách việc đang đồng bộ).
  const [looseTaskIds, setLooseTaskIds] = useState<string[]>([]);
  const [roomHits, setRoomHits] = useState<OfficeDoc[]>([]);
  const [vehicleHits, setVehicleHits] = useState<OfficeDoc[]>([]);
  const [allowRoomOverlap, setAllowRoomOverlap] = useState(false);
  const [morePages, setMorePages] = useState(false);
  const synced = useRef(new Set<string>());
  const formRef = useRef<HTMLDivElement>(null);
  const loadMoreRef = useRef<() => Promise<{ more: boolean; failed: boolean }>>(async () => ({ more: false, failed: false }));

  useEffect(() => {
    setWriteEntity(recordEntityFor(currentUser, selectedEntity));
  }, [currentUser, selectedEntity]);

  useEffect(() => {
    if (!draft) return;
    formRef.current?.scrollIntoView({ block: 'center' });
  }, [draft?.id, draft?.kind]);

  useEffect(() => {
    if (!draft || draft.kind !== 'MEETING' || !draft.roomId) {
      setRoomHits([]);
      return undefined;
    }
    let stop = false;
    void roomHoldsNear(draft.entity, draft.roomId, draft.startsAt, draft.endsAt).then((rows) => {
      if (!stop) setRoomHits(rows.filter((row) => row.id !== `hold-${draft.id}` && row.status !== 'CANCELLED'));
    }).catch(() => { if (!stop) setRoomHits([]); });
    return () => { stop = true; };
  }, [draft?.id, draft?.roomId, draft?.startsAt, draft?.endsAt, draft?.entity, draft?.kind]);

  useEffect(() => {
    if (!draft || draft.kind !== 'VEHICLE_REQ' || !draft.vehicleId) {
      setVehicleHits([]);
      return undefined;
    }
    let stop = false;
    void vehicleSlotsNear(draft.entity, draft.vehicleId, draft.startsAt, draft.endsAt).then((rows) => {
      if (!stop) setVehicleHits(clashingVehicleSlots(rows, draft.id, draft.startsAt, draft.endsAt));
    }).catch(() => { if (!stop) setVehicleHits([]); });
    return () => { stop = true; };
  }, [draft?.id, draft?.vehicleId, draft?.startsAt, draft?.endsAt, draft?.entity, draft?.kind]);

  useEffect(() => {
    if (!accessReady) return undefined;
    const sub = subscribeOffice(uid, entities, { manager, board: boardViewer, accountant, claimDepartment }, setDocs, setLoadState);
    loadMoreRef.current = sub.loadMore;
    return sub.stop;
  }, [uid, entities.join(','), accessReady, manager, boardViewer, accountant, claimDepartment]);

  useEffect(() => {
    setSavedVehicles((prev) => {
      const next = pendingSaved(docs, prev);
      return next.length === prev.length ? prev : next;
    });
  }, [docs]);

  // Việc của biên bản đang mở luôn được đọc trạng thái, kể cả cuộc họp cũ nằm cuối danh sách.
  const taskIds = taskIdsToRead(docs, tab === 'minutes' && draft?.kind === 'MEETING' ? draft : null).join('|');
  useEffect(() => {
    const ids = taskIds.split('|').filter(Boolean);
    if (!ids.length) return undefined;
    let stop = false;
    void Promise.all(ids.map(async (id) => ({ id, info: await readTaskInfo(id) }))).then((rows) => {
      if (stop) return;
      const next: Record<string, string> = {};
      rows.forEach((row) => { if (row.info?.status) next[row.id] = row.info.status; });
      tasks.forEach((task) => { if (ids.includes(task.id)) next[task.id] = task.status; });
      setTaskStatus(next);
      setLooseTaskIds(rows.filter((row) => row.info && !row.info.assigned).map((row) => row.id));
    });
    return () => { stop = true; };
  }, [taskIds, tasks]);

  useEffect(() => {
    if (!manager && !claimDepartment && !boardViewer) return;
    docs.forEach((doc) => {
      if (!doc.approvalId || (doc.status !== 'PENDING' && doc.status !== 'DEPT_OK')) return;
      const approval = approvals.find((item) => item.id === doc.approvalId);
      const next = officeStatusFromApproval(approval?.status || '');
      if (!next) return;
      if (doc.kind === 'TRIP_CLAIM' && next === 'APPROVED' && claimNeedsBoard(doc) && doc.status !== 'DEPT_OK') return;
      const key = `${doc.id}:${doc.status}:${next}`;
      if (synced.current.has(key)) return;
      synced.current.add(key);
      const stamp = new Date().toISOString();
      void saveOffice({ ...doc, status: next, updatedAt: stamp }).then(() => {
        if (doc.kind === 'VEHICLE_REQ' && next === 'REJECTED' && doc.slotIds.length) return deleteOfficeDocs(doc.slotIds);
        return undefined;
      }).catch(() => undefined);
    });
  }, [approvals, docs, manager, claimDepartment, boardViewer]);

  // Một người còn hồ sơ cũ trùng email: chỉ chọn được hồ sơ đăng nhập. Bản ghi cũ dùng hồ sơ cũ thì từng ô tự hiện riêng.
  const people = useMemo(() => withoutLegacyTwins(userAccounts).filter((account) => (
    account.status === 'ACTIVE' && account.accountKind !== 'CUSTOMER'
    && (account.entity === 'ALL' || entities.includes(account.entity as OfficeEntity))
  )), [userAccounts, entities]);
  const rooms = docs.filter((doc) => doc.kind === 'ROOM' && doc.status !== 'CANCELLED' && entities.includes(doc.entity));
  const vehicles = withSaved(docs, savedVehicles).filter((doc) => doc.kind === 'VEHICLE' && doc.status !== 'CANCELLED' && entities.includes(doc.entity));
  const catalogState = vehicleCatalogState(loadState, entities);
  const requestCatalog = vehicleCatalogState(loadState, draft ? [draft.entity] : []);
  const requestVehicles = vehicles.filter((vehicle) => vehicle.entity === draft?.entity);
  const meetings = calendarMeetings(docs, uid, manager ? mode : 'mine', deptFilter).filter((meeting) => (
    !meeting.confidential || boardViewer || meeting.ownerUid === uid || meeting.participantUids.includes(uid) || meeting.chairUid === uid
  ));
  const { received: notices, sent: sentNotices } = splitNotices(docs, uid);
  const myTrips = docs.filter((doc) => doc.kind === 'TRIP' && (doc.ownerUid === uid || doc.participantUids.includes(uid) || manager || boardViewer || (accountant && doc.status === 'CHUYEN_KE_TOAN')));
  const approvedTrips = myTrips.filter((doc) => doc.status === 'APPROVED' || doc.status === 'CHUYEN_KE_TOAN');

  const patch = (partial: Partial<OfficeDoc>) => {
    if ('roomId' in partial || 'startsAt' in partial || 'endsAt' in partial) setAllowRoomOverlap(false);
    setDraft((prev) => (prev ? { ...prev, ...partial } : prev));
  };

  const closeDraft = () => {
    setAllowRoomOverlap(false);
    setDraft(null);
  };

  const audit = (action: string, doc: OfficeDoc, summary: string) => recordAuditLog({
    moduleCode: OFFICE_MODULE,
    action,
    targetId: doc.id,
    targetCode: doc.title.slice(0, 60) || doc.kind,
    summary,
    entity: doc.entity,
  });

  // Lời mời / đổi lịch / bỏ khỏi danh sách / hủy: soạn ở utils/meetingNotify.ts, gửi NOTICE + chat ở lib/meetingNotifySend.ts.
  const notifyMeeting = async (meeting: OfficeDoc, notices: MeetingNotice[]): Promise<boolean> => (
    actor ? sendMeetingNotices(actor, meeting, notices) : true
  );

  const run = async (work: () => Promise<void>) => {
    if (!actor) return;
    setBusy(true);
    try {
      await work();
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      const denied = /permission|PERMISSION_DENIED/i.test(raw);
      onShowToast(denied ? 'Không lưu được vì tài khoản chưa có quyền trên hồ sơ này.' : (raw || 'Không lưu được.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const saveMeeting = () => run(async () => {
    if (!draft || !actor) return;
    const issues = meetingIssues(draft);
    if (issues.length) throw new Error(issues[0]);
    // Cuộc họp đã lưu mà trôi khỏi phần đang tải thì đọc thẳng từ máy chủ; cuộc họp mới thì không có bản nào.
    const before = docs.find((row) => row.id === draft.id && row.kind === 'MEETING') || await readOfficeDoc(draft.id);
    if (!canEditMeeting(before, uid)) throw new Error('Chỉ người lập cuộc họp sửa được lịch này.');
    if (draftIsStale(draft, before)) throw new Error(STALE_MEETING_MESSAGE);
    const editingOwn = draft.ownerUid === uid || !docs.some((row) => row.id === draft.id);
    const participants = [...new Set([...(editingOwn ? [uid] : [draft.ownerUid]), draft.chairUid, ...draft.participantUids].filter(Boolean))];
    if (participants.length > MAX_MEETING_PARTICIPANTS) throw new Error(`Mỗi cuộc họp mời tối đa ${MAX_MEETING_PARTICIPANTS} người (đang chọn ${participants.length}). Bỏ bớt người hoặc tách cuộc họp.`);
    const next: OfficeDoc = { ...draft, participantUids: participants, status: meetingStatusOnSave(draft.status), updatedAt: new Date().toISOString() };
    const clashes = roomHits.filter((row) => rangesOverlap(row.startsAt, row.endsAt, next.startsAt, next.endsAt) && row.status !== 'CANCELLED');
    if (next.roomId && next.status !== 'CANCELLED' && clashes.length && !allowRoomOverlap) {
      throw new Error('Phòng đang trùng giờ. Xem danh sách bên dưới, hoặc bấm "Vẫn lưu dù trùng phòng".');
    }
    // Chỗ giữ phòng của cuộc họp đã lưu: đọc thẳng từ máy chủ (có thể nằm ngoài trang đang tải), để giữ đúng ngày tạo mà máy chủ so.
    const existingHold = before ? await readOfficeDoc(`hold-${next.id}`) : null;
    const guard = ifMatchOf(draft, before);
    const match = typeof guard === 'string' ? { [next.id]: guard } : {};
    if (next.roomId && next.status !== 'CANCELLED') {
      const hold = holdFrom(next, 'room', next.updatedAt);
      if (existingHold) hold.createdAt = existingHold.createdAt;
      await saveOfficeBatch([next, hold], match);
    } else if (existingHold && existingHold.status !== 'CANCELLED') {
      // Bỏ phòng: trả chỗ giữ trong cùng một lần ghi với lịch họp, không để lịch đã đổi mà phòng còn bị giữ.
      await saveOfficeBatch([next, { ...existingHold, status: 'CANCELLED', updatedAt: next.updatedAt }], match);
    } else {
      await saveOffice(next, guard);
    }
    const notices = meetingSaveNotices(before, next, uid, roomName);
    const sent = await notifyMeeting(next, notices);
    await audit('LUU_LICH_HOP', next, `Lưu cuộc họp ${next.title}`);
    setAllowRoomOverlap(false);
    setDraft(null);
    if (!sent) onShowToast('Đã lưu cuộc họp nhưng chưa ghi được thông báo trong phân hệ. Tin chat vẫn được gửi nếu mở được.', 'info');
    else onShowToast(notices.length ? 'Đã lưu cuộc họp và gửi thông báo.' : 'Đã lưu cuộc họp.', 'success');
  });

  const cancelMeeting = (reason = '') => run(async () => {
    if (!draft) return;
    const stored = docs.find((row) => row.id === draft.id && row.kind === 'MEETING');
    if (!stored) throw new Error('Không thấy cuộc họp để hủy.');
    // Đọc chỗ giữ phòng trước rồi hủy cả hai trong một lần ghi: không còn cảnh họp đã hủy mà phòng vẫn bị giữ.
    const hold = await readOfficeDoc(`hold-${stored.id}`);
    const stamp = new Date().toISOString();
    const next = { ...stored, status: 'CANCELLED', updatedAt: stamp };
    if (hold && hold.status !== 'CANCELLED') await saveOfficeBatch([next, { ...hold, status: 'CANCELLED', updatedAt: stamp }]);
    else await saveOffice(next);
    const sent = stored.status === 'CANCELLED' ? true : await notifyMeeting(next, meetingCancelNotices(stored, uid, reason));
    await audit('LUU_LICH_HOP', next, `Hủy cuộc họp ${next.title}${reason.trim() ? `. Lý do: ${reason.trim().slice(0, 200)}` : ''}`);
    closeDraft();
    onShowToast(sent ? 'Đã hủy cuộc họp và báo người được mời.' : 'Đã hủy cuộc họp nhưng chưa ghi được thông báo trong phân hệ.', sent ? 'success' : 'info');
  });

  const saveCatalog = () => run(async () => {
    if (!draft || !actor) return;
    if (!draft.title.trim()) throw new Error(draft.kind === 'ROOM' ? 'Nhập tên phòng.' : 'Nhập tên xe.');
    if (draft.kind === 'VEHICLE' && !draft.plate.trim()) throw new Error('Nhập biển số xe, ví dụ 30A-123.45. Xe chưa có biển thì ghi "Chưa có biển".');
    const next = { ...draft, status: 'ACTIVE', updatedAt: new Date().toISOString() };
    await saveOffice(next);
    // Trả phiếu trước khi ghi nhật ký, để nhật ký lỗi cũng không làm mất phiếu đang nhập.
    if (next.kind === 'VEHICLE') setSavedVehicles((prev) => [next, ...prev.filter((row) => row.id !== next.id)]);
    // Người dùng đã rời form trong lúc lưu thì giữ nguyên thứ đang mở.
    const stillOpen = draftRef.current?.id === next.id;
    const request = stillOpen && next.kind === 'VEHICLE' ? heldRequest : null;
    const pick = request && next.entity === request.entity && (!request.vehicleId || !docs.some((row) => row.id === next.id));
    if (stillOpen) {
      setDraft(request && pick ? { ...request, vehicleId: next.id } : request);
      setHeldRequest(null);
    }
    onShowToast(pick ? 'Đã lưu xe và chọn vào phiếu đăng ký.' : 'Đã lưu.', 'success');
    await audit(next.kind === 'ROOM' ? 'LUU_PHONG' : 'LUU_XE', next, `Lưu ${next.title}`);
  });

  const saveVehicleRequest = () => run(async () => {
    if (!draft || !actor) return;
    if (!draft.vehicleId && !requestVehicles.length) throw new Error(emptyVehicleHint(manager, vehicleCatalogState(loadState, [draft.entity]), draft.entity));
    const missing = vehicleRequestIssues(draft);
    if (missing.length) throw new Error(missing[0]);
    const keys = hourKeys(draft.startsAt, draft.endsAt);
    if (!keys.length) throw new Error('Khung giờ đăng ký xe chưa hợp lệ.');
    const last = keys[keys.length - 1];
    const nextHour = hoursBefore(`${last.slice(0, 4)}-${last.slice(4, 6)}-${last.slice(6, 8)}T${last.slice(9, 11)}:00`, -1);
    if (keys.length === 6 && nextHour < draft.endsAt) throw new Error('Mỗi lần đăng ký xe tối đa 6 giờ.');
    const near = await vehicleSlotsNear(draft.entity, draft.vehicleId, draft.startsAt, draft.endsAt);
    if (clashingVehicleSlots(near, draft.id, draft.startsAt, draft.endsAt).length) throw new Error('Xe đã có lịch trùng giờ.');
    const vehicle = vehicles.find((row) => row.id === draft.vehicleId);
    if (!vehicle) throw new Error('Không thấy xe đã chọn trong danh mục. Chọn lại xe rồi gửi.');
    const slotKey = keys[0];
    const slotIds = keys.map((key) => vehicleSlotId(draft.vehicleId, key));
    const prior = docs.find((row) => row.id === draft.id);
    const next: OfficeDoc = { ...draft, title: draft.title.trim() || `Xe ${vehicle.plate}`.trim(), status: 'PENDING', plate: vehicle.plate, slotKey, slotIds, updatedAt: new Date().toISOString() };
    const approval = approvalFor(next, actor.departmentName, actor.name, prior?.status === 'REJECTED');
    next.approvalId = approval.id;
    if (prior) next.createdAt = prior.createdAt;
    if (prior?.status === 'PENDING') {
      await upsertApproval(approval as unknown as Parameters<typeof upsertApproval>[0]);
      await saveOffice({ ...prior, approvalId: approval.id, updatedAt: next.updatedAt });
      await audit('TRINH_XE', next, `Gắn lại phiếu đăng ký xe ${next.title}`);
      setDraft(null);
      onShowToast('Đã gắn lại phiếu phê duyệt cho đăng ký đang chờ.', 'success');
      return;
    }
    const locks = slotIds.map((id, index) => newOffice('VSLOT', actor, next.updatedAt, {
      id, title: 'Giữ xe', status: 'HELD', vehicleId: next.vehicleId, slotKey: keys[index], bookingId: next.id,
      startsAt: `${keys[index].slice(0, 4)}-${keys[index].slice(4, 6)}-${keys[index].slice(6, 8)}T${keys[index].slice(9, 11)}:00`,
      endsAt: next.endsAt, entity: next.entity, confidential: false, note: '',
    }));
    try {
      await saveOfficeWithApproval([next, ...locks], approval);
    } catch (err) {
      // Hai người gửi cùng lúc: ô giờ đã thuộc phiếu kia nên máy chủ từ chối. Báo đúng là trùng giờ, không báo thiếu quyền.
      const again = await vehicleSlotsNear(next.entity, next.vehicleId, next.startsAt, next.endsAt).catch(() => []);
      if (clashingVehicleSlots(again, next.id, next.startsAt, next.endsAt).length) throw new Error('Xe vừa có người khác đăng ký trùng giờ. Chọn khung giờ khác.');
      throw err;
    }
    await audit('TRINH_XE', next, `Trình đăng ký xe ${next.title}`);
    setDraft(null);
    onShowToast('Đã gửi đăng ký xe. Phiếu nằm ở Mục 19 để phê duyệt.', 'success');
  });

  const saveTrip = () => run(async () => {
    if (!draft || !actor) return;
    const issues = tripIssues(draft);
    if (issues.length) throw new Error(issues[0]);
    const names = [...people, ...legacyPicks(userAccounts, draft.participantUids)].filter((person) => draft.participantUids.includes(person.id)).map((person) => person.fullName);
    const prior = docs.find((row) => row.id === draft.id);
    const next: OfficeDoc = { ...draft, title: names.join(', ') || draft.title || actor.name, status: 'PENDING', totalVnd: Math.max(0, Math.round(draft.totalVnd)), updatedAt: new Date().toISOString() };
    const approval = approvalFor(next, actor.departmentName, actor.name, prior?.status === 'REJECTED');
    next.approvalId = approval.id;
    if (prior) next.createdAt = prior.createdAt;
    await saveOfficeWithApproval([next], approval);
    await audit('TRINH_CONG_TAC', next, `Trình giấy đi công tác ${next.destination}`);
    setDraft(null);
    onShowToast('Đã trình giấy đi công tác.', 'success');
  });

  const saveClaim = () => run(async () => {
    if (!draft || !actor) return;
    const issues = claimIssues(draft);
    if (issues.length) throw new Error(issues[0]);
    if (draft.lines.filter((line) => line.label.trim()).length > 8) throw new Error('Tối đa 8 dòng chi phí.');
    const trip = docs.find((row) => row.id === draft.tripId);
    if (!trip || trip.status !== 'APPROVED') throw new Error('Chỉ quyết toán chuyến đã được duyệt.');
    if (trip.ownerUid !== uid && !trip.participantUids.includes(uid)) throw new Error('Chỉ người đi trong chuyến mới lập đề nghị.');
    const claimId = claimDocId(draft.tripId);
    const prior = docs.find((row) => row.id === claimId) || await readOfficeDoc(claimId);
    // Mỗi chuyến một đề nghị. Đề nghị đang chờ hoặc đã duyệt thì máy chủ không cho ghi đè.
    if (prior && prior.status !== 'DRAFT' && prior.status !== 'REJECTED') {
      throw new Error(`Chuyến này đã có đề nghị thanh toán (${statusLabel(prior.status)}). Mỗi chuyến chỉ lập một đề nghị.`);
    }
    const threshold = docs.find((row) => row.kind === 'THRESHOLD' && row.entity === draft.entity);
    const limit = prior ? prior.limitVnd : (threshold ? claimLimitVnd(threshold.limitVnd) : CLAIM_LIMIT_DEFAULT);
    const lines = draft.lines.filter((line) => line.label.trim()).slice(0, 8).map((line) => ({
      ...line,
      amountVnd: Math.max(0, Math.round(line.amountVnd)),
    }));
    const total = claimTotal(lines);
    const next: OfficeDoc = {
      ...draft,
      id: claimId,
      createdAt: prior?.createdAt || draft.createdAt,
      departmentCode: prior?.departmentCode || draft.departmentCode,
      limitVnd: limit,
      lines,
      title: draft.title.trim() || `Công tác phí ${trip?.destination || ''}`.trim(),
      destination: trip?.destination || draft.destination,
      startsAt: trip?.startsAt || draft.startsAt,
      endsAt: trip?.endsAt || draft.endsAt,
      status: 'PENDING',
      totalVnd: total,
      updatedAt: new Date().toISOString(),
    };
    const approval = approvalFor(next, actor.departmentName, actor.name, prior?.status === 'REJECTED');
    next.approvalId = approval.id;
    await saveOfficeWithApproval([next], approval);
    await audit('TRINH_CONG_TAC_PHI', next, `Trình thanh toán công tác phí ${formatVnd(total)} — không ghi sổ`);
    setDraft(null);
    onShowToast('Đã trình đề nghị thanh toán. Chưa ghi sổ kế toán.', 'success');
  });

  const saveGuest = () => run(async () => {
    if (!draft) return;
    const issues = guestIssues(draft);
    if (issues.length) throw new Error(issues[0]);
    const next = { ...draft, status: 'OPEN', updatedAt: new Date().toISOString() };
    await saveOffice(next);
    await audit('DON_KHACH', next, `Ghi nhận khách ${next.title}`);
    setDraft(null);
    onShowToast('Đã ghi sổ đón khách.', 'success');
  });

  const saveMinutes = () => run(async () => {
    if (!draft) return;
    if (!draft.minutes.trim() && draft.conclusions.every((row) => !row.text.trim())) throw new Error('Nhập diễn biến hoặc ít nhất một kết luận.');
    // Người lập và chủ trì cùng ghi biên bản: ai mở trước mà lưu sau thì không được ghi đè bản mới hơn.
    if (draftIsStale(draft, docs.find((row) => row.id === draft.id && row.kind === 'MEETING'))) throw new Error(STALE_MEETING_MESSAGE);
    // Việc phát sinh được tạo trước khi lưu biên bản, nên đọc lại bản đang lưu từ máy chủ rồi mới làm tiếp:
    // danh sách trên màn hình có thể chậm vài giây, hoặc cuộc họp đã trôi khỏi phần đang tải.
    const stored = await readOfficeDoc(draft.id);
    if (!stored) throw new Error('Không đọc được cuộc họp này trên máy chủ. Bấm Đóng rồi mở lại cuộc họp.');
    if (draftIsStale(draft, stored)) throw new Error(STALE_MEETING_MESSAGE);
    const stamp = new Date().toISOString();
    const conclusions = draft.conclusions.map((row, index) => (
      row.text.trim() ? { ...row, taskId: row.taskId || `tsk-oa-${draft.id}-${index + 1}` } : row
    ));
    for (let index = 0; index < conclusions.length; index += 1) {
      const row = conclusions[index];
      if (!row.text.trim()) continue;
      // Kết luận đã giao từ lần lưu trước thì không tạo lại (việc do máy chủ quản lý, xem functions/src/workAssign.ts).
      if (!draft.conclusions[index]?.taskId && !tasks.some((task) => task.id === row.taskId) && !taskStatus[row.taskId]) {
        await upsertTask(taskFromConclusion({ ...draft, conclusions }, row, index, stamp));
      }
    }
    const next = { ...draft, conclusions, status: 'MINUTED', updatedAt: stamp };
    await saveOffice(next, ifMatchOf(draft, stored));
    const pending = !actor ? '' : await adoptMeetingTasks(actor, next.id, conclusions.filter((row, index) => row.taskId && !draft.conclusions[index]?.taskId).map((row) => row.taskId));
    await audit('BIEN_BAN', next, `Lưu biên bản ${next.title}`);
    setDraft(null);
    onShowToast(pending || 'Đã lưu biên bản và giao việc phát sinh.', pending ? 'info' : 'success');
  });

  const formalize = (taskId: string) => run(async () => {
    if (!actor) return;
    await formalizeMeetingTask(actor, taskId);
    setLooseTaskIds((prev) => prev.filter((id) => id !== taskId));
    onShowToast('Đã giao chính thức.', 'success');
  });

  const markDeptOk = (doc: OfficeDoc) => run(async () => {
    await saveOffice({ ...doc, status: 'DEPT_OK', updatedAt: new Date().toISOString() });
    onShowToast('Phòng đã duyệt. Phần vượt ngưỡng chờ Ban Giám đốc.', 'success');
  });

  const decide = (doc: OfficeDoc, decision: 'Đã phê duyệt' | 'Từ chối') => run(async () => {
    const claimStep = doc.kind === 'TRIP_CLAIM' ? canAdvanceClaim(claimActorFor(actor, access), doc) : '';
    const allowed = doc.kind === 'TRIP_CLAIM'
      ? (decision === 'Từ chối' ? canRejectClaim(claimActorFor(actor, access), doc) : claimStep === 'FINAL')
      : canDecideOfficeApproval(actor, doc.ownerUid);
    if (!allowed) throw new Error('Bạn không có quyền duyệt phiếu này.');
    if (isPartyOf(doc, uid)) throw new Error(PARTY_HINT);
    if (doc.kind === 'TRIP_CLAIM' && decision === 'Đã phê duyệt' && claimNeedsBoard(doc) && doc.status !== 'DEPT_OK') {
      throw new Error('Đề nghị vượt ngưỡng cần trưởng phòng duyệt trước, rồi mới đến Ban Giám đốc.');
    }
    if (!doc.approvalId) throw new Error('Phiếu chưa được trình lên Mục 19.');
    if (decision === 'Từ chối' && !rejectReason.trim()) throw new Error('Nhập lý do từ chối.');
    await decideApproval(doc.approvalId, decision, rejectReason.trim());
    await audit(decision === 'Đã phê duyệt' ? 'DUYET' : 'TU_CHOI', doc, `${decision} ${doc.title}`);
    setRejectReason('');
    onShowToast(decision === 'Đã phê duyệt' ? 'Đã phê duyệt.' : 'Đã từ chối.', 'success');
  });

  const handToAccounting = (doc: OfficeDoc) => run(async () => {
    if (doc.status !== 'APPROVED') throw new Error('Chỉ chuyển kế toán sau khi phiếu đã được duyệt.');
    if (isPartyOf(doc, uid)) throw new Error(PARTY_HINT);
    const next = { ...doc, status: 'CHUYEN_KE_TOAN', updatedAt: new Date().toISOString() };
    await saveOffice(next);
    await audit('CHUYEN_KE_TOAN', next, `Chuyển kế toán ${next.title}. Không ghi sổ.`);
    onShowToast('Đã đánh dấu chuyển Kế toán. Không ghi vào sổ kế toán.', 'success');
  });

  const openNew = (kind: OfficeDoc['kind'], extra: Partial<OfficeDoc> = {}) => {
    if (!actor) return;
    const now = new Date().toISOString();
    const base = newOffice(kind, { ...actor, entity: writeEntity }, now, { entity: writeEntity, ...extra });
    setAllowRoomOverlap(false);
    setDraft(base);
  };

  const openVehicle = (vehicle?: OfficeDoc) => {
    const request = draft?.kind === 'VEHICLE_REQ' ? draft : heldRequest;
    setHeldRequest(request);
    if (vehicle) setDraft(vehicle);
    else openNew('VEHICLE', { status: 'ACTIVE', ...(request ? { entity: request.entity } : {}) });
  };

  const closeVehicle = () => {
    setDraft(heldRequest);
    setHeldRequest(null);
  };

  const canCancelMeeting = (meeting: OfficeDoc) => canCancelMeetingAs(meeting, uid, { manager, board: boardViewer });

  const roomName = (id: string) => rooms.find((room) => room.id === id)?.title || '';
  const vehicleName = (id: string) => {
    const vehicle = vehicles.find((row) => row.id === id);
    return vehicle ? `${vehicle.title} (${vehicle.plate})` : '';
  };

  if (!actor || currentUser?.status !== 'ACTIVE' || currentUser.accountKind === 'CUSTOMER') {
    return <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">Phân hệ này dành cho nhân sự đang làm việc.</p>;
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-sky-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Họp, phòng họp, xe và công tác</h2>
            <p className="mt-1 max-w-3xl text-xs text-slate-600">
              Lịch họp theo người, theo phòng và theo Ban Giám đốc. Đăng ký xe, giấy đi đường và thanh toán công tác phí đi qua Mục 19.
              Thanh toán chỉ chuyển Phòng Kế toán, không ghi sổ.
            </p>
          </div>
          {entities.length > 1 && (
            <label className="text-xs text-slate-600">
              Pháp nhân ghi mới
              <select className={`${field} mt-1`} value={writeEntity} onChange={(event) => setWriteEntity(event.target.value as OfficeEntity)}>
                {entities.map((entity) => <option key={entity} value={entity}>{entity}</option>)}
              </select>
            </label>
          )}
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {TABS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button key={item.key} type="button" onClick={() => { setTab(item.key); setDraft(null); setHeldRequest(null); }} className={`${btn} ${active ? 'bg-sky-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>
                <Icon className="h-3.5 w-3.5" />
                {item.label}
                {item.key === 'notices' && notices.length > 0 && <span className="rounded-full bg-white/20 px-1.5">{notices.length}</span>}
              </button>
            );
          })}
        </div>
        {loadState.issues.length > 0 && <p className="mt-2 text-xs text-red-700">{officeLoadMessage(loadState.issues)}</p>}
        <button type="button" className={`${btnGhost} mt-2`} onClick={() => {
          void loadMoreRef.current().then(({ more, failed }) => {
            setMorePages(more);
            if (failed) onShowToast('Chưa tải thêm được hồ sơ cũ hơn. Thử lại sau.', 'error');
            else onShowToast(more ? 'Đã tải thêm hồ sơ cũ hơn. Bấm lần nữa để tải tiếp.' : 'Đã tải hết hồ sơ cũ hơn.', 'info');
          });
        }}>Xem thêm</button>
      </div>

      {tab === 'calendar' && (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={btnGhost} onClick={() => setAnchor(shiftAnchor(anchor, span, -1))}>Trước</button>
            <button type="button" className={btnGhost} onClick={() => setAnchor(todayIso())}>Hôm nay</button>
            <button type="button" className={btnGhost} onClick={() => setAnchor(shiftAnchor(anchor, span, 1))}>Sau</button>
            <select className={field + ' w-auto'} value={span} onChange={(event) => setSpan(event.target.value as CalSpan)}>
              <option value="day">Ngày</option>
              <option value="week">Tuần</option>
              <option value="month">Tháng</option>
            </select>
            <select className={field + ' w-auto'} value={mode} onChange={(event) => setMode(event.target.value as CalendarMode)} disabled={!manager && mode === 'mine'}>
              <option value="mine">Lịch của tôi</option>
              {manager && <option value="bgd">Lịch Ban Giám đốc</option>}
              {manager && <option value="dept">Theo phòng</option>}
            </select>
            {manager && mode === 'dept' && (
              <select className={field + ' w-auto'} value={deptFilter} onChange={(event) => setDeptFilter(event.target.value)}>
                {[...new Set(people.map((person) => person.departmentCode).filter(Boolean))].map((code) => (
                  <option key={code} value={code}>{people.find((person) => person.departmentCode === code)?.departmentName || code}</option>
                ))}
              </select>
            )}
            <button type="button" className={btnPrimary} onClick={() => openNew('MEETING', { status: 'SCHEDULED', chairUid: uid, chairName: actor.name, participantUids: [uid], startsAt: `${anchor}T08:30`, endsAt: `${anchor}T09:30`, scope: actor.departmentCode === 'BAN_TONG_GIAM_DOC' ? 'BGD' : '' })}>
              <Plus className="h-3.5 w-3.5" /> Tạo cuộc họp
            </button>
          </div>
          {draft?.kind === 'MEETING' && (
            <div ref={formRef}>
            <MeetingForm
              draft={draft}
              rooms={rooms}
              people={people}
              docs={docs}
              manager={manager}
              busy={busy}
              onChange={patch}
              onClose={closeDraft}
              onSave={saveMeeting}
              onCancel={cancelMeeting}
              canCancel={docs.some((row) => row.id === draft.id) && canCancelMeeting(draft)}
              readOnly={!canEditMeeting(docs.find((row) => row.id === draft.id), uid)}
              roomHits={roomHits}
              allowOverlap={allowRoomOverlap}
              onAllowOverlap={() => { setAllowRoomOverlap(true); }}
              canFlag={boardViewer}
            />
            </div>
          )}
          <MyCalendar
            anchor={anchor}
            span={span}
            meetings={meetings}
            uid={uid}
            personal={!manager || mode === 'mine'}
            roomName={roomName}
            onOpenMeeting={(meeting) => { setAllowRoomOverlap(false); setDraft(meeting); }}
            onOpenWorkPlan={onOpenWorkPlan}
            onPickDay={(day) => { setAnchor(day); setSpan('day'); }}
          />
        </section>
      )}

      {tab === 'rooms' && (
        <CatalogTab
          title="Phòng họp theo pháp nhân"
          hint="Đặt phòng ngay trong lịch họp. Ô đã giữ chỗ không đặt trùng giờ."
          manager={manager}
          rows={rooms}
          holds={docs.filter((doc) => doc.kind === 'HOLD' && doc.roomId && entities.includes(doc.entity))}
          resourceLabel={(id) => roomName(id)}
          resourceKey="roomId"
          onCreate={() => openNew('ROOM', { status: 'ACTIVE', title: '' })}
          draft={draft?.kind === 'ROOM' ? draft : null}
          onChange={patch}
          onSave={saveCatalog}
          onClose={() => setDraft(null)}
          busy={busy}
        />
      )}

      {tab === 'minutes' && (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-bold text-slate-900">Biên bản họp và việc phát sinh</h3>
          <p className="text-xs text-slate-600">Mỗi kết luận tạo một việc, giao người thực hiện và hạn. Theo dõi ở Mục 23, thẻ Giao việc; trạng thái việc hiện lại trên cuộc họp.</p>
          <ul className="space-y-2">
            {docs.filter((doc) => doc.kind === 'MEETING' && (manager || doc.ownerUid === uid || doc.participantUids.includes(uid) || doc.chairUid === uid)).length === 0 && (
              <li className="text-xs text-slate-500">Chưa có cuộc họp để ghi biên bản.</li>
            )}
            {docs.filter((doc) => doc.kind === 'MEETING' && (manager || doc.ownerUid === uid || doc.participantUids.includes(uid) || doc.chairUid === uid)).map((meeting) => {
              const progressLabel = followUpLabel(meeting.conclusions, taskStatus);
              return (
                <li key={meeting.id} className="rounded-xl border border-slate-200 p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-slate-900">{meeting.title}</p>
                      <p className="text-slate-500">{meeting.startsAt.replace('T', ' ')} · {statusLabel(meeting.status)} · {progressLabel}</p>
                    </div>
                    <div className="flex gap-1">
                      {(meeting.ownerUid === uid || meeting.chairUid === uid) && (
                        <button type="button" className={btnGhost} onClick={() => setDraft(meeting)}>Ghi biên bản</button>
                      )}
                      {meeting.minutes && <button type="button" className={btnGhost} onClick={() => printHtmlDocument(`Biên bản ${meeting.title}`, minutesHtml(meeting))}>In A4</button>}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          {draft?.kind === 'MEETING' && tab === 'minutes' && (
            <MinutesForm draft={draft} people={people} tasks={Object.entries(taskStatus).map(([id, status]) => ({ id, status }))} busy={busy} onChange={patch} onSave={saveMinutes} onClose={() => setDraft(null)}
              informalIds={mayAssign(viewerActor(currentUser, uid)) ? [...new Set([...tasks.filter((task) => !isAssigned(task)).map((task) => task.id), ...looseTaskIds])] : []} onFormalize={formalize}
              saved={docs.find((doc) => doc.id === draft.id)?.conclusions || []} />
          )}
        </section>
      )}

      {tab === 'vehicles' && (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Đăng ký xe</h3>
              <p className="text-xs text-slate-600">Yêu cầu chờ trưởng phòng Hành chính hoặc Ban Giám đốc duyệt ở đây và ở Mục 19. Trùng giờ thì không gửi được.</p>
            </div>
            <div className="flex gap-1">
              {manager && <button type="button" className={btnGhost} disabled={busy} onClick={() => openVehicle()}>Thêm xe</button>}
              <button type="button" className={btnPrimary} disabled={busy} onClick={() => { setHeldRequest(null); openNew('VEHICLE_REQ', { status: 'PENDING', startsAt: `${anchor}T08:00`, endsAt: `${anchor}T14:00` }); }}>Đăng ký xe</button>
            </div>
          </div>
          <ul className="grid gap-2 sm:grid-cols-2">
            {vehicles.map((vehicle) => (
              <li key={vehicle.id} className="rounded-xl border border-slate-200 p-3 text-xs">
                <p className="font-bold">{vehicle.title} · {vehicle.plate}</p>
                <p className="text-slate-500">{vehicle.detail || 'Chưa ghi số chỗ'} · {vehicle.entity}</p>
                {manager && <button type="button" className={`${btnGhost} mt-2`} disabled={busy} onClick={() => openVehicle(vehicle)}>Sửa</button>}
              </li>
            ))}
            {vehicles.length === 0 && (
              <li className="text-xs text-slate-500">
                {catalogState === 'loading' ? 'Đang tải danh mục xe.' : catalogState === 'failed' ? 'Chưa tải được danh mục xe. Thử tải lại trang.' : manager ? 'Chưa có xe. Bấm "Thêm xe" để lập danh mục trước khi đăng ký.' : 'Chưa có xe. Nhờ Văn phòng (Hành chính – Nhân sự) thêm xe trước khi đăng ký.'}
              </li>
            )}
          </ul>
          <RequestList
            rows={docs.filter((doc) => doc.kind === 'VEHICLE_REQ' && (manager || doc.ownerUid === uid))}
            people={people}
            actor={actor}
            manager={manager}
            rejectReason={rejectReason}
            onRejectReason={setRejectReason}
            onDecide={decide}
            onAssignDriver={(doc, driver) => run(async () => {
              const next = { ...doc, driverUid: driver.id, driverName: driver.fullName, updatedAt: new Date().toISOString() };
              await saveOffice(next);
              await audit('GAN_LAI_XE', next, `Gán lái xe ${driver.fullName} cho ${next.title}`);
              onShowToast('Đã gán lái xe.', 'success');
            })}
            labelFor={(doc) => vehicleName(doc.vehicleId) || doc.plate || doc.title}
          />
          {draft?.kind === 'VEHICLE' && (
            <div className="grid gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-2">
              {heldRequest && <p className="text-xs text-sky-800 sm:col-span-2">Phiếu đăng ký xe đang nhập được giữ lại. Lưu xe hoặc đóng ô này là quay lại phiếu.</p>}
              <label className="text-xs">Tên xe<input className={field} value={draft.title} onChange={(event) => patch({ title: event.target.value })} /></label>
              <label className="text-xs">Biển số (bắt buộc)<input className={field} placeholder="30A-123.45" value={draft.plate} onChange={(event) => patch({ plate: event.target.value })} /></label>
              <label className="text-xs sm:col-span-2">Số chỗ / ghi chú<input className={field} value={draft.detail} onChange={(event) => patch({ detail: event.target.value })} /></label>
              <div className="flex gap-2 sm:col-span-2"><button type="button" className={btnPrimary} disabled={busy} onClick={saveCatalog}>Lưu xe</button><button type="button" className={btnGhost} disabled={busy} onClick={closeVehicle}>{heldRequest ? 'Quay lại phiếu' : 'Đóng'}</button></div>
            </div>
          )}
          {draft?.kind === 'VEHICLE_REQ' && (
            <div className="grid gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-2">
              <label className="text-xs">Xe
                <select className={field} value={draft.vehicleId} onChange={(event) => patch({ vehicleId: event.target.value })}>
                  <option value="">Chọn xe</option>
                  {requestVehicles.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.title} · {vehicle.plate}</option>)}
                </select>
              </label>
              <label className="text-xs">Mục đích<input className={field} value={draft.purpose} onChange={(event) => patch({ purpose: event.target.value })} /></label>
              {requestVehicles.length === 0 && (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900 sm:col-span-2">
                  <p className="min-w-48 flex-1">{emptyVehicleHint(manager, requestCatalog, draft.entity)}</p>
                  {manager && requestCatalog === 'ready' && <button type="button" className={btnPrimary} disabled={busy} onClick={() => openVehicle()}><Plus className="h-3.5 w-3.5" /> Thêm xe</button>}
                </div>
              )}
              <label className="text-xs">Từ<input className={field} type="datetime-local" value={draft.startsAt} onChange={(event) => patch({ startsAt: event.target.value })} /></label>
              <label className="text-xs">Đến<input className={field} type="datetime-local" value={draft.endsAt} onChange={(event) => patch({ endsAt: event.target.value })} /></label>
              <p className="text-xs text-amber-800 sm:col-span-2">{vehicleHits.length ? 'Xe đã có lịch trùng giờ. Chọn khung khác.' : 'Chưa thấy lịch trùng. Mỗi lần đăng ký tối đa 6 giờ.'}</p>
              <div className="flex gap-2 sm:col-span-2"><button type="button" className={btnPrimary} disabled={busy} onClick={saveVehicleRequest}>Gửi phê duyệt</button><button type="button" className={btnGhost} onClick={() => setDraft(null)}>Đóng</button></div>
            </div>
          )}
        </section>
      )}

      {tab === 'travel' && (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Công tác và công tác phí</h3>
              {boardViewer && currentUser?.role === 'DEPT_HEAD' && (
                <p className="text-xs text-slate-500">Ngưỡng trình Ban Giám đốc đang dùng: {formatVnd(claimLimitVnd(docs.find((row) => row.kind === 'THRESHOLD' && row.entity === writeEntity)?.limitVnd ?? CLAIM_LIMIT_DEFAULT))}. Đổi ngưỡng ở ô bên dưới.</p>
              )}
              <p className="text-xs text-slate-600">Giấy đi đường in A4 sau khi duyệt. Quyết toán có dòng vé, khách sạn, phụ cấp. Nút chuyển Kế toán không ghi sổ.</p>
            </div>
            <div className="flex gap-1">
              <button type="button" className={btnPrimary} onClick={() => openNew('TRIP', { status: 'PENDING', participantUids: [uid], title: actor.name, startsAt: `${anchor}T06:00`, endsAt: `${anchor}T18:00` })}>Giấy đi công tác</button>
              <button type="button" className={btnGhost} onClick={() => openNew('TRIP_CLAIM', { status: 'PENDING', lines: [{ id: officeLine(), label: 'Vé máy bay / tàu xe', amountVnd: 0 }] })}>Đề nghị thanh toán</button>
              {currentUser?.role === 'DEPT_HEAD' && currentUser.departmentCode === 'PHONG_HANH_CHINH_NHAN_SU' && (
                <button type="button" className={btnGhost} onClick={() => openNew('THRESHOLD', { id: thresholdDocId(writeEntity), status: 'ACTIVE', title: `Ngưỡng ${writeEntity}`, limitVnd: docs.find((row) => row.id === thresholdDocId(writeEntity))?.limitVnd || CLAIM_LIMIT_DEFAULT, confidential: false })}>Ngưỡng duyệt</button>
              )}
            </div>
          </div>
          <TravelTables
            trips={myTrips}
            claims={docs.filter((doc) => doc.kind === 'TRIP_CLAIM' && (manager || boardViewer || doc.ownerUid === uid || (accountant && doc.status === 'CHUYEN_KE_TOAN') || (claimDepartment !== '' && doc.departmentCode === claimDepartment)))}
            actor={actor}
            claimActor={claimActorFor(actor, access)}
            manager={manager}
            rejectReason={rejectReason}
            onRejectReason={setRejectReason}
            onDecide={decide}
            onDept={markDeptOk}
            onHand={handToAccounting}
            onPrintTrip={(doc) => printHtmlDocument(`Giấy đi đường ${doc.destination}`, travelOrderHtml(doc))}
            onPrintClaim={(doc) => printHtmlDocument(`Công tác phí ${doc.title}`, claimSheetHtml(doc))}
            onExcel={(doc) => {
              void downloadXlsx(`cong-tac-phi-${doc.id}.xlsx`, claimExcelRows(doc), { sheetName: 'Công tác phí' })
                .then(() => onShowToast('Đã tải Excel công tác phí.', 'success'))
                .catch((err: unknown) => onShowToast(xlsxFailureMessage(err), 'error'));
            }}
          />
          {draft?.kind === 'TRIP' && (
            <div className="grid gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-2">
              <PeoplePicker people={[...people, ...legacyPicks(userAccounts, draft.participantUids)]} selected={draft.participantUids} onChange={(participantUids) => patch({ participantUids })} />
              <label className="text-xs">Nơi đến<input className={field} value={draft.destination} onChange={(event) => patch({ destination: event.target.value })} /></label>
              <label className="text-xs">Mục đích<input className={field} value={draft.purpose} onChange={(event) => patch({ purpose: event.target.value })} /></label>
              <label className="text-xs">Phương tiện<input className={field} value={draft.transport} onChange={(event) => patch({ transport: event.target.value })} /></label>
              <label className="text-xs">Từ<input className={field} type="datetime-local" value={draft.startsAt} onChange={(event) => patch({ startsAt: event.target.value })} /></label>
              <label className="text-xs">Đến<input className={field} type="datetime-local" value={draft.endsAt} onChange={(event) => patch({ endsAt: event.target.value })} /></label>
              <label className="text-xs">Dự toán (đồng)<input className={field} type="number" min={0} value={draft.totalVnd} onChange={(event) => patch({ totalVnd: Number(event.target.value) })} /></label>
              <label className="text-xs sm:col-span-2">Ghi chú<textarea className={field} rows={2} value={draft.note} onChange={(event) => patch({ note: event.target.value })} /></label>
              <div className="flex gap-2 sm:col-span-2"><button type="button" className={btnPrimary} disabled={busy} onClick={saveTrip}>Trình duyệt</button><button type="button" className={btnGhost} onClick={() => setDraft(null)}>Đóng</button></div>
            </div>
          )}
          {draft?.kind === 'THRESHOLD' && (
            <div className="flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 p-3">
              <label className="text-xs">Ngưỡng trình Ban Giám đốc (đồng)
                <input className={field} type="number" min={0} value={draft.limitVnd} onChange={(event) => patch({ limitVnd: Number(event.target.value) })} />
              </label>
              <button type="button" className={btnPrimary} disabled={busy} onClick={() => run(async () => {
                if (!actor) return;
                const next = { ...draft, kind: 'THRESHOLD' as const, status: 'ACTIVE', confidential: false, limitVnd: Math.max(0, Math.round(draft.limitVnd)), updatedAt: new Date().toISOString() };
                await saveOffice(next);
                setDraft(null);
                onShowToast('Đã lưu ngưỡng duyệt công tác phí.', 'success');
              })}>Lưu ngưỡng</button>
            </div>
          )}
          {draft?.kind === 'TRIP_CLAIM' && (
            <div className="space-y-2 rounded-xl border border-slate-200 p-3">
              <label className="block text-xs">Chuyến đã duyệt
                <select className={field} value={draft.tripId} onChange={(event) => patch({ tripId: event.target.value })}>
                  <option value="">Chọn chuyến</option>
                  {approvedTrips.map((trip) => <option key={trip.id} value={trip.id}>{trip.destination} · {trip.title}</option>)}
                </select>
              </label>
              {draft.lines.map((line, index) => (
                <div key={line.id} className="grid grid-cols-[1fr_8rem_auto] gap-2">
                  <input className={field} value={line.label} onChange={(event) => patch({ lines: replaceLine(draft.lines, index, { label: event.target.value }) })} />
                  <input className={field} type="number" min={0} value={line.amountVnd} onChange={(event) => patch({ lines: replaceLine(draft.lines, index, { amountVnd: Number(event.target.value) }) })} />
                  <button type="button" className={btnGhost} onClick={() => patch({ lines: draft.lines.filter((_, i) => i !== index) })}>Xóa</button>
                </div>
              ))}
              <button type="button" className={btnGhost} onClick={() => patch({ lines: [...draft.lines, { id: officeLine(), label: 'Khách sạn', amountVnd: 0 }] })}>Thêm dòng</button>
              <p className="text-sm font-bold">Tổng: {formatVnd(claimTotal(draft.lines))}</p>
              <div className="flex gap-2"><button type="button" className={btnPrimary} disabled={busy} onClick={saveClaim}>Trình thanh toán</button><button type="button" className={btnGhost} onClick={() => setDraft(null)}>Đóng</button></div>
            </div>
          )}
        </section>
      )}

      {tab === 'guests' && (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Sổ đón tiếp khách</h3>
              <p className="text-xs text-slate-600">Ghi nhận khách đến: người đón, đơn vị, thời gian, mục đích.</p>
            </div>
            <button type="button" className={btnPrimary} onClick={() => openNew('GUEST', { status: 'OPEN', hostName: actor.name, startsAt: `${anchor}T09:00` })}>Ghi khách</button>
          </div>
          <ul className="space-y-2">
            {docs.filter((doc) => doc.kind === 'GUEST' && (manager || doc.ownerUid === uid)).length === 0 && (
              <li className="text-xs text-slate-500">Chưa ghi nhận lượt khách.</li>
            )}
            {docs.filter((doc) => doc.kind === 'GUEST' && (manager || doc.ownerUid === uid)).map((guest) => (
              <li key={guest.id} className="rounded-xl border border-slate-200 p-3 text-xs">
                <p className="font-bold">{guest.title} · {guest.guestOrg || 'Không ghi đơn vị'}</p>
                <p className="text-slate-500">{guest.startsAt.replace('T', ' ')} · Đón: {guest.hostName} · {guest.purpose}</p>
              </li>
            ))}
          </ul>
          {draft?.kind === 'GUEST' && (
            <div className="grid gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-2">
              <label className="text-xs">Tên khách<input className={field} value={draft.title} onChange={(event) => patch({ title: event.target.value })} /></label>
              <label className="text-xs">Đơn vị<input className={field} value={draft.guestOrg} onChange={(event) => patch({ guestOrg: event.target.value })} /></label>
              <label className="text-xs">Người đón<input className={field} value={draft.hostName} onChange={(event) => patch({ hostName: event.target.value })} /></label>
              <label className="text-xs">Thời gian<input className={field} type="datetime-local" value={draft.startsAt} onChange={(event) => patch({ startsAt: event.target.value })} /></label>
              <label className="text-xs sm:col-span-2">Mục đích<input className={field} value={draft.purpose} onChange={(event) => patch({ purpose: event.target.value })} /></label>
              <div className="flex gap-2 sm:col-span-2"><button type="button" className={btnPrimary} disabled={busy} onClick={saveGuest}>Lưu</button><button type="button" className={btnGhost} onClick={() => setDraft(null)}>Đóng</button></div>
            </div>
          )}
        </section>
      )}

      {tab === 'notices' && (
        <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-bold text-slate-900">Thông báo trong phân hệ</h3>
          <p className="text-xs text-slate-600">Lời mời họp cũng được gửi vào khung chat nội bộ nếu phòng nhắn riêng mở được.</p>
          {notices.length === 0 && <p className="text-xs text-slate-500">Chưa có thông báo gửi tới bạn.</p>}
          {notices.map((notice) => (
            <article key={notice.id} className="rounded-xl border border-slate-200 p-3 text-xs">
              <p className="font-bold">{notice.title}</p>
              <p className="mt-1 whitespace-pre-wrap text-slate-700">{notice.body}</p>
              <p className="mt-1 text-slate-400">{vnDateTime(notice.createdAt)}</p>
            </article>
          ))}
          {sentNotices.length > 0 && <h4 className="pt-2 text-xs font-bold uppercase tracking-wide text-slate-500">Bạn đã gửi</h4>}
          {sentNotices.map((notice) => (
            <article key={notice.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
              <p className="font-bold">{notice.title}</p>
              <p className="mt-1 text-slate-500">Gửi cho {notice.participantUids.length} người · {vnDateTime(notice.createdAt)}</p>
            </article>
          ))}
        </section>
      )}
    </div>
  );
};

function taskLabel(status: string): string {
  if (status === 'TODO') return 'Chưa làm';
  if (status === 'IN_PROGRESS') return 'Đang làm';
  if (status === 'REVIEW') return 'Chờ xem lại';
  if (status === 'DONE') return 'Đã xong';
  return statusLabel(status);
}

function officeLine(): string {
  return `ln-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function replaceLine(lines: MoneyLine[], index: number, partial: Partial<MoneyLine>): MoneyLine[] {
  return lines.map((line, i) => (i === index ? { ...line, ...partial } : line));
}

function PeoplePicker({ people, selected, onChange }: { people: Array<{ id: string; fullName: string; departmentName: string }>; selected: string[]; onChange: (ids: string[]) => void }) {
  return (
    <fieldset className="max-h-36 overflow-auto rounded-lg border border-slate-200 p-2 text-xs sm:col-span-2">
      <legend className="px-1 font-semibold">Thành phần</legend>
      {people.map((person) => (
        <label key={person.id} className="mr-3 inline-flex items-center gap-1 py-0.5">
          <input type="checkbox" checked={selected.includes(person.id)} onChange={(event) => onChange(event.target.checked ? [...selected, person.id] : selected.filter((id) => id !== person.id))} />
          {person.fullName} <span className="text-slate-400">({person.departmentName})</span>
        </label>
      ))}
    </fieldset>
  );
}

function MeetingForm({ draft, rooms, people, docs, manager, busy, onChange, onClose, onSave, onCancel, canCancel, readOnly, roomHits, allowOverlap, onAllowOverlap, canFlag }: {
  /** Người đang xem không phải người lập: máy chủ không cho sửa lịch, chỉ để xem (và hủy nếu có quyền). */
  readOnly: boolean;
  draft: OfficeDoc;
  rooms: OfficeDoc[];
  people: Array<{ id: string; fullName: string; departmentName: string; departmentCode?: string; entity?: string; status?: string; accountKind?: string }>;
  docs: OfficeDoc[];
  manager: boolean;
  busy: boolean;
  onChange: (partial: Partial<OfficeDoc>) => void;
  onClose: () => void;
  onSave: () => void;
  onCancel: (reason: string) => void;
  canCancel: boolean;
  roomHits: OfficeDoc[];
  allowOverlap: boolean;
  onAllowOverlap: () => void;
  canFlag: boolean;
}) {
  void docs;
  const [cancelAsk, setCancelAsk] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  useEffect(() => { setCancelAsk(false); setCancelReason(''); }, [draft.id]);
  const clashes = roomHits.filter((row) => rangesOverlap(row.startsAt, row.endsAt, draft.startsAt, draft.endsAt));
  return (
    <div className="space-y-2 rounded-xl border border-sky-200 bg-sky-50/40 p-3">
      {readOnly && (
        <p className="rounded-lg border border-slate-200 bg-white p-2 text-xs text-slate-700">
          Bạn đang xem lịch họp do {draft.ownerName || 'người khác'} lập. Chỉ người lập sửa được lịch; cần đổi thì nhắn người lập.
        </p>
      )}
      <fieldset disabled={readOnly} className="grid min-w-0 gap-2 sm:grid-cols-2">
      <label className="text-xs sm:col-span-2">Tiêu đề<input className={field} value={draft.title} onChange={(event) => onChange({ title: event.target.value })} /></label>
      <label className="text-xs">Bắt đầu<input className={field} type="datetime-local" value={draft.startsAt} onChange={(event) => onChange({ startsAt: event.target.value })} /></label>
      <label className="text-xs">Kết thúc<input className={field} type="datetime-local" value={draft.endsAt} onChange={(event) => onChange({ endsAt: event.target.value })} /></label>
      <label className="text-xs">Phòng
        <select className={field} value={draft.roomId} onChange={(event) => onChange({ roomId: event.target.value })}>
          <option value="">Không dùng phòng</option>
          {rooms.filter((room) => room.entity === draft.entity).map((room) => <option key={room.id} value={room.id}>{room.title}</option>)}
        </select>
      </label>
      <label className="text-xs">Liên kết trực tuyến<input className={field} value={draft.onlineLink} onChange={(event) => onChange({ onlineLink: event.target.value })} /></label>
      <label className="text-xs">Chủ trì
        <select className={field} value={draft.chairUid} onChange={(event) => {
          const person = people.find((row) => row.id === event.target.value);
          onChange({ chairUid: event.target.value, chairName: person?.fullName || draft.chairName });
        }}>
          <option value={draft.chairUid}>{draft.chairName || 'Chọn'}</option>
          {people.map((person) => <option key={person.id} value={person.id}>{person.fullName}</option>)}
        </select>
      </label>
      {(manager || draft.departmentCode === 'BAN_TONG_GIAM_DOC') && (
        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" checked={draft.scope === 'BGD'} onChange={(event) => onChange({ scope: event.target.checked ? 'BGD' : '' })} />
          Đưa vào lịch Ban Giám đốc
        </label>
      )}
      {canFlag && (
        <label className="flex items-center gap-2 text-xs sm:col-span-2">
          <input type="checkbox" checked={draft.confidential} onChange={(event) => onChange({ confidential: event.target.checked })} />
          Họp mật: chỉ người dự, Ban Giám đốc, trưởng phòng Hành chính và quản trị xem được
        </label>
      )}
      <MeetingInvitePicker people={people} entity={draft.entity} selected={draft.participantUids} onChange={(participantUids) => onChange({ participantUids })} />
      <label className="text-xs sm:col-span-2">Chương trình<textarea className={field} rows={2} value={draft.agenda} onChange={(event) => onChange({ agenda: event.target.value })} /></label>
      <label className="text-xs sm:col-span-2">Tài liệu đính kèm (mỗi dòng một tên hoặc mã thư viện Mục 22)
        <textarea className={field} rows={2} value={draft.attachments.join('\n')} onChange={(event) => onChange({ attachments: parseAttachments(event.target.value) })} />
      </label>
      {clashes.length > 0 && (
        <div className="sm:col-span-2 rounded-lg border border-red-300 bg-red-50 p-2 text-xs text-red-800">
          <p className="font-bold">Phòng đang trùng {clashes.length} lịch:</p>
          <ul>{clashes.map((row) => <li key={row.id}>{row.startsAt.replace('T', ' ')} – {row.endsAt.replace('T', ' ')} · {[row.ownerName, row.departmentName].filter(Boolean).join(', ') || 'phòng khác'}</li>)}</ul>
          {!allowOverlap && !readOnly && <button type="button" className={`${btnGhost} mt-2`} onClick={onAllowOverlap}>Vẫn lưu dù trùng phòng</button>}
        </div>
      )}
      </fieldset>
      <div className="flex flex-wrap gap-2">
        {!readOnly && <button type="button" className={btnPrimary} disabled={busy} onClick={onSave}>Lưu và mời</button>}
        {canCancel && draft.status !== 'CANCELLED' && draft.createdAt && !cancelAsk && <button type="button" className={btnGhost} disabled={busy} onClick={() => setCancelAsk(true)}>Hủy cuộc họp</button>}
        <button type="button" className={btnGhost} onClick={onClose}>Đóng</button>
      </div>
      {cancelAsk && canCancel && draft.status !== 'CANCELLED' && (
        <div className="flex flex-wrap items-end gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs">
          <label className="min-w-48 flex-1">Lý do hủy (không bắt buộc, gửi kèm thông báo cho người được mời)
            <input className={field} maxLength={300} value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} />
          </label>
          <button type="button" className={btnPrimary} disabled={busy} onClick={() => onCancel(cancelReason)}>Xác nhận hủy và báo mọi người</button>
          <button type="button" className={btnGhost} disabled={busy} onClick={() => setCancelAsk(false)}>Thôi</button>
        </div>
      )}
    </div>
  );
}

function MinutesForm({ draft, people, tasks, busy, onChange, onSave, onClose, informalIds, onFormalize, saved }: {
  /** Kết luận đang lưu trên máy chủ: giao chính thức theo bản này, nên sửa dở thì phải lưu trước. */
  saved: Conclusion[];
  /** Việc chưa giao chính thức mà người đang xem được thử giao; rỗng nếu không phải trưởng phòng / Ban TGĐ. */
  informalIds: string[];
  onFormalize: (taskId: string) => void;
  draft: OfficeDoc;
  people: Array<{ id: string; fullName: string }>;
  tasks: Array<{ id: string; status: string }>;
  busy: boolean;
  onChange: (partial: Partial<OfficeDoc>) => void;
  onSave: () => void;
  onClose: () => void;
}) {
  const progress = followUp(draft.conclusions, tasks);
  const setRow = (index: number, partial: Partial<Conclusion>) => {
    onChange({ conclusions: draft.conclusions.map((row, i) => (i === index ? { ...row, ...partial } : row)) });
  };
  return (
    <div className="space-y-2 rounded-xl border border-slate-200 p-3">
      <p className="text-sm font-bold">{draft.title}</p>
      <p className="text-xs text-slate-500">Theo dõi: {progress.label}</p>
      <textarea className={field} rows={4} placeholder="Diễn biến cuộc họp" value={draft.minutes} onChange={(event) => onChange({ minutes: event.target.value })} />
      {draft.conclusions.map((row, index) => {
        const task = tasks.find((item) => item.id === row.taskId);
        const stored = saved.find((item) => item.taskId === row.taskId);
        const changed = !stored || stored.text !== row.text || stored.assigneeUid !== row.assigneeUid || stored.deadline !== row.deadline;
        return (
          <div key={row.id} className="grid gap-2 sm:grid-cols-4">
            <input className={field + ' sm:col-span-2'} placeholder="Kết luận / việc phát sinh" value={row.text} onChange={(event) => setRow(index, { text: event.target.value })} />
            <select className={field} value={row.assigneeUid} onChange={(event) => {
              const person = people.find((item) => item.id === event.target.value);
              setRow(index, { assigneeUid: event.target.value, assigneeName: person?.fullName || '' });
            }}>
              <option value="">Người thực hiện</option>
              {row.assigneeUid && !people.some((person) => person.id === row.assigneeUid) && <option value={row.assigneeUid}>{row.assigneeName || 'Người đã ghi trước đây'}</option>}
              {people.map((person) => <option key={person.id} value={person.id}>{person.fullName}</option>)}
            </select>
            <input className={field} type="date" value={row.deadline} onChange={(event) => setRow(index, { deadline: event.target.value })} />
            {task && (
              <p className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 sm:col-span-4">
                {informalIds.includes(row.taskId) ? 'Chưa giao chính thức.' : `Việc giao: ${taskLabel(task.status)}`}
                {informalIds.includes(row.taskId) && changed && 'Đã sửa kết luận: lưu biên bản trước rồi giao chính thức.'}
                {informalIds.includes(row.taskId) && !changed && <button type="button" className={btnGhost} disabled={busy} onClick={() => onFormalize(row.taskId)}>Giao chính thức</button>}
              </p>
            )}
          </div>
        );
      })}
      <button type="button" className={btnGhost} onClick={() => onChange({ conclusions: [...draft.conclusions, { id: officeLine(), text: '', assigneeUid: '', assigneeName: '', deadline: todayIso(), taskId: '' }] })}>Thêm kết luận</button>
      <div className="flex gap-2">
        <button type="button" className={btnPrimary} disabled={busy} onClick={onSave}>Lưu biên bản và giao việc</button>
        <button type="button" className={btnGhost} onClick={onClose}>Đóng</button>
      </div>
    </div>
  );
}

function CatalogTab({ title, hint, manager, rows, holds, resourceLabel, resourceKey, onCreate, draft, onChange, onSave, onClose, busy }: {
  title: string;
  hint: string;
  manager: boolean;
  rows: OfficeDoc[];
  holds: OfficeDoc[];
  resourceLabel: (id: string) => string;
  resourceKey: 'roomId';
  onCreate: () => void;
  draft: OfficeDoc | null;
  onChange: (partial: Partial<OfficeDoc>) => void;
  onSave: () => void;
  onClose: () => void;
  busy: boolean;
}) {
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">{title}</h3>
          <p className="text-xs text-slate-600">{hint}</p>
        </div>
        {manager && <button type="button" className={btnPrimary} onClick={onCreate}>Thêm phòng</button>}
      </div>
      <ul className="grid gap-2 sm:grid-cols-2">
        {rows.map((room) => (
          <li key={room.id} className="rounded-xl border border-slate-200 p-3 text-xs">
            <p className="font-bold">{room.title}</p>
            <p className="text-slate-500">{room.detail || 'Chưa ghi sức chứa'} · {room.entity}</p>
          </li>
        ))}
      </ul>
      <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Chỗ đã giữ</h4>
      <ul className="space-y-1 text-xs">
        {holds.filter((hold) => hold.status !== 'CANCELLED').map((hold) => (
          <li key={hold.id}>{resourceLabel(hold[resourceKey]) || 'Phòng'} · {hold.startsAt.replace('T', ' ')} – {clock(hold.endsAt)} · {hold.ownerName} · {statusLabel(hold.status)}</li>
        ))}
        {holds.length === 0 && <li className="text-slate-500">Chưa có lượt đặt.</li>}
      </ul>
      {draft && (
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs">Tên phòng<input className={field} value={draft.title} onChange={(event) => onChange({ title: event.target.value })} /></label>
          <label className="text-xs">Vị trí, sức chứa<input className={field} value={draft.detail} onChange={(event) => onChange({ detail: event.target.value })} /></label>
          <div className="flex gap-2 sm:col-span-2"><button type="button" className={btnPrimary} disabled={busy} onClick={onSave}>Lưu phòng</button><button type="button" className={btnGhost} onClick={onClose}>Đóng</button></div>
        </div>
      )}
    </section>
  );
}

function RequestList({ rows, people, actor, manager, rejectReason, onRejectReason, onDecide, onAssignDriver, labelFor }: {
  rows: OfficeDoc[];
  people: Array<{ id: string; fullName: string }>;
  actor: OfficeActor;
  manager: boolean;
  rejectReason: string;
  onRejectReason: (value: string) => void;
  onDecide: (doc: OfficeDoc, decision: 'Đã phê duyệt' | 'Từ chối') => void;
  onAssignDriver: (doc: OfficeDoc, driver: { id: string; fullName: string }) => void;
  labelFor: (doc: OfficeDoc) => string;
}) {
  if (!rows.length) return <p className="text-xs text-slate-500">Chưa có đăng ký.</p>;
  return (
    <ul className="space-y-2">
      {rows.map((doc) => (
        <li key={doc.id} className="rounded-xl border border-slate-200 p-3 text-xs">
          <p className="font-bold">{labelFor(doc)}</p>
          <p className="text-slate-500">{doc.startsAt.replace('T', ' ')} – {doc.endsAt.replace('T', ' ')} · {doc.purpose} · {statusLabel(doc.status)}{doc.driverName ? ` · Lái xe: ${doc.driverName}` : ''}</p>
          {manager && doc.status === 'PENDING' && canDecideOfficeApproval(actor, doc.ownerUid) && isPartyOf(doc, actor.uid) && <p className="mt-2 text-slate-500">{PARTY_HINT}</p>}
          {manager && doc.status === 'PENDING' && canDecideOfficeApproval(actor, doc.ownerUid) && !isPartyOf(doc, actor.uid) && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button type="button" className={btnPrimary} onClick={() => onDecide(doc, 'Đã phê duyệt')}>Duyệt</button>
              <input className={field + ' max-w-xs'} placeholder="Lý do từ chối" value={rejectReason} onChange={(event) => onRejectReason(event.target.value)} />
              <button type="button" className={btnGhost} onClick={() => onDecide(doc, 'Từ chối')}>Từ chối</button>
            </div>
          )}
          {manager && doc.kind === 'VEHICLE_REQ' && doc.status !== 'REJECTED' && doc.status !== 'CANCELLED' && (
            <label className="mt-2 block text-xs">Lái xe
              <select className={field} value={doc.driverUid} onChange={(event) => {
                const driver = people.find((person) => person.id === event.target.value);
                if (driver) onAssignDriver(doc, driver);
              }}>
                <option value="">Chưa gán</option>
                {doc.driverUid && !people.some((person) => person.id === doc.driverUid) && <option value={doc.driverUid}>{doc.driverName || 'Lái xe đã gán trước đây'}</option>}
                {people.map((person) => <option key={person.id} value={person.id}>{person.fullName}</option>)}
              </select>
            </label>
          )}
        </li>
      ))}
    </ul>
  );
}

function TravelTables({ trips, claims, actor, claimActor, manager, rejectReason, onRejectReason, onDecide, onDept, onHand, onPrintTrip, onPrintClaim, onExcel }: {
  trips: OfficeDoc[];
  claims: OfficeDoc[];
  actor: OfficeActor;
  claimActor: OfficeActor;
  manager: boolean;
  rejectReason: string;
  onRejectReason: (value: string) => void;
  onDecide: (doc: OfficeDoc, decision: 'Đã phê duyệt' | 'Từ chối') => void;
  onDept: (doc: OfficeDoc) => void;
  onHand: (doc: OfficeDoc) => void;
  onPrintTrip: (doc: OfficeDoc) => void;
  onPrintClaim: (doc: OfficeDoc) => void;
  onExcel: (doc: OfficeDoc) => void;
}) {
  const renderActions = (doc: OfficeDoc) => (
    manager && doc.status === 'PENDING' && canDecideOfficeApproval(actor, doc.ownerUid) && isPartyOf(doc, actor.uid) ? (
      <p className="mt-2 text-slate-500">{PARTY_HINT}</p>
    ) : manager && doc.status === 'PENDING' && canDecideOfficeApproval(actor, doc.ownerUid) ? (
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" className={btnPrimary} onClick={() => onDecide(doc, 'Đã phê duyệt')}>Duyệt</button>
        <input className={field + ' max-w-xs'} placeholder="Lý do từ chối" value={rejectReason} onChange={(event) => onRejectReason(event.target.value)} />
        <button type="button" className={btnGhost} onClick={() => onDecide(doc, 'Từ chối')}>Từ chối</button>
      </div>
    ) : null
  );
  return (
    <div className="space-y-3">
      <ul className="space-y-2">
        {trips.map((trip) => (
          <li key={trip.id} className="rounded-xl border border-slate-200 p-3 text-xs">
            <p className="font-bold">{trip.destination} · {trip.title}</p>
            <p className="text-slate-500">{trip.startsAt.replace('T', ' ')} – {trip.endsAt.replace('T', ' ')} · {trip.transport} · Dự toán {formatVnd(trip.totalVnd)} · {statusLabel(trip.status)}</p>
            <button type="button" className={`${btnGhost} mt-2`} onClick={() => onPrintTrip(trip)}>In giấy đi đường A4</button>
            {renderActions(trip)}
          </li>
        ))}
        {trips.length === 0 && <li className="text-xs text-slate-500">Chưa có giấy đi công tác.</li>}
      </ul>
      <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Thanh toán công tác phí</h4>
      <ul className="space-y-2">
        {claims.map((claim) => (
          <li key={claim.id} className="rounded-xl border border-slate-200 p-3 text-xs">
            <p className="font-bold">{claim.title} · {formatVnd(claim.totalVnd)}</p>
            <p className="text-slate-500">{claim.lines.map((line) => `${line.label} ${formatVnd(line.amountVnd)}`).join(' · ') || 'Chưa có dòng'} · {statusLabel(claim.status)}</p>
            <div className="mt-2 flex flex-wrap gap-1">
              <button type="button" className={btnGhost} onClick={() => onPrintClaim(claim)}>In A4</button>
              <button type="button" className={btnGhost} onClick={() => onExcel(claim)}>Xuất Excel</button>
              {manager && claim.status === 'APPROVED' && !isPartyOf(claim, actor.uid) && <button type="button" className={btnPrimary} onClick={() => onHand(claim)}>Chuyển Kế toán</button>}
              {manager && claim.status === 'APPROVED' && isPartyOf(claim, actor.uid) && <span className="self-center text-slate-500">Đề nghị của chính bạn: nhờ người khác trong Văn phòng bấm Chuyển Kế toán.</span>}
              {canAdvanceClaim(claimActor, claim) === 'DEPT' && <button type="button" className={btnPrimary} onClick={() => onDept(claim)}>Phòng duyệt</button>}
              {canAdvanceClaim(claimActor, claim) === 'FINAL' && <button type="button" className={btnPrimary} onClick={() => onDecide(claim, 'Đã phê duyệt')}>Duyệt</button>}
              {canRejectClaim(claimActor, claim) && (
                <>
                  <input className={field + ' max-w-xs'} placeholder="Lý do từ chối" value={rejectReason} onChange={(event) => onRejectReason(event.target.value)} />
                  <button type="button" className={btnGhost} onClick={() => onDecide(claim, 'Từ chối')}>Từ chối</button>
                </>
              )}
              {claim.status === 'PENDING' && claimNeedsBoard(claim) && (claimActor.role === 'SUPREME_ADMIN' || claimActor.departmentCode === 'BAN_TONG_GIAM_DOC') && (
                <span className="text-slate-500">Chờ trưởng phòng của người đi duyệt trước.</span>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default OfficeAdminPanel;
