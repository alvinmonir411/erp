import { apiRequest } from './client';

export interface BusinessOverviewRow {
  id: number | string;
  [key: string]: unknown;
}

export interface BusinessOverviewResponse {
  inventory: {
    totalStockQty: number;
    totalStockValue: number;
    currentStockWorth: number;
    lowStockCount: number;
    outOfStockCount: number;
    negativeStockCount: number;
    list: Array<{
      id: number;
      name: string;
      sku: string;
      companyName: string;
      currentStock: number;
      buyPrice: number;
      salePrice: number;
      stockValueCost: number;
      stockValueMarket: number;
    }>;
  };
  sales: { totalSalesAmount: number; totalOrders: number; list: BusinessOverviewRow[] };
  companyProfits: {
    totalGrossProfit: number;
    totalNetProfit: number;
    totalProductNetProfit: number;
    totalOperatingExpenses: number;
    totalSalesAmount: number;
    totalCostAmount: number;
    overallProfitMarginPct: number;
    topCompany: Record<string, unknown> | null;
    list: BusinessOverviewRow[];
  };
  collections: {
    totalCollectedCash: number;
    batchNetCashDeposited: number;
    approvedDueCollections: number;
    pendingCollection: number;
    collectionEfficiencyPct: number;
    list: BusinessOverviewRow[];
  };
  expenses: {
    totalExpenses: number;
    vanRent: number;
    salary: number;
    fuel: number;
    food: number;
    otherExpenses: number;
    breakdownByRoute: Array<{ name: string; amount: number }>;
    breakdownByPerson: Array<{ name: string; amount: number }>;
    list: BusinessOverviewRow[];
  };
  freeItems: { totalQty: number; totalCost: number; list: BusinessOverviewRow[] };
  damage: { totalQty: number; totalLossValue: number; list: BusinessOverviewRow[] };
  businessHealth: {
    netBusinessWorth: number;
    netBusinessAsset: number;
    operationalLeakage: number;
    leakagePct: number;
    status: 'HEALTHY' | 'ATTENTION_NEEDED' | 'HIGH_RISK' | 'CRITICAL';
    label: string;
    badgeColor: string;
  };
  insights: Array<{ type: string; title: string; description: string }>;
  charts: {
    expenseTrend: Array<{ date: string; total: number; vanRent: number; salary: number; fuel: number; food: number; other: number }>;
    expenseCategoryPie: Array<{ category: string; amount: number; percentage: number }>;
    operationalLeakageBreakdown: Array<{ name: string; amount: number }>;
    routeWiseExpense: Array<{ name: string; amount: number }>;
    deliveryPersonExpense: Array<{ name: string; amount: number }>;
    companyProfitBreakdown: Array<Record<string, unknown>>;
  };
  filters: { preset: string; startDate?: string; endDate?: string };
}

export interface BusinessOverviewParams {
  datePreset?: string;
  startDate?: string;
  endDate?: string;
  routeId?: string | number;
  deliveryManId?: string;
  companyId?: string | number;
  productId?: string | number;
}

export async function getBusinessOverview(params: BusinessOverviewParams = {}) {
  return apiRequest<BusinessOverviewResponse>('analytics/business-overview', {
    query: params as Record<string, any>,
  });
}
