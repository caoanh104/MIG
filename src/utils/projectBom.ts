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
      quantity: Number(item.quantity) || 0,
      unitCost: catalog,
      costSource: catalog == null ? 'MISSING' : 'CATALOG'
    };
  });
}

export function bomIsComplete(lines: ProjectBomLine[]): boolean {
  return lines.length > 0 && lines.every((line) => line.unitCost != null && line.unitCost > 0);
}

export function bomTotal(lines: ProjectBomLine[]): number {
  return lines.reduce((sum, line) => sum + (line.unitCost || 0) * (line.quantity || 0), 0);
}
