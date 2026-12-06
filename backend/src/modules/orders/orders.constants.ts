export enum DiscountType {
  FIXED = 'FIXED',
  PERCENT = 'PERCENT',
}

export enum OrderStatus {
  DRAFT = 'DRAFT',
  CONFIRMED = 'CONFIRMED',
  ASSIGNED = 'ASSIGNED',
  OUT_FOR_DELIVERY = 'OUT_FOR_DELIVERY',
  PARTIALLY_DELIVERED = 'PARTIALLY_DELIVERED',
  DELIVERED = 'DELIVERED',
  DELIVERY_COMPLETED = 'DELIVERY_COMPLETED',
  RETURNED_PARTIAL = 'RETURNED_PARTIAL',
  CANCELLED = 'CANCELLED',
  MANUAL_DUE = 'MANUAL_DUE',
  PARTIAL_DUE = 'PARTIAL_DUE',
  SETTLED = 'SETTLED',
}

export class ColumnNumericTransformer {
  to(data: number): number {
    return data;
  }
  from(data: string): number {
    return parseFloat(data);
  }
}

export class NullableNumericTransformer {
  to(data: number | null | undefined): number | null {
    return data === null || data === undefined ? null : Number(data);
  }
  from(data: string | null | undefined): number | null {
    if (data === null || data === undefined || data === '') return null;
    const parsed = parseFloat(data);
    return Number.isNaN(parsed) ? null : parsed;
  }
}
