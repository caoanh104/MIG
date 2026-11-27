# Gọi thoại, gọi video, chia sẻ màn hình (Gói E)

Dùng LiveKit Cloud. Máy chủ MIG chỉ cấp vé vào phòng (token) và ghi trạng thái cuộc gọi vào Firestore; tiếng và hình đi thẳng giữa trình duyệt và LiveKit.

## Luồng

1. Người dùng bấm **Gọi → Gọi thoại / Gọi video** (`CallButton`).
2. Client gọi callable `getCallToken({ roomId, kind })` (vùng `asia-southeast1`).
   - Kiểm tra: nhân sự nội bộ ACTIVE, hồ sơ `erp_users` khớp email đã xác minh, không khóa, không phải khách; là thành viên phòng. Phòng `COMPANY` và `AI` không gọi được.
   - Trong một transaction trên khóa `chat_call_locks/{roomId}`: chưa có cuộc gọi thì tạo `chat_rooms/{roomId}/calls/{callId}` + một tin `kind: 'CALL'` (`call.status: 'ONGOING'`); có rồi thì nối vào (người thứ hai vào sẽ ghi `answeredAt`).
   - Token LiveKit: identity = uid, name = tên nhân sự, phòng `mig_<roomId>`, hạn 2 giờ, được bật micro, camera, chia sẻ màn hình. Phòng LiveKit tạo sẵn với `maxParticipants: 20`; máy chủ cũng chặn người thứ 21.
3. `IncomingCallBanner` lắng nghe `calls` có `status == 'ONGOING'` trong các phòng của mình, hiện "X đang gọi", chuông nhẹ tối đa 30 giây, nút **Tham gia / Từ chối**.
4. Rời cuộc gọi: client gọi `endCall({ roomId, callId })`. Máy chủ hỏi LiveKit còn ai trong phòng; không còn ai thì ghi `endedAt`, `durationSec`, đổi tin CALL sang `ENDED` (hoặc `MISSED` nếu không ai khác từng vào) và xóa phòng LiveKit.
5. Cuộc gọi 1–1 không ai bắt máy sau 45 giây: máy người gọi tự gác máy → `MISSED`. Người nhận bấm **Từ chối** ở cuộc gọi 1–1 → `MISSED` ngay, máy người gọi thấy "Người nhận đang bận hoặc đã từ chối". Trong nhóm, Từ chối chỉ ẩn thông báo trên máy mình.

### Vì sao không dùng webhook

Callable `endCall` + hỏi trực tiếp LiveKit (`listParticipants`) đủ cho các trường hợp thường gặp mà không cần mở thêm một URL công khai. Trường hợp người gọi đóng tab hay mất mạng không kịp báo: lần gọi sau trong phòng đó, `getCallToken` thấy phòng LiveKit trống quá 60 giây (hoặc 1–1 đổ chuông quá 45 giây) thì đóng cuộc gọi cũ rồi mở cuộc gọi mới. Hạn chế: bản ghi cuộc gọi bỏ dở có thể nằm ở `ONGOING` cho tới lần gọi kế tiếp (banner phía người nhận tự ẩn cuộc gọi 1–1 sau 45 giây). Nếu cần sạch hơn, sau này thêm webhook LiveKit (`room_finished`) kiểm chữ ký bằng `WebhookReceiver`; logic kết thúc đã nằm sẵn trong `planLeave`/`finishCall` (`functions/src/chatCalls.ts`).

## Mã nguồn

| File | Việc |
|---|---|
| `functions/src/chatCalls.ts` | Logic thuần: quyền, giới hạn 20 người, trạng thái cuộc gọi. Test: `npx tsx functions/src/chatCalls.test.ts` |
| `functions/src/chatCallCallables.ts` | `getCallToken`, `endCall` (Firestore + LiveKit) |
| `src/chat/callState.ts` | Logic thuần phía client (hiện chuông, câu báo lỗi tiếng Việt). Test: `npx tsx src/chat/callState.test.ts` |
| `src/chat/calls.ts` | Gọi callable, lắng nghe cuộc gọi |
| `src/components/chat/call/` | `CallButton`, `CallWindow`, `IncomingCallBanner`, `callSession.ts` (nạp `livekit-client` động) |

## Gắn vào giao diện (Gói B)

```tsx
import { CallButton, IncomingCallBanner } from './call';

// Chỗ chừa ở đầu khung chat:
<CallButton roomId={room.id} roomType={room.type} roomName={tenHienThi} />
// Một lần trong ChatCenter:
<IncomingCallBanner />
```

`CallButton` tự ẩn ở phòng `COMPANY` và `AI`. Khung cuộc gọi được vẽ qua portal và giữ ngoài React, nên đóng khung chat không làm rớt cuộc gọi.

## Việc của chủ repo trên LiveKit Cloud

1. Tạo tài khoản và project tại cloud.livekit.io (chọn vùng gần Việt Nam nếu có).
2. Vào **Settings → API Keys**, tạo key. Lấy 3 giá trị: URL dạng `wss://<tên-project>.livekit.cloud`, API key, API secret.
3. Đặt secret (không dán vào chat hay commit):
   ```bash
   firebase functions:secrets:set LIVEKIT_URL --project leafy-summer-428518-c1
   firebase functions:secrets:set LIVEKIT_API_KEY --project leafy-summer-428518-c1
   firebase functions:secrets:set LIVEKIT_API_SECRET --project leafy-summer-428518-c1
   ```
4. Triển khai: `firebase deploy --only functions:mig:getCallToken,functions:mig:endCall --project leafy-summer-428518-c1`.
5. Không cần cấu hình webhook.

## Ghi biên bản cuộc họp bằng AI (chưa làm)

Ghi chú thiết kế:

- Cần **LiveKit Egress** (ghi tiếng phòng, hoặc từng track) hoặc một agent LiveKit nghe phòng, cộng dịch vụ **chuyển giọng nói thành chữ** có tiếng Việt. Văn bản đưa cho Trợ lý MIG (Gói D) tóm tắt thành biên bản, gửi vào phòng chat dưới dạng tin `AI`.
- **Phải báo cho mọi người** khi bật: hiện dải "Đang ghi biên bản" trên khung cuộc gọi của tất cả người tham gia, ghi một tin `SYSTEM` vào phòng, và chỉ người bắt đầu cuộc gọi hoặc admin nhóm được bật.
- **Không lưu ghi âm gốc.** Âm thanh chỉ chảy qua bộ chuyển chữ rồi bỏ; chỉ lưu văn bản và biên bản. Nếu Egress buộc phải ghi tệp tạm thì xóa ngay sau khi chuyển chữ xong.
- Chi phí thêm: Egress/agent tính theo phút của LiveKit, chuyển giọng nói tính theo phút âm thanh, cộng phí mô hình tóm tắt.
