/**
 * Tên cột và giá trị tiếng Việt cho nút Xuất Excel của khung quản trị.
 * Trước đây tệp Excel mang nguyên tên trường trong mã (customerName, paidAmount, ACTIVE...).
 * Trường chưa có tên ở đây vẫn được xuất, xếp sau các cột đã có tên, để không mất dữ liệu.
 */
import { viLabel } from '../lib/viLabels';

const COLUMNS = `
code=Mã|assetCode=Mã tài sản|name=Tên|title=Tiêu đề|fullName=Họ tên|date=Ngày|status=Trạng thái|entity=Pháp nhân|amount=Số tiền (đồng)|value=Giá trị (đồng)
category=Nhóm|cat=Chuyên mục|department=Phòng ban|departmentName=Phòng ban|description=Mô tả|desc=Mô tả|note=Ghi chú|notes=Ghi chú|email=Email|phone=Điện thoại|address=Địa chỉ
serialNumber=Số serial|model=Model|purchaseDate=Ngày mua|warrantyUntil=Bảo hành đến|calibrationDate=Ngày hiệu chuẩn|holderName=Người giữ|holderPosition=Chức vụ người giữ|holderDept=Phòng của người giữ|location=Vị trí|specsSummary=Thông số|assignmentHistory=Lần cấp phát
signDate=Ngày ký|partnerName=Khách hàng, đối tác|partnerTaxId=Mã số thuế|partnerAddress=Địa chỉ đối tác|partnerRep=Người đại diện|partnerPosition=Chức vụ đại diện|partnerPhone=Điện thoại đối tác|partnerBank=Tài khoản đối tác
paidAmount=Đã thu (đồng)|remainingAmount=Còn phải thu (đồng)|totalValue=Tổng giá trị (đồng)|subtotalValue=Trước thuế (đồng)|subtotal=Trước thuế (đồng)|taxAmount=Thuế GTGT (đồng)|vatAmount=Thuế GTGT (đồng)|vatRate=Thuế suất GTGT (%)|totalAmount=Tổng cộng (đồng)
period=Thời hạn|itemsSummary=Hàng hóa|revenueRecognized=Doanh thu ghi nhận (đồng)|paymentTerms=Điều khoản thanh toán|deliveryLocation=Nơi giao|warrantyMonths=Bảo hành (tháng)|items=Dòng hàng|annexes=Phụ lục|acceptances=Biên bản nghiệm thu|paymentRequests=Đề nghị thanh toán
approvalStatus=Duyệt|orderType=Loại đơn|taxId=Mã số thuế|representative=Người đại diện|position=Chức vụ|bankAccount=Tài khoản ngân hàng|customerCategory=Nhóm khách hàng
degree=Học vị|joinDate=Ngày vào làm|skills=Chuyên môn|recipient=Người nhận|contractCode=Số hợp đồng|method=Hình thức|approvedBy=Người duyệt|approvedAt=Duyệt lúc|bankRef=Số tham chiếu ngân hàng|collector=Người thu|voucherKind=Loại phiếu
entryDate=Ngày hạch toán|debitAccount=TK Nợ|creditAccount=TK Có|currency=Loại tiền|exchangeRate=Tỷ giá|originalAmount=Số nguyên tệ|invoiceNumber=Số hóa đơn|invoiceDate=Ngày hóa đơn|accountingStatus=Kế toán xác nhận|confirmedByAccountant=Người xác nhận|confirmedAt=Xác nhận lúc|rejectReason=Lý do từ chối|paymentType=Loại thu
customerName=Khách hàng|contactPerson=Người liên hệ|productInterest=Nhu cầu|estimatedValue=Giá trị dự kiến (đồng)|stage=Bước|assignedTo=Người phụ trách|validUntil=Hiệu lực đến|customerTaxId=Mã số thuế|customerAddress=Địa chỉ khách|customerRep=Đại diện khách|customerPosition=Chức vụ đại diện|customerPhone=Điện thoại khách|customerEmail=Email khách
subject=Nội dung|deliveryTerms=Điều khoản giao hàng|warrantyTerms=Điều khoản bảo hành|marginPercent=Tỷ lệ lãi (%)|costTotal=Tổng giá vốn (đồng)|projectCode=Mã dự án|projectName=Dự án|assignee=Người thực hiện|dueDate=Hạn|priority=Ưu tiên|progress=Tiến độ (%)
timestamp=Thời điểm|actorEmail=Email người làm|actorName=Người làm|actorRole=Vai trò|action=Thao tác|targetCode=Mã hồ sơ|summary=Nội dung|periodLabel=Kỳ|paymentCode=Số phiếu thu|productLine=Hàng hóa|collectedCashAmount=Thực thu (đồng)|commissionRatePercent=Tỷ lệ hoa hồng (%)|commissionAmount=Hoa hồng (đồng)|beneficiaryName=Người hưởng|roleInDeal=Vai trò trong hợp đồng
careType=Loại chăm sóc|careDate=Ngày chăm sóc|expiryOrRenewalDate=Ngày hết hạn, tái ký|csatScore=Điểm hài lòng|feedbackSummary=Phản hồi|expansionValue=Giá trị mở rộng (đồng)|createdOpportunityCode=Cơ hội đã tạo|linkedSupportTicketCode=Phiếu bảo hành liên quan|actionPlan=Kế hoạch
handoverDate=Ngày bàn giao|deadlineDate=Hạn hoàn thành|salesOwner=Kinh doanh phụ trách|techLead=Kỹ thuật phụ trách|committedFeatures=Tính năng cam kết|hardwareConfig=Cấu hình phần cứng|scopeIncluded=Trong phạm vi|scopeExcluded=Ngoài phạm vi|acceptanceCriteria=Tiêu chí nghiệm thu|roleAssignments=Phân vai|contractTasks=Công việc|milestones=Mốc|customerConfirmed=Khách xác nhận|customerConfirmedAt=Khách xác nhận lúc|warrantyActivated=Đã kích hoạt bảo hành|warrantyRecordCode=Mã bảo hành
scheduleType=Loại lịch|scopeDescription=Phạm vi|cycleLabel=Chu kỳ|contractFee=Phí (đồng)|startDate=Từ ngày|endDate=Đến ngày|nextMaintenanceDate=Lần tới|technician=Kỹ thuật viên|checklist=Việc kiểm tra|reportAttachmentNote=Ghi chú báo cáo
productCode=Mã sản phẩm|productName=Sản phẩm|firmwareVersion=Phiên bản firmware|bomCode=Mã BOM|hardwareFeatures=Tính năng phần cứng|softwareFeatures=Tính năng phần mềm|smartSystemLinks=Hệ thống liên kết|serviceType=Loại dịch vụ|billingCycle=Kỳ tính phí|unit=Đơn vị tính|listPrice=Giá niêm yết (đồng)|costPrice=Giá vốn (đồng)|maxAutoDiscountPercent=Chiết khấu tối đa (%)|validFrom=Áp dụng từ|validTo=Áp dụng đến|priceHistory=Lần đổi giá|bundleItems=Hàng kèm
type=Loại|opportunityCode=Mã cơ hội|teamName=Tổ|completedAt=Hoàn thành lúc|outcome=Kết quả|nextAction=Việc tiếp theo|attachmentName=Tệp kèm|assigneeName=Người nhận chỉ tiêu|targetNewCustomers=Chỉ tiêu khách mới|targetOpportunityValue=Chỉ tiêu cơ hội (đồng)|targetSignedContractValue=Chỉ tiêu ký hợp đồng (đồng)|targetCollectedCash=Chỉ tiêu thực thu (đồng)
surveyDate=Ngày khảo sát|currentStatusSummary=Hiện trạng|technicalRequirements=Yêu cầu kỹ thuật|proposedSolution=Giải pháp đề xuất|hardwareBomSummary=Vật tư dự kiến|technicalEngineer=Kỹ sư|attachmentDocs=Tài liệu kèm
assetType=Loại tài sản|modelOrSoftwareName=Thiết bị, phần mềm|softwareVersion=Phiên bản|installationSite=Nơi lắp|warrantyExpireDate=Hạn bảo hành|receivedDate=Ngày tiếp nhận|issueCategory=Nhóm lỗi|issueDescription=Mô tả lỗi|assignedEngineer=Kỹ sư phụ trách|appointmentDate=Ngày hẹn|mediaAttachmentNote=Ảnh, tệp kèm|warrantyCoverage=Chế độ bảo hành|warrantyStatus=Tình trạng bảo hành|repairMethod=Cách sửa|serviceFeeAmount=Phí dịch vụ (đồng)|repairFee=Phí sửa (đồng)|resolutionResult=Kết quả xử lý|replacementSerial=Serial thay thế|loanDeviceSerial=Serial cho mượn|sparePartsUsed=Linh kiện đã dùng|csatRating=Điểm hài lòng|step=Bước
activityLogs=Nhật ký xử lý|actualResolutionHours=Số giờ xử lý|customerConfirmedClose=Khách đồng ý đóng|evidenceNote=Bằng chứng|feeQuoteApproved=Khách duyệt phí|slaResponseHoursLimit=Hạn phản hồi (giờ)|slaResolveHoursLimit=Hạn xử lý (giờ)|slaPaused=Tạm dừng tính hạn|slaBreached=Quá hạn
requester=Người trình|dept=Đơn vị|createdAt=Ngày tạo|dueAt=Hạn duyệt|decisionComment=Ý kiến|brief=Nội dung|kind=Loại hồ sơ|amountVnd=Số tiền (đồng)
deptCode=Mã phòng|departmentCode=Mã phòng|deptName=Phòng ban|leadName=Phụ trách|allowedSubsystems=Phân hệ được vào|customSubsystems=Phân hệ cấp riêng|canView=Được xem|canCreateEdit=Được tạo, sửa|canApprove=Được duyệt|canSignSeal=Được ký, đóng dấu|canExportPrint=Được xuất, in
username=Tên đăng nhập|role=Vai trò|lastLoginAt=Đăng nhập gần nhất|loginCount=Số lần đăng nhập|authMethod=Cách đăng nhập|financeDuty=Nhiệm vụ kế toán|alternateEmails=Email phụ|accountKind=Loại tài khoản
shortName=Tên viết tắt|ownership=Sở hữu|factoryArea=Diện tích nhà máy|productionLines=Dây chuyền|isOwned=Thuộc sở hữu|standards=Tiêu chuẩn|isMakeInVietnam=Sản xuất tại Việt Nam|publishedOnWebsite=Hiện trên website|firmwareLatest=Firmware mới nhất|certNumber=Số chứng nhận|certYear=Năm chứng nhận|techStack=Công nghệ
phaseIndex=Giai đoạn|goal=Mục tiêu|deliverables=Kết quả|gateCriteria=Điều kiện qua cổng|leadDept=Đầu mối|count=Số lượng|mainEquip=Thiết bị chính|controlPoint=Điểm kiểm soát
`;

const LABELS = new Map<string, string>(
  COLUMNS.trim()
    .split(/[\n|]/)
    .map((part) => {
      const at = part.indexOf('=');
      return [part.slice(0, at).trim(), part.slice(at + 1).trim()] as [string, string];
    })
);

/** Mã nội bộ, dấu thời gian máy và bản sao của trường khác: người dùng không cần. */
const INTERNAL = /^(id|.*(Id|Ids|Uid|Uids)|updatedAt|createKey|receiptCode|entryCode|ticketCode|roleCode|englishName|gitlabRef|viewerEmails|versionHistory|history|members|assigned|open|budget|moduleCode|subsystem|sourceType|actionType)$/;

export function isInternalColumn(key: string): boolean {
  // Cột đã đặt tên thì luôn xuất: taxId là mã số thuế, không phải mã nội bộ.
  return !LABELS.has(key) && INTERNAL.test(key);
}

export function columnLabel(key: string): string {
  return LABELS.get(key) || key;
}

export function hasColumnLabel(key: string): boolean {
  return LABELS.has(key) || /[^\x20-\x7e]/.test(key) || key.includes(' ');
}

const VALUES: Record<string, string> = {
  active: 'Đang thực hiện',
  completed: 'Đã hoàn thành',
  pending: 'Chờ ký',
  liquidated: 'Đã thanh lý',
  extended: 'Đã gia hạn',
  terminated: 'Đã chấm dứt',
  HIGH: 'Cao',
  MEDIUM: 'Bình thường',
  LOW: 'Thấp',
  CRITICAL: 'Khẩn cấp',
  IN_USE: 'Đang sử dụng',
  AVAILABLE: 'Sẵn sàng',
  MAINTENANCE: 'Đang bảo trì',
  CALIBRATING: 'Đang hiệu chuẩn',
  BROKEN: 'Hỏng',
  LIQUIDATED: 'Đã thanh lý',
  ON_LEAVE: 'Đang nghỉ'
};

export function exportValue(value: string): string {
  return VALUES[value] || viLabel(value);
}
