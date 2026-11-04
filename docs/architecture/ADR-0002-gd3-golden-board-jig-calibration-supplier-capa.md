# MIG GĐ3 — ADR 0002: Golden Board, Jig, thiết bị khách gửi và hiệu chuẩn

**Ngày lập:** 05/11/2026 (UTC+7)  
**Trạng thái:** ĐỀ XUẤT / BỘ GATE KIỂM THỬ ĐỘC LẬP; **CHƯA TÍCH HỢP, CHƯA ĐƯA LÊN HỆ THỐNG**.  
**Phụ thuộc:** Issue #48, #49; PR #47 GĐ1 cần sửa B1–B3, GĐ2 PR #53 mới xây pure-domain contract.

## 1. Mục tiêu và giới hạn

Công nhân chỉ được dùng Golden Board, jig, dụng cụ khách gửi, thiết bị đo khi **đúng pháp nhân, đúng cấu hình sản phẩm/PCB, đúng trạm sản xuất, đã sẵn sàng, chứng nhận hiệu chuẩn PASSED còn hiệu lực**. Đúng ngày hết hạn thì chặn sử dụng; không coi thao tác nhập số hiệu chuẩn từ client là bằng chứng chứng nhận hợp lệ. GĐ3 bao gồm supplier qualification, nhập/xuất kho, CAPA nhưng **chúng không nằm trong mã PR này**; cần phối hợp chủ quy trình và schema.

`src/utils/equipmentCalibrationGate.ts` là hàm thuần chỉ kiểm tra dữ liệu truyền vào. Mục đích là chốt hợp đồng nghiệp vụ, không cấp quyền. Tất cả dữ liệu thiết bị, chứng chỉ và thời điểm phải được máy chủ xác nhận trước khi áp dụng nghiệp vụ.

## 2. Schema dự kiến (chưa tạo trên Firestore thật)

| Collection đề xuất | Trường cốt lõi | Chú ý bảo mật |
|---|---|---|
| `erp_equipment_assets` | id, entity, code, kind, ownerKind, customerOwnerId, productCode, pcbRevision, allowedStationIds, state | Customer owner ID không tự động cấp quyền truy cập; quyền nhìn tài sản khách chỉ qua server |
| `erp_calibration_certificates` | id, assetId, status, calibratedAt, expiresAt, sha256, Storage path, approvedByUid | Chỉ QA/Kỹ thuật được duyệt; bản PASSED cần phê duyệt máy chủ, tệp mở qua grant ngắn hạn |
| `erp_equipment_usage` | assetId, serial, stationId, runId, usedAt, certificateId/hash snapshot, actorUid | Chỉ callable server ghi, idempotent serial+station+run |
| `erp_supplier_qualification` | entity, supplierId, assessment, status, effectiveAt | Đề xuất cho PR GĐ3 khác sau quyết định chủ dự án |
| `erp_customer_tools_log` | customerOwnerId, custody, receivedAt, returnAt, assetId, paperwork | Điều phối quyền tài sản khách gửi, phiếu nhận/hoàn trả |
| `erp_capa` | NCR link, owner, rootCause, action, verification, dueDate, status | Mở/đóng theo vai trò và evidence, không chỉ thay status từ client |

**Không seed, ghi dữ liệu hoặc tạo các collection này trên Production trong PR.** Tất cả tên/field cần owner xác nhận trước migration.

## 3. Luồng sử dụng thiết bị tại trạm (đề xuất)

```mermaid
flowchart TD
  A[Quét serial và mã Golden Board / Jig / thiết bị] --> B{Xác thực nhân sự ACTIVE, trạm và đúng pháp nhân?}
  B -->|Không| X[CHẶN + audit, thông báo QA/Kỹ thuật]
  B -->|Có| C[Máy chủ đọc hồ sơ tài sản và thời điểm chuẩn]
  C --> D{AVAILABLE và đúng product + PCB revision?}
  D -->|Không| X
  D -->|Có| E{Trạm này có trong danh sách cho phép?}
  E -->|Không| X
  E -->|Có| F{Tài sản khách gửi có owner & chứng từ custody?}
  F -->|Không| X
  F -->|Có| G{Chứng chỉ PASSED và còn hiệu lực?}
  G -->|Không| X
  G -->|Có| H[Transaction ghi lịch sử sử dụng + snapshot chứng chỉ]
  H --> I[Cho phép tiến hành bước MES]
```

Thiết bị **QUARANTINED**, **IN_REPAIR**, **RETIRED** hoặc quá hạn hiệu chuẩn không được dùng dù trạm/nhân sự đúng. Người dùng phải thấy mã thiết bị, mã chứng chỉ, hạn hiệu chuẩn, lý do bị chặn, không thể bấm bỏ qua để chuyển bước.

## 4. Khóa quyền, ràng buộc và lookup budget

- Unit helper trong PR có **0 Firestore Rules get()/exists()**, vì không thực hiện IO.
- Bộ gate **không** phải server authorization; triển khai thật phải dùng callable có xác minh Auth UID, hồ sơ ACTIVE của MIG named DB, role, pháp nhân và quyền trạm tại thời điểm thao tác. Không tin các trường `entity`, `usedAt`, `state`, `PASSED` từ client.
- Không dùng custom claims stale để ghi vật tư/tài sản của công ty khác. Nếu mã dụng cụ khách gửi, phải kiểm quyền custody/tồn kho cụ thể bên server (bản pure hiện mới chặn thiếu owner ID).
- Server-side transaction phải verify version của chứng chỉ và lưu snapshot checksum; chống ghi trùng theo khóa nghiệp vụ. Admin SDK bypass Firestore Rules: không được trộn số SDK reads với ngân sách Rules.
- Khi xây Rules thực, cần bảng từng đường GET/LIST/CREATE/UPDATE/DELETE với tổng tối đa **7 get()/exists()** (không tính cache), kèm negative/positive tests trên **named MIG database Emulator**.
- Không lưu PDF/BIN chứng chỉ trong bundle `src/data` hoặc trả permanent public URL. Tách riêng Firebase project dùng chung và tuyệt đối không đụng Firestore `(default)`.

## 5. Phạm vi kiểm thử

`src/utils/equipmentCalibrationGate.test.ts` có 32 ca thuần kiểm đúng, từ chối thiếu mã hoặc trạm, chéo pháp nhân, khác PCB, trạng thái cấm, dụng cụ khách gửi thiếu người sở hữu, hiệu chuẩn fail/pending, sai SHA, ngày không hợp lệ, tại cutoff và ngay trước cutoff.

**Đây chưa phải E2E hoặc kiểm thử phân quyền trên Emulator.** Chỉ cập nhật trạng thái case tương ứng sau khi có staging và dữ liệu thử đã được owner chấp thuận.

Sau khi owner duyệt schema/roles, phải thêm kiểm thử:
1. Auth + Firestore/Functions Emulator: khách hàng, nhân viên thiếu quyền, cán bộ QA, admin, tài khoản LOCKED, token stale, legal entity khác, hồ sơ email-linked; deny mọi đường ghi trực tiếp.
2. Chứng chỉ PASSED giả mạo, sửa hạn trước khi scan, race giữa chứng chỉ bị thu hồi và hai lượt quét đồng thời.
3. Quét lặp offline/online: idempotency theo serial/station/run, không nhân đôi thao tác xuất kho.
4. Đối chiếu thiết bị được hiệu chuẩn với máy/camera thật tại trạm trong staging hoặc bàn test.
5. Supplier / CAPA / custody: thêm UAT riêng sau khi tiêu chí phê duyệt rõ.

## 6. Quyết định còn cần owner

- Nhóm nào phát hành/thu hồi chứng chỉ hiệu chuẩn theo pháp nhân? Có yêu cầu hai người duyệt không?
- Golden Board và jig dùng chung giữa pháp nhân **có cho phép** hay cấm mặc định? Hợp đồng hiện **cấm mặc định**.
- Thiết bị khách gửi có phải lưu biên bản nhận, số lượng, điều kiện trả, pháp nhân chủ tài sản không?
- Sai lệch hiệu chuẩn có bắt buộc mở NCR/CAPA và cách ly lô đã dùng kể từ lần kiểm cuối không?
- Supplier scoring, phiếu nhập/xuất, điều kiện kiểm soát CAPA nằm ở những module và bộ duyệt nào?

## 7. Kế hoạch deploy và rollback — CHƯA THỰC HIỆN

1. PR #47 qua security QA, được owner duyệt merge/deploy, sau đó GĐ2 server/gate được nghiệm thu.
2. Owner duyệt ADR này, ma trận quyền, trạng thái thiết bị, schema và tài liệu liên quan. Tạo PR riêng nhỏ cho callable + transaction + Rules + UI.
3. CI: build, test:rules, test:grant, signed-off Emulator test; staging test với hàng giả và chính sách rollback đã phê duyệt.
4. Nếu triển khai sau phê duyệt: operator script **chỉ target named MIG Firestore DB và bucket MIG**; snapshot release; chờ rules propagation trước smoke. Không dùng `firebase deploy` trần/`firestore:rules` trên project chung.
5. Rollback an toàn ưu tiên **đóng cổng scan mới**, khôi phục phiên bản logic/quyền đã được lưu snapshot; tuyệt đối không xóa nhật ký thiết bị/chứng chỉ/scan hoặc dữ liệu Production; đối soát sau rollback.

**Trong PR này không đổi Rules/Functions/Storage, IAM, hay Production.** Các luồng supplier, phiếu kho, CAPA vẫn là backlog.

## 8. Handoff

- Có: hàm gate độc lập + 32 tests + ADR/flowchart + workflow CI.
- Chưa có: tích hợp GĐ3 với GĐ2 và GĐ1, model Firestore thực, server transaction, UI, approve certificate, phân quyền, staging/Emulator integration, UAT 125 case.
- Không được đưa trạng thái GĐ3 = xong chỉ dựa vào CI thuần.
