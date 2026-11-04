export interface ProjectBomLine {
  id: string;
  itemCode: string;
  description: string;
  unit: string;
  quantity: number;
  unitCost: number | null;
  costSource: 'CATALOG' | 'MANUAL' | 'MISSING';
}

export function catalogUnitCost(
  itemCode: string,
  policies: Array<{ productCode: string; costPrice?: number | null }>
): number | null {
  const match = policies.find((policy) => policy.productCode === itemCode);
  if (!match || match.costPrice == null || !Number.isFinite(match.costPrice) || match.costPrice <= 0) return null;
  return match.costPrice;
}

export function bomLinesFromContractItems(
  items: Array<{ id?: string; itemCode: string; description?: string; unit?: string; quantity?: number }>,
  policies: Array<{ productCode: string; costPrice?: number | null }>
): ProjectBomLine[] {
  return items.map((item, index) => {
    const catalog = catalogUnitCost(item.itemCode, policies);
    return {
      id: item.id || `bom-${index}`,
      itemCode: item.itemCode,
      description: item.description || item.itemCode,
      unit: item.unit || 'Bộ',
      quantity: Number(item.quantity),
      unitCost: catalog,
      costSource: catalog == null ? 'MISSING' : 'CATALOG'
    };
  });
}

export function bomLineIssues(lines: ProjectBomLine[]): string | null {
  if (!lines.length) return 'BOM chưa có dòng linh kiện.';
  for (const line of lines) {
    if (!Number.isFinite(line.quantity) || line.quantity <= 0) {
      return `Số lượng BOM của ${line.itemCode || 'dòng'} phải lớn hơn 0.`;
    }
    if (line.unitCost != null && (!Number.isFinite(line.unitCost) || line.unitCost < 0)) {
      return `Đơn giá BOM của ${line.itemCode || 'dòng'} không được âm.`;
    }
  }
  return null;
}

export function bomIsComplete(lines: ProjectBomLine[]): boolean {
  return (
    bomLineIssues(lines) == null &&
    lines.every((line) => line.unitCost != null && line.unitCost > 0)
  );
}

export function bomTotal(lines: ProjectBomLine[]): number {
  return lines.reduce((sum, line) => {
    const qty = Number.isFinite(line.quantity) && line.quantity > 0 ? line.quantity : 0;
    const cost = line.unitCost != null && line.unitCost > 0 ? line.unitCost : 0;
    return sum + cost * qty;
  }, 0);
}
