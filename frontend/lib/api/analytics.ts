import { apiRequest } from './client';

export interface BusinessOverviewParams {
  datePreset?: string;
  startDate?: string;
  endDate?: string;
  routeId?: string | number;
  deliveryManId?: string;
  companyId?: string | number;
  productId?: string | number;
}

export interface BusinessOverviewPnL {
  grossOrderValue: number;
  returnedAndCancelledValue: number;
  netRealizedSales: number;
  itemlessSettledSales: number;
  cogs: number;
  grossProfit: number;
  grossMarginPct: number;
  freeItemsCost: number;
  freeItemsRetailValue: number;
  damageLossCost: number;
  damageLossRetailValue: number;
  productNetProfit: number;
  operationalExpenses: number;
  trueNetProfit: number;
  afterFreeNetProfit: number;
  netProfitMarginPct: number;
}

export interface BusinessOverviewCompanyProduct {
  productId: number;
  productName: string;
  sku: string;
  unit: string;
  buyPrice: number;
  salePrice: number;
  soldQty: number;
  revenue: number;
  cost: number;
  profit: number;
  profitMarginPct: number;
}

export interface BusinessOverviewCompanyProfit {
  companyId: number;
  companyName: string;
  totalOrders: number;
  totalSoldQty: number;
  totalSalesAmount: number;
  totalCostAmount: number;
  grossProfit: number;
  profitMarginPct: number;
  freeItemLoss: number;
  damageLoss: number;
  netProfit: number;
  topProducts: BusinessOverviewCompanyProduct[];
}

export interface BusinessOverviewDailyTrend {
  date: string;
  sales: number;
  grossProfit: number;
  expenses: number;
  netProfit: number;
}

export interface BusinessOverviewResponse {
  inventory: {
    totalStockQty: number;
    totalStockValue: number;
    currentStockWorth: number;
    lowStockCount: number;
    outOfStockCount: number;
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
  sales: {
    totalSalesAmount: number;
    grossOrderValue: number;
    returnedAndCancelledOrderValue: number;
    totalOrders: number;
    pendingOrdersCount: number;
    pendingOrderValue: number;
    list: Array<{
      id: number;
      orderNo: string;
      date: string;
      shopName: string;
      routeName: string;
      totalAmount: number;
      payableAmount: number;
      collectedAmount: number;
      dueAmount: number;
      status: string;
    }>;
  };
  companyProfits: {
    totalGrossProfit: number;
    totalProductNetProfit: number;
    totalNetProfit: number;
    afterFreeNetProfit: number;
    totalSalesAmount: number;
    totalCostAmount: number;
    overallProfitMarginPct: number;
    netProfitMarginPct: number;
    topCompany: BusinessOverviewCompanyProfit | null;
    list: BusinessOverviewCompanyProfit[];
  };
  pnl: BusinessOverviewPnL;
  collections: {
    totalCollectedCash: number;
    salesCashCollected: number;
    oldDueCollected: number;
    totalBatchCashDeposited: number;
    periodDueGenerated: number;
    pendingCollection: number;
    collectionEfficiencyPct: number;
    list: Array<{
      id: string;
      date: string;
      reference: string;
      shopName: string;
      routeName: string;
      collector: string;
      type: string;
      amount: number;
      note: string;
    }>;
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
    list: Array<{
      id: string;
      date: string;
      batchNo: string;
      route: string;
      deliveryPerson: string;
      category: string;
      name: string;
      amount: number;
      note: string;
    }>;
  };
  freeItems: {
    totalQty: number;
    totalCost: number;
    totalRetailValue: number;
    list: Array<{
      id: number;
      date: string;
      productName: string;
      shopName: string;
      routeName: string;
      freeQuantity: number;
      unitPrice: number;
      salePrice: number;
      totalValue: number;
      retailValue: number;
    }>;
  };
  damage: {
    totalQty: number;
    totalLossValue: number;
    totalRetailValue: number;
    list: Array<{
      id: number;
      date: string;
      productName: string;
      routeName: string;
      shopName: string;
      quantity: number;
      unitPrice: number;
      salePrice: number;
      lossValue: number;
      retailValue: number;
      reason: string;
    }>;
  };
  businessHealth: {
    netBusinessWorth: number;
    netBusinessAsset: number;
    marketReceivables: number;
    supplierPayable: number;
    operationalLeakage: number;
    leakagePct: number;
    profitConsumedPct: number;
    status: 'HEALTHY' | 'ATTENTION_NEEDED' | 'HIGH_RISK' | 'CRITICAL';
    label: string;
    badgeColor: string;
  };
  insights: Array<{
    type: 'success' | 'warning' | 'danger' | 'info';
    title: string;
    description: string;
  }>;
  charts: {
    expenseTrend: Array<{
      date: string;
      total: number;
      vanRent: number;
      salary: number;
      fuel: number;
      food: number;
      other: number;
    }>;
    dailyTrend: BusinessOverviewDailyTrend[];
    expenseCategoryPie: Array<{
      category: string;
      amount: number;
      percentage: number;
    }>;
    operationalLeakageBreakdown: Array<{ name: string; amount: number }>;
    routeWiseExpense: Array<{ name: string; amount: number }>;
    deliveryPersonExpense: Array<{ name: string; amount: number }>;
    companyProfitBreakdown: Array<{
      companyName: string;
      sales: number;
      cost: number;
      grossProfit: number;
      netProfit: number;
      marginPct: number;
    }>;
  };
  filters: {
    preset: string;
    startDate?: string;
    endDate?: string;
  };
}

export async function getBusinessOverview(
  params: BusinessOverviewParams = {},
): Promise<BusinessOverviewResponse> {
  return apiRequest<BusinessOverviewResponse>('analytics/business-overview', {
    query: params as Record<string, string | number | boolean | undefined | null>,
  });
}
