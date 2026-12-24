# Nhắn tin, gọi điện và Trợ lý MIG: hợp đồng dữ liệu chung

Tất cả các gói (A–E) xây theo đúng file này. Muốn đổi tên trường hay collection thì sửa file này trước, trong cùng gói.

## Quyết định của chủ repo (27/11/2026)

- Chỉ nhân sự nội bộ (`isInternalStaff`) được dùng. Tài khoản `accountKind: 'CUSTOMER'`, đối tác, nhà cung cấp hỗ trợ: không.
- Gọi điện thuê LiveKit Cloud (không tự dựng máy chủ).
- Mặc định đang áp dụng (chủ repo có thể đổi):
  - Quản trị **không** đọc tin nhắn riêng hay nhóm mà mình không là thành viên. Chỉ xem được nhật ký trợ lý AI (`chat_ai_logs`).
  - Kênh toàn công ty: chỉ `SUPREME_ADMIN`, phòng `BAN_TONG_GIAM_DOC` và `PHONG_HANH_CHINH_NHAN_SU` được đăng. Mọi nhân sự nội bộ đọc được.
  - Tin nhắn lưu vĩnh viễn. Tệp đính kèm lưu 2 năm (dọn sau, chưa làm).
  - Trợ lý trong nhóm chỉ trả số liệu mà **mọi thành viên** nhóm đều được xem. Phần chỉ người hỏi được xem thì gửi vào phòng riêng `AI` của người hỏi.
  - Thu hồi tin nhắn trong 15 phút.

## Collection (CSDL Firestore có tên, như các collection khác)

### `chat_rooms/{roomId}`

| Trường | Kiểu | Ghi chú |
|---|---|---|
| `type` | `'DM' \| 'GROUP' \| 'DEPT' \| 'COMPANY' \| 'AI'` | Không đổi sau khi tạo |
| `name` | string ≤ 120 | DM để rỗng, giao diện tự hiện tên người kia |
| `memberUids` | string[] ≤ 300 | Mọi loại trừ `COMPANY`. `DEPT` do Cloud Function đồng bộ (phòng chính + phòng nhận của mục kiêm nhiệm đã xác nhận, đang hiệu lực), client không ghi |
| `adminUids` | string[] | Người được thêm/bớt thành viên, đổi tên (GROUP) |
| `dmKey` | string | Chỉ DM: hai uid sắp xếp, nối bằng `_`. `roomId` của DM = `dm_` + `dmKey` |
| `departmentCode` | string | Chỉ DEPT. `roomId` = `dept_` + mã phòng |
| `entity` | string | Pháp nhân, như các bản ghi khác |
| `createdBy` | uid | |
| `createdAt` | timestamp | `request.time` |
| `lastMessageAt` | timestamp | Cập nhật khi gửi tin |
| `lastMessagePreview` | string ≤ 140 | |
| `pinnedMessageIds` | string[] ≤ 20 | Thành viên được sửa |

Phòng `COMPANY` duy nhất: `roomId = 'company'`, do Cloud Function hoặc admin tạo.
Phòng `AI` của mỗi người: `roomId = 'ai_' + uid`, `memberUids = [uid]`, chỉ Cloud Function ghi tin.

### `chat_rooms/{roomId}/messages/{messageId}`

| Trường | Kiểu | Ghi chú |
|---|---|---|
| `senderUid` | uid | Phải bằng `request.auth.uid`. Tin của trợ lý: `'mig-assistant'`, chỉ Admin SDK ghi |
| `senderName` | string ≤ 120 | |
| `kind` | `'TEXT' \| 'FILE' \| 'RECORD' \| 'AI' \| 'CALL' \| 'SYSTEM'` | Client chỉ được tạo TEXT, FILE, RECORD |
| `text` | string ≤ 4000 | |
| `createdAt` | timestamp | `request.time` |
| `attachments` | `{ path, name, size, contentType }[]` ≤ 10 | `path` trong Storage: `chat/{roomId}/{messageId}/{tên}` |
| `record` | `{ collection, id, label }` | Thẻ hồ sơ. Client tự kiểm tra quyền khi mở; rules chỉ kiểm tra hình dạng |
| `mentions` | uid[] ≤ 50 | |
| `replyTo` | messageId | |
| `recalledAt` | timestamp | Người gửi đặt trong 15 phút; khi thu hồi xoá `text`, `attachments` |
| `editedAt` | timestamp | |
| `taskId` | string | Khi đã "Giao việc" từ tin này |
| `ai` | `{ blocks: AiBlock[] }` | Chỉ tin `AI`. Xem bên dưới |
| `call` | `{ callId, status, durationSec }` | Chỉ tin `CALL`, do Cloud Function ghi |

Tin nhắn **không sửa được** ngoài: người gửi đặt `recalledAt`/`editedAt`/`text` trong 15 phút; người gửi đặt `taskId` một lần.

### `chat_rooms/{roomId}/reads/{uid}`

`{ lastReadAt: timestamp, muted: boolean }`. Chỉ chính `uid` đó ghi; thành viên đọc được (để hiện "đã xem").

### `chat_rooms/{roomId}/calls/{callId}`

Do Cloud Function ghi: `{ startedBy, startedAt, endedAt?, participantUids[], livekitRoom, kind: 'AUDIO' | 'VIDEO' }`. Thành viên đọc.

Gói E ghi thêm: `status: 'ONGOING' | 'ENDED' | 'MISSED'`, `startedByName`, `answeredAt?` (người thứ hai vào), `activeUids[]` (đang trong cuộc gọi), `roomType`, `messageId` (tin `CALL`), `durationSec?`. Client lắng nghe cuộc gọi đến bằng `where('status', '==', 'ONGOING')` trên từng phòng của mình, nên rules đọc `calls` chỉ cần kiểm tra thành viên phòng.

`chat_call_locks/{roomId}` `{ callId, roomId, updatedAt }`: khóa "phòng đang có cuộc gọi nào", chỉ Cloud Function đọc/ghi; client không cần rule (mặc định chặn).

### `chat_ai_logs/{logId}`

Do Cloud Function ghi: `{ uid, roomId, question, toolsCalled[], scope: 'ROOM' | 'PRIVATE', createdAt }`. Chỉ admin đọc.

Gói D ghi thêm `viewer` (vai trò, phòng, pháp nhân, có quyền phiếu thu / giá vốn hay không), `model`, `tokens` (số token vào/ra). Không có số liệu.

### `chat_ai_rate/{uid}`

Do Cloud Function `askMigAssistant` ghi: `{ windowStart: number (ms), count, updatedAt }`, giới hạn 20 câu / giờ / người. Client không đọc, không ghi (rules mặc định từ chối).

### `AiBlock`

```ts
type AiBlock =
  | { type: 'text'; text: string }
  | { type: 'table'; columns: string[]; rows: (string | number)[][] }
  | { type: 'chart'; chart: 'bar' | 'line'; title: string; labels: string[]; series: { name: string; values: number[] }[] }
  | { type: 'image'; path: string; caption?: string }      // tệp Storage người xem có quyền
  | { type: 'record'; collection: string; id: string; label: string };
```

Trợ lý không tạo ảnh bằng AI. "Hình ảnh" là biểu đồ vẽ từ số liệu và ảnh có sẵn trong hồ sơ.

## Quyền đọc/ghi (Gói A cài vào `firestore.rules`)

- Đọc phòng / tin: `isInternalStaff()` và
  - `COMPANY`: mọi nhân sự nội bộ;
  - loại khác: `request.auth.uid in memberUids`.
- Truy vấn danh sách phòng ở client **phải** có `where('memberUids', 'array-contains', uid)` (phòng COMPANY đọc riêng bằng `getDoc`/`onSnapshot` theo id).
- Gửi tin: thành viên (COMPANY: chỉ nhóm được đăng ở trên). `kind` thuộc TEXT, FILE, RECORD.
- Tạo phòng: DM (hai uid, `dmKey` khớp), GROUP (người tạo nằm trong `memberUids` và `adminUids`). DEPT, COMPANY, AI: client không tạo.
- Sửa phòng: GROUP admin đổi `name`, `memberUids`, `adminUids`; thành viên chỉ đổi `pinnedMessageIds`, `lastMessageAt`, `lastMessagePreview`.

## Cloud Functions (codebase `mig`, vùng `asia-southeast1`, dùng `DATABASE_ID` trong `functions/src/index.ts`)

| Tên | Gói | Việc |
|---|---|---|
| `syncDeptChatRooms` | C | Trigger `erp_users/{id}` → giữ `memberUids` phòng `dept_*` đúng theo `departmentCode` và trạng thái ACTIVE; tạo phòng `company` nếu chưa có |
| `grantChatFile` | C | Callable: kiểm tra thành viên phòng, trả URL ký sẵn để tải lên / tải xuống tệp `chat/...` (Storage rules không đọc được CSDL có tên) |
| `askMigAssistant` | D | Callable `{ roomId, question }`. Secret `GEMINI_API_KEY` |
| `getCallToken` | E | Callable `{ roomId, kind }` → `{ url, token, callId, kind, created }`. Secret `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `LIVEKIT_URL` |
| `endCall` | E | Callable `{ roomId, callId, decline? }`: rời cuộc gọi; người cuối rời thì ghi `endedAt`, `durationSec`, tin CALL sang ENDED/MISSED. Cùng 3 secret |

Secret đặt bằng `firebase functions:secrets:set ... --project leafy-summer-428518-c1` do **chủ repo hoặc người vận hành** làm. Agent không bao giờ đọc, in hay ghi giá trị secret, và không chạy `firebase deploy`.

## Vị trí mã client

- `src/chat/types.ts`: kiểu dữ liệu trên (Gói A tạo trước, gói khác chỉ import).
- `src/chat/*.ts`: logic thuần, có test `*.test.ts` chạy bằng `tsx`.
- `src/components/chat/*`: giao diện. `ChatCenter` được lazy-load. Chỉ thêm **một** điểm gắn nhỏ vào file lớn (nút "Tin nhắn" trong thanh trên của khu quản trị).
- Thư viện đã thêm sẵn: `livekit-client` (web), `livekit-server-sdk` và `@google/genai` (functions).
