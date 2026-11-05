# MIG — Flowchart v3 (DỰ THẢO): hàng mẫu → nghiệm thu → xuất hàng/hải quan → lãi lỗ

**Ngày:** 05/11/2026. **Trạng thái:** DỰ THẢO, chưa chứng minh toàn bộ quy trình đã chạy trên Production.  
**Nguồn:** `src/utils/orderFulfillment.ts` trên `main@7bf96720`; Issues #48 và #49. Đây là tài liệu, không sửa mã nghiệp vụ.

> **Quyết định chủ dự án ngày 05/11/2026:** Tại MVN, **Trưởng phòng KH-SX-KD chịu trách nhiệm ghi nhận ý kiến khách hàng về hàng mẫu**. Trách nhiệm *nhập/ghi nhận ý kiến* tách biệt với quyền *xác nhận chấp thuận*. Hàm hiện tại `canConfirmCustomerApproval` cho phép Ban TGĐ, Trưởng phòng KD, riêng MVN thêm Trưởng khối Sản xuất MES xác nhận; quyết định này không tự thay các quyền đó. Cần đối chiếu mapping vai trò và kiểm thử server/UI trước khi tuyên bố thao tác ghi nhận đã được triển khai.

## 1. Luồng nghiệp vụ liên phòng ban

```mermaid
flowchart TD
  A[Đơn/hợp đồng và kế hoạch đã duyệt] --> B{Loại đơn cần mẫu?}
  B -->|Có| C[Sản xuất ghi nhận làm mẫu]
  C --> D[QA ghi kết quả]
  D --> E{QA đạt?}
  E -->|Không| F[Làm lại hoặc NCR]
  F --> C
  E -->|Có| G["Trưởng phòng KH-SX-KD MVN ghi nhận ý kiến khách hàng"]
  G --> H{Khách chấp nhận?}
  H -->|Không| F
  H -->|Có| I[Mở sản xuất hàng loạt]
  B -->|Sản phẩm/gia công cũ đủ điều kiện SKIPPED| I
  I --> J[QA nghiệm thu lô: đạt / không đạt]
  J --> K{Lô có số lượng đạt?}
  K -->|Không| L[BLOCK xuất và xử lý NCR]
  K -->|Có| M[Giữ số lượng đạt cho một lệnh xuất]
  M --> N[Packing list + invoice + Incoterm]
  N --> O[Booking / tờ khai / hải quan]
  O --> P{Đủ điều kiện thông quan/xuất?}
  P -->|Không| Q[HOLD, bổ sung chứng từ]
  Q --> O
  P -->|Có| R[Giao hàng]
  R --> S[Doanh thu đã xác nhận và công nợ]
  S --> T[Chi phí vật tư, công, overhead, logistics, hải quan]
  T --> U[Finance đối chiếu P&L, Kế toán trưởng khóa]
```

## 2. Cổng kiểm soát trên mã `main` hiện tại

| Cổng | Logic hiện hữu | Kết luận cần test E2E |
|---|---|---|
| Mở nghiệm thu | `initialAcceptance` chỉ nhận `planStatus=APPROVED`, đúng hợp đồng/pháp nhân | Phải xác minh quyền server và kế hoạch đã duyệt thật |
| Mẫu | `markSampleMade` chỉ từ `OPEN`/`REDO`; QA xử lý ở `recordSampleQa` | Không được tự bỏ qua bước QA |
| Khách duyệt | `confirmSampleCustomer` và `massProductionGate`; hàng mới cần `PASSED` trước khi vào loạt | MVN: Trưởng phòng KH-SX-KD ghi nhận ý kiến; kiểm dấu vết và tách quyền người nhập/người xác nhận |
| Hàng cũ | `needsSampleStage` cho phép loại sản phẩm/gia công cũ không cần mẫu | Không thể đổi loại đơn tùy ý để né mẫu |
| Lô | `initialLot` xác minh tổng số lượng >0, NCR cùng pháp nhân và đơn; `massProductionGate` phải mở | Chặn lô không đạt/cùng lúc 2 lệnh |
| Xuất hàng | `reserveLotForShipment` giữ lô; `initialShipment` yêu cầu số lượng đạt và đúng reservation | Không xuất khi chưa đủ hàng, khác pháp nhân |
| Vận chuyển | `canAdvanceShipment`/`saveShipment` quản lý trạng thái, khóa thao tác tùy ý khi `DELIVERED`/`CANCELLED` | Không biến thông quan thành giao hàng, không sửa hồ sơ đã chốt |
| P&L | `initialPnl` yêu cầu tờ trình giá cùng pháp nhân đã duyệt | Kỳ kế toán và nguồn doanh thu cần người phụ trách chốt |
| Doanh thu | `actualRevenueFromPayments` chỉ lấy thanh toán cùng hợp đồng đã xác nhận, trừ hoàn tiền | Đối soát chứng từ/giá trị âm/sai entity |
| Khóa lãi lỗ | `canLockOrderPnl` yêu cầu Kế toán trưởng | Kiểm Auth stale / quyền ghi server qua Emulator |

## 3. Luồng tính P&L theo đơn

```mermaid
flowchart TD
  A[Tờ trình giá PRICE_SHEET đã duyệt, cùng pháp nhân] --> B[plannedRevenue - plannedCost]
  C[Phiếu thanh toán của cùng hợp đồng] --> D{Đã xác nhận thu?}
  D -->|Chưa| E[Không ghi actualRevenue]
  D -->|Có| F[Thu cộng, hoàn tiền trừ]
  F --> G[actualRevenue]
  H[Vật tư + nhân công + overhead + logistics + hải quan] --> I[actualCost]
  B --> J[So sánh kế hoạch vs thực tế]
  G --> J
  I --> J
  J --> K[Finance rà soát → Kế toán trưởng khóa]
```

Theo `pnlView`, `actualMargin = actualRevenue - actualCost`. Các số chi phí chỉ có ý nghĩa khi đối chiếu được hồ sơ nguồn. Không tự suy diễn rằng thanh toán chưa xác nhận là doanh thu đã thu.

## 4. Ma trận người thao tác (theo mã hiện hữu, chưa phải server security sign-off)

| Vai trò | Nghiệp vụ | Code tham chiếu |
|---|---|---|
| Ban điều hành | Xem/duyệt theo phân quyền đã cấp | `canConfirmCustomerApproval`, `canReadOrderPnl` |
| Sản xuất | Làm mẫu | `canMarkSampleMade` |
| QA | Kết quả mẫu và nghiệm thu lô | `canRecordQa`, `canRecordLot` |
| Phòng Kinh doanh | Xác nhận khách chấp thuận / phối hợp xuất | `canConfirmCustomerApproval`, `canEditShipment` |
| Trưởng phòng KH-SX-KD tại MVN | Ghi nhận ý kiến khách hàng về hàng mẫu | Quyết định owner 05/11/2026; mapping UI/server cần kiểm chứng, không tự cấp thêm quyền xác nhận |
| Trưởng khối Sản xuất MES tại MVN | Quyền xác nhận khách chấp thuận **theo mã** | `canConfirmCustomerApproval` (không phải người nhập ý kiến mặc định) |
| Phòng Mua hàng/Kho | Phối hợp phiếu xuất, chứng từ | `canEditShipment` |
| Tài chính/Kế toán | Nhập nguồn giá/chi phí và P&L | `canEditOrderPnl` |
| Kế toán trưởng | Khóa P&L | `canLockOrderPnl` |

**Không** dùng điều kiện ẩn/hiện nút trên UI làm bằng chứng an toàn. Gap3 PR #50 và P0 PR #52 chưa merge; các quyền dữ liệu nhạy cảm vẫn phải kiểm trực tiếp qua Firestore Emulator.

## 5. UAT và hướng dẫn ngắn

1. **Điều hành:** tra cứu kế hoạch đã phê duyệt và nguồn chứng từ, chọn đúng pháp nhân.
2. **MVN — Trưởng phòng KH-SX-KD:** ghi nhận ý kiến khách hàng về hàng mẫu, lưu nội dung và chứng từ nguồn để truy vết; đối chiếu đúng mẫu/phiên bản/pháp nhân. Việc xác nhận khách chấp thuận do vai trò có quyền xác nhận hiện hành thực hiện, không mặc nhiên đồng nhất với người nhập. UAT cần kiểm tra người đúng vai trò ghi được, người không có quyền bị từ chối và có dấu vết người nhập.
3. **Sản xuất:** cập nhật làm mẫu, không tự nhập QA PASS; GĐ2 firmware/SOP và GĐ3 jig vẫn là tính năng đề xuất, chưa phải thao tác đã phát hành.
4. **QA:** ghi mẫu đạt/không đạt, NCR khi lỗi; không thay quyết định khách.
5. **Kho/Xuất nhập khẩu:** đối chiếu lô đạt, reservation, packing/invoice, booking, tờ khai và mốc giao hàng.
6. **Kế toán:** đối chiếu nguồn thanh toán đã xác nhận và chi phí, khóa P&L theo vai trò.

**Bộ UAT liên quan chưa được xác nhận PASS.** 125 test cases trong PR #17 vẫn 125/125 chưa chạy E2E. Muốn nghiệm thu phải có staging/Emulator, người chạy, commit, logs, role và dữ liệu giả (không seed Production). Các ca quan trọng: sai pháp nhân, giả trạng thái QA/kết quả khách, xuất lô chưa đạt, trùng hóa đơn/thanh toán, khóa sổ sai vai trò, số tiền âm và retry khi mất kết nối.

## 6. Xuất bản và rollback tài liệu

PR này **chỉ thêm Markdown với hai flowchart Mermaid**; không đổi Firebase Rules, functions, IAM, API, production, UI hoặc dữ liệu thật. Quyết định vai trò ghi nhận tại MVN đã được owner xác nhận ngày 05/11/2026 và cập nhật trong PR này. Khi owner đổi phân công hoặc quy trình nội bộ thay đổi, cập nhật tài liệu và giữ lịch sử. Mọi merge/publish phải do owner duyệt. Không chạy lệnh deploy ở PR này.
