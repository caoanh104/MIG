# MIG GĐ2 — ADR 0001: Firmware release ↔ ECN ↔ BOM/PCB ↔ SOP ↔ MES scan

**Ngày:** 05/11/2026 (UTC+7)  
**Trạng thái:** ĐỀ XUẤT / CHƯA TÍCH HỢP; **không phải tính năng đã deploy**.  
**Theo dõi:** Issues #48, #49; phụ thuộc an toàn của PR #47 GĐ1 (3 blockers B1–B3 chưa sửa).  
**Phạm vi PR:** chỉ thư viện TypeScript thuần, tests, workflow CI và tài liệu. Không sửa Firestore/Storage Rules, Cloud Functions, IAM, sản xuất, hoặc dữ liệu Production.

## 1. Quyết định đề xuất

Khi nhân viên quét serial ở công đoạn MES, hệ thống **không** chọn firmware hoặc SOP theo chuỗi "version mới nhất" từ giao diện.

Trong một transaction server-side, cần chọn **duy nhất một release còn hiệu lực** cho bộ khóa:

- pháp nhân `MIG | MVN | MSG`;
- mã sản phẩm;
- PCB revision;
- BOM revision;
- thời điểm quét do **máy chủ** xác nhận.

Bản release chỉ được sử dụng khi có mã hash SHA-256 hợp lệ, ECN cùng cấu hình đã `APPROVED` trước thời điểm quét, và SOP revision đúng release đã `RELEASED`/hiệu lực. Không có lựa chọn thỏa mãn hoặc có hai release đồng thời hiệu lực → **BLOCK**; không có fallback về rev khác, pháp nhân khác, SOP hết hiệu lực hoặc bản thử nghiệm.

Công đoạn chỉ được ghi `CONFIRMED` khi đã lưu **snapshot bất biến** của firmware, ECN, SOP, serial, station, entity, BOM/PCB rev tại thời điểm quét. Thay release về sau không được sửa snapshot lịch sử.

## 2. Đường dữ liệu dự kiến (chưa tạo collections mới)

| Nguồn | Trạng thái hiện tại | GĐ2 cần |
|---|---|---|
| `erp_ecn` | Có sẵn trong main; ECN DRAFT/PENDING_APPROVAL/APPROVED/REJECTED | Bổ sung khóa phiên bản PCB/BOM và kiểm ngày duyệt, không tin vào cờ duyệt từ client |
| `erp_doc_revisions` | Do PR #47 đưa vào; **chưa merge** | Chỉ lấy bản SOP `RELEASED` của cùng entity, product, PCB/BOM và release |
| `erp_scan_events` | Đã có logic quét/duyệt trong main | Snapshot phiên bản khi xác nhận; idempotency theo serial + station + operation + execution run |
| `erp_firmware_releases` | **Mới đề xuất, chưa có trong main** | Metadata release, checksum, ECN/SOP refs, ngày hiệu lực/hết hiệu lực, người duyệt; không lưu binary trong client bundle |
| Storage `mig-docs/` | Nằm trong PR #47, chưa deploy | Claim đọc file ngắn hạn; chống tải file kỹ thuật bằng URL công khai |

**Không** tạo Firestore doc hay index thật trước khi chủ dự án duyệt schema, owner của release, danh sách người duyệt và quy trình thu hồi. Danh mục tài liệu GĐ1 là nguồn duyệt SOP; không viết cứng người duyệt theo tên nhân viên.

Các interface ở `src/utils/firmwareReleaseGate.ts` là contract **dự kiến** cho adapter phía server, không phải migration của dữ liệu đang chạy.

## 3. Quy trình đề xuất

```mermaid
flowchart TD
  A[Quét serial tại công đoạn MES] --> B{Tài khoản ACTIVE, đúng pháp nhân và quyền công đoạn?}
  B -->|Không| X[BLOCK, ghi audit]
  B -->|Có| C[Server lấy thời điểm + cấu hình lô, PCB và BOM]
  C --> D{Có đúng một firmware release APPROVED còn hiệu lực?}
  D -->|Không| X
  D -->|Có| E{ECN cùng cấu hình đã APPROVED trước lúc quét?}
  E -->|Không| X
  E -->|Có| F{SOP RELEASED gắn đúng release và còn hiệu lực?}
  F -->|Không| X
  F -->|Có| G[Transaction lưu snapshot và scan CONFIRMED]
  G --> H[Hiện phiên bản SOP + firmware đã chốt cho công đoạn]
```

Tại giao diện công nhân phải hiển thị **version + SOP code/revision + thời điểm hiệu lực + tình trạng**; thiếu nguồn → BLOCK + thông báo cần báo QA/Kỹ thuật, không chỉ cảnh báo rồi cho đi tiếp.

## 4. Server security và lookup budget

- `evaluateFirmwareScan(...)` là hàm thuần, không gọi Firebase, **0 Firestore Rules get()/exists()** và **không** là hàng rào bảo mật khi chạy ở client.
- Trong GĐ2 server: xác minh Auth/claims MIG không stale, truy hồ sơ nhân sự ACTIVE và pháp nhân đúng, quyền công đoạn + cấu hình release/SOP từ **named MIG DB**. Không dùng Custom claims cũ để tự mở khóa.
- Việc quyết định và ghi scan phải là **callable transaction server-side** với quyền hạn chế, kèm chống ghi hai lần (same serial/station/run). Không để client tự ghi `CONFIRMED`, `APPROVED` hoặc `RELEASED`.
- Server Admin SDK bypass Firestore Rules: số lần đọc bằng SDK **không** được tuyên bố là số get/exists của Rules. Khi bổ sung Rules, phải lập bảng **theo từng request** và chứng minh trần **≤7** get()/exists(); không trông vào cache.
- Không lưu firmware binary, BOM nhạy cảm, dữ liệu khách thật trong `src/data/*`; không ảnh hưởng project Firebase dùng chung hoặc DB `(default)`.

## 5. Kiểm thử trong PR này

`src/utils/firmwareReleaseGate.test.ts` kiểm tra positive/negative thuần: duyệt đúng, snapshot bất biến, serial/UTC không hợp lệ, chéo pháp nhân, product/PCB/BOM lệch, release Draft/Obsolete/tương lai/hết hạn, hai bản hiệu lực, SHA-256 sai, ECN pending/rejected/chưa được duyệt tại thời điểm quét, SOP draft/trial/obsolete/tương lai/sai release và sai pháp nhân.

CI chạy TypeScript + build ứng dụng + bộ kiểm thử thuần. **Không được tính những phép này thành UAT E2E của 125 case**. Không có Firebase Emulator integration GĐ2 trước khi adapter/Rules thật được xây dựng.

### Kiểm thử còn thiếu — bắt buộc trước bất kỳ merge/deploy GĐ2

1. Firebase Auth + **named Firestore Emulator**: công nhân không thể tự tạo `erp_firmware_releases` hoặc chuyển `CONFIRMED`/`APPROVED` từ client; email-linked, UID, LOCKED, stale role, admin, pháp nhân khác.
2. Functions Emulator với fake Auth: 1 transaction thành công; duplicate serial+station+run trả kết quả idempotent; lost update/concurrency; rollback khi thiếu ECN/SOP.
3. Tính đủ và nhất quán tham chiếu GĐ1 sau khi PR #47 sửa B1–B3 và có QA độc lập.
4. Edge cutoff: SOP/release có hiệu lực đúng 00:00 UTC vs giờ Việt Nam; đổi rev giữa hai lượt scan; mất mạng/retry; MES và QA phản hồi.
5. UAT staging với người dùng/phân hệ thực, không chứa dữ liệu Production; owner ký duyệt trường hợp ngoại lệ.

## 6. Điều kiện quyết định của owner

- Ai có quyền **duyệt firmware release** và ai đóng/mở trạng thái obsolete (theo nhóm tài liệu, pháp nhân và phòng ban)?
- Khi firmware đổi giữa ca, cho lô/serial đang chạy giữ phiên bản cũ theo "freeze" đã phát hành hay bắt buộc cập nhật theo cutoff? (Thư viện hiện đánh giá tại thời điểm scan và từ chối hai release đồng hiệu lực.)
- SOP có binding theo **trạm/quy trình công đoạn** và **serial-range/lot** hay chỉ theo product/PCB/BOM? (Contract này chưa mã hóa station-specific binding; cần phê duyệt trước đưa lên server.)
- Tệp firmware lưu ở prefix Storage nào và chính sách ký/checksum nào? Phải thiết kế grant ngắn hạn, không phát URL vĩnh viễn.

## 7. Triển khai và rollback — **kế hoạch, chưa thực hiện**

1. Duyệt PR #47 sau khi bảo mật B1–B3 được sửa và QA riêng xanh; chủ dự án cho phép merge/deploy GĐ1.
2. Phê duyệt ADR/schema, người duyệt, link revision, idempotency. Chạy tests trên CI + Emulator; chuẩn bị thử nghiệm trên staging **tách biệt**.
3. Mở PR riêng cho callable, Rules, UI, SDK và migration từng phần; đếm lookup. Rà soát không ảnh hưởng tới ứng dụng khác trong Firebase chung.
4. Nếu được phê duyệt triển khai: dùng operator scripts chỉ nhắm named MIG DB / bucket MIG, snapshot Rules/Functions revisions, chuẩn bị `--rollback` và chờ rules propagation ~4 phút trước smoke test.
5. Rollback ưu tiên *đóng đường tạo scan mới* và trả về release/SOP cấu hình cũ sau khi đối soát; **không xóa/sửa snapshot lịch sử**, không xóa dữ liệu production để "quay lui".
6. **Không chạy** `firebase deploy` trần, `firebase deploy --only firestore:rules`, thay IAM, seed Production, merge hay publish theo PR này.

## 8. Handoff

- Phần đã có mã: **hàm gate thuần + bài kiểm thử**.
- Phần chưa có: mô hình Firestore thực, callable, Rules/lookup audit, UI, migration, QA Emulator, UAT, GĐ3.
- Khi GĐ1 đủ điều kiện, ưu tiên PR server đơn chức năng. Các tính năng GĐ3 (Golden Board, jig/hiệu chuẩn, supplier, CAPA) **không được coi là đã triển khai** theo tài liệu này.
