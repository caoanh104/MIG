/**
 * Số tiền của thẻ dự án KD07. Hàm thuần.
 * Giá trị hợp đồng và tiền đã thu lấy từ hợp đồng đang có (phụ lục, phiếu thu cập nhật ở đó), không lấy bản chép
 * lúc lập dự án. Lợi nhuận tính trên doanh thu chưa thuế GTGT, như bảng lãi lỗ theo đơn.
 */
import { revenueShareOfReceipts } from './orderFulfillment';
import type { ProjectFinancialsLike } from './orderProfit';

type ContractMoney = { value?: number; paidAmount?: number; subtotalValue?: number; taxAmount?: number } | null | undefined;

const EMPTY: ProjectFinancialsLike = {
  contractValue: 0,
  collectedAmount: 0,
  hardwareBomCost: 0,
  softwareCloudCost: 0,
  deploymentLaborCost: 0,
  commissionAndBonusCost: 0,
  warrantyReserveCost: 0
};

/** Bộ số minh họa từng được điền sẵn khi mở bảng chi phí của dự án chưa có số. */
function isSampleFigures(fin: Partial<ProjectFinancialsLike>): boolean {
  return fin.contractValue === 1850000000 && fin.hardwareBomCost === 1020000000;
}

export function projectFinancials(stored: Partial<ProjectFinancialsLike> | null | undefined, contract: ContractMoney): ProjectFinancialsLike {
  const own = stored && !isSampleFigures(stored) ? { ...EMPTY, ...stored } : EMPTY;
  if (!contract) return own;
  return { ...own, contractValue: Number(contract.value) || 0, collectedAmount: Number(contract.paidAmount) || 0 };
}

/** Doanh thu chưa thuế GTGT của dự án. Hợp đồng không tách thuế thì giữ nguyên giá trị. */
export function projectNetRevenue(fin: Pick<ProjectFinancialsLike, 'contractValue'>, contract: ContractMoney): number {
  return Math.round(fin.contractValue * revenueShareOfReceipts(contract));
}

/** Điểm KPI trung bình của các dự án có nhiệm vụ. null khi chưa dự án nào có nhiệm vụ. */
export function averageTaskScore(projects: ReadonlyArray<{ contractTasks?: ReadonlyArray<{ kpiScorePercent?: number }> }>): number | null {
  const scores = projects
    .filter((project) => (project.contractTasks || []).length > 0)
    .map((project) => {
      const tasks = project.contractTasks || [];
      return tasks.reduce((sum, task) => sum + (task.kpiScorePercent || 0), 0) / tasks.length;
    });
  return scores.length ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length) : null;
}
