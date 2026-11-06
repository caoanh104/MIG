# PR #69 — Kiểm thử độc lập quyền truy cập tài liệu kỹ thuật (05/11/2026)

**Phạm vi:** QA bảo mật bổ sung trên mã PR #58 (bản sửa PR #47 GĐ1), chỉ chạy với Firebase Emulator project `demo-mig-rules`. PR Draft **stacked #69 → #58 → #47**, chưa có thay đổi nào trên `main`/Production.

## Kết quả RED được tái hiện, không suy đoán

Tại [GitHub Actions RED #41997016969](https://github.com/caoanh104/MIG/actions/runs/41997016969), test-only HEAD `8160b160`: **23 ca Rules: 21 PASS, 2 FAIL do unexpected ALLOW, 0 ERROR**.

- **FA-12:** có `erp_users/{uid}` role `SUPREME_ADMIN` ACTIVE nhưng email trong hồ sơ không khớp email đã xác minh của Firebase Auth; GET `erp_doc_register` bị **ALLOW sai**.
- **FA-13:** cùng kiểu identity email mismatch vẫn có thể DELETE `erp_doc_register` do token admin cũ; **ALLOW sai**.

Các kiểm thử foreign admin không có hồ sơ nhân viên MIG ở HEAD này **đã bị DENY**; không được khẳng định thành công xâm nhập bằng token-only. Một ca báo RED ban đầu FA-22 là **false positive do test xóa chung fixture MVN**. Đã cô lập fixture delete, xác minh seed tồn tại, chạy lại và **loại khỏi kết luận**; đỏ đáng tin cậy còn đúng 2 ca FA-12/FA-13.

Bổ sung hai ca Functions Callable sử dụng Firebase Auth Emulator thật (không lặp B1/B2/B3): email đã đổi nhưng profile cũ, cả token mới và token cũ còn hạn phải không thể duyệt tài liệu. Xem workflow [MIG Doc control takeover security](https://github.com/caoanh104/MIG/actions/workflows/doc-control-security.yml), logs của PR #69 để xác nhận kết quả CI đúng SHA.

## Bản sửa đề xuất (chỉ áp dụng sau khi owner phê duyệt)

1. `firestore.rules`: tại **các hàm kiểm soát tài liệu riêng** `docAdmin` / `docStaffOk`, xác minh staff ACTIVE, không CUSTOMER, email trong persisted MIG profile đúng Auth verified email. Admin doc-control cần `data.id == request.auth.uid`, persisted role `SUPREME_ADMIN`. Không sửa helper toàn hệ thống `isAdmin()`.
2. `functions/src/docControlCallables.ts`: `actorFromDoc` chỉ xem email verified khi email token trùng email persisted profile. Các đường `grantDocFile`, `submitDocRevision`, `decideDocApproval`, `obsoleteDocRevision` đối chiếu thêm `getAuth().getUser(uid)` về live verified email, email khớp token, khóa và password reset trước khi hành động. Tận dụng Auth lookup đã có, **không thêm** lần đọc Firebase Auth mới.
3. Test 23 trường hợp direct GET/LIST/DELETE Firestore và 2 ca Callable dynamic email + hồi quy cũ. **Không có seed dữ liệu Production**, mọi fixture có hậu tố `.invalid`.

## Lookup budget (không dựa cache)

Quy tắc được sửa thêm **0** lời gọi `get()/exists()`. Đường `docActor()=orderActor()` đã kiểm chứng trong PR #58: direct UID `exists+get=2`; email-linked nếu hợp lệ đọc index và linked profile, ≤3 theo call-graph gốc, không tăng bởi so sánh email trong bộ nhớ. Những đường tài liệu ghi còn phải đọc settings/register có worst-case **≤5** theo bảng PR #58; vẫn dưới policy **≤7/10**. Firestore Rules budget không tính Admin SDK `getAuth().getUser(uid)` đã có sẵn. Điều này **không chứng minh** giới hạn cho các collection không thuộc PR.

## Tương thích và rủi ro phát hành

- Account nhân viên legacy dùng email-linked vẫn có thể đọc/ghi khi persisted email khớp Auth verified email; quyền Admin tài liệu hiện yêu cầu UID canonical (cần review danh sách legacy).
- Đối soát và chuẩn hóa hồ sơ đã thay email, account `status` mặc định ACTIVE, `accountKind`, các hồ sơ thiếu `id` canonical. Đối soát Finance/MIG/MVN/MSG và `erp_doc_control` settings.
- QA mới là **Emulator code-level**, chưa phải UAT thật. Tái chạy đủ flow author/controller/approver theo 3 pháp nhân, 72 tài liệu, attach Gerber/CSV/STEP/BIN/HEX, người lập không tự duyệt, trạng thái OBSOLETE, IAM/Storage grant với tài khoản staging được owner cấp.
- PR #69 phụ thuộc #58 và #47; **không được merge trực tiếp main**. Trước release cần reconcile với #50/#61–#68, #52/#56/#57/#59, review độc lập, staging và owner ký duyệt.

## Kế hoạch triển khai, rollback (CHƯA CHẠY)

- Chỉ owner mới duyệt merge/phát hành; operator phải snapshot release/ruleset/source **named MIG Firestore DB** `ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156`, và bản functions mig đang dùng; ghi hash nguồn trước khi làm.
- Firestore Rules áp bằng Rules API **đúng release MIG DB** với rollback snapshot, tuyệt đối không `firebase deploy --only firestore:rules`, không triển khai sang `(default)` DB hay bucket ứng dụng khác.
- Functions chỉ codebase `mig` và tên function được chủ dự án phê duyệt, dùng operator script với rollback artifact tương ứng; GCP IAM và SA chỉ do owner/operator được phép. Không thay IAM trong PR này.
- Sau thao tác được phê duyệt, kiểm release live (503 API có thể đã áp), chờ khoảng 4 phút rồi mới smoke staging. Khi phát hiện regression: operator khôi phục chính xác MIG-only release snapshot và function artifact trước đó, đối chiếu live, không xóa dữ liệu.
- Cho đến khi có xác nhận rõ của owner: **không merge/deploy/publish, không ghi/seed/đọc Production, không đổi IAM/rules production hoặc đụng project Firebase dùng chung.**

## Trạng thái kiểm thử

- RED Firestore 23 probes: [#41997016969 — FAIL đúng 2 unexpected ALLOW](https://github.com/caoanh104/MIG/actions/runs/41997016969).
- GREEN và full CI: chỉ công bố theo run **đúng HEAD mới nhất** sau khi đọc log hoàn chỉnh. Không đánh đồng unit/probe PASS với UAT/Production đã an toàn.
