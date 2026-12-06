'use client';

import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { useToast } from '@/components/ui/toast-provider';
import { Pagination } from '@/components/ui/pagination';
import { formatCurrency } from '@/lib/utils/format';
import {
  BusinessOverviewCompanyProfit,
  BusinessOverviewResponse,
  getBusinessOverview,
} from '@/lib/api/analytics';
import { getRoutes } from '@/lib/api/routes';
import { getDeliveryPeople } from '@/lib/api/delivery-ops';
import { getCompanies } from '@/lib/api/companies';
import { getProducts } from '@/lib/api/products';
import {
  TrendingUp,
  Box,
  DollarSign,
  Receipt,
  AlertTriangle,
  PieChart,
  BarChart3,
  Calendar,
  Filter,
  RefreshCw,
  Search,
  Download,
  Printer,
  ShieldCheck,
  ShieldAlert,
  AlertCircle,
  CheckCircle2,
  Truck,
  UserCheck,
  Building2,
  ChevronDown,
  ChevronUp,
  ArrowUpRight,
  ArrowUpDown,
  Activity,
  Zap,
  Coins,
  Award,
  RotateCcw,
  Wallet,
} from 'lucide-react';

type ActiveTab =
  | 'overview'
  | 'companyProfits'
  | 'expenses'
  | 'freeItems'
  | 'damage'
  | 'inventory'
  | 'sales'
  | 'collections';

const PAGE_SIZE = 20;

const DATE_PRESETS = [
  { id: 'today', label: 'Today (আজ)' },
  { id: 'yesterday', label: 'Yesterday (গতকাল)' },
  { id: '7days', label: 'Last 7 Days (৭ দিন)' },
  { id: '30days', label: 'Last 30 Days (৩০ দিন)' },
  { id: 'this_month', label: 'This Month (চলতি মাস)' },
  { id: 'last_month', label: 'Last Month (গত মাস)' },
  { id: 'this_year', label: 'This Year (চলতি বছর)' },
  { id: 'all_time', label: 'All Time (সব সময়ের মোট)' },
  { id: 'custom', label: 'Custom Date (তারিখ)' },
];

type FilterRoute = { id: number | string; name: string };
type FilterDeliveryPerson = { id: number | string; name: string };
type FilterCompany = { id: number | string; name: string };
type FilterProduct = {
  id: number | string;
  name: string;
  sku?: string;
  companyId?: number | string;
};

const EMPTY_INVENTORY: BusinessOverviewResponse['inventory'] = {
  totalStockQty: 0,
  totalStockValue: 0,
  currentStockWorth: 0,
  lowStockCount: 0,
  outOfStockCount: 0,
  list: [],
};

const EMPTY_SALES: BusinessOverviewResponse['sales'] = {
  totalSalesAmount: 0,
  grossOrderValue: 0,
  returnedAndCancelledOrderValue: 0,
  totalOrders: 0,
  pendingOrdersCount: 0,
  pendingOrderValue: 0,
  list: [],
};

const EMPTY_COMPANY_PROFITS: BusinessOverviewResponse['companyProfits'] = {
  totalGrossProfit: 0,
  totalProductNetProfit: 0,
  totalNetProfit: 0,
  afterFreeNetProfit: 0,
  totalSalesAmount: 0,
  totalCostAmount: 0,
  overallProfitMarginPct: 0,
  netProfitMarginPct: 0,
  topCompany: null,
  list: [],
};

const EMPTY_PNL: BusinessOverviewResponse['pnl'] = {
  grossOrderValue: 0,
  returnedAndCancelledValue: 0,
  netRealizedSales: 0,
  itemlessSettledSales: 0,
  cogs: 0,
  grossProfit: 0,
  grossMarginPct: 0,
  freeItemsCost: 0,
  freeItemsRetailValue: 0,
  damageLossCost: 0,
  damageLossRetailValue: 0,
  productNetProfit: 0,
  operationalExpenses: 0,
  trueNetProfit: 0,
  afterFreeNetProfit: 0,
  netProfitMarginPct: 0,
};

const EMPTY_COLLECTIONS: BusinessOverviewResponse['collections'] = {
  totalCollectedCash: 0,
  salesCashCollected: 0,
  oldDueCollected: 0,
  totalBatchCashDeposited: 0,
  periodDueGenerated: 0,
  pendingCollection: 0,
  collectionEfficiencyPct: 0,
  list: [],
};

const EMPTY_EXPENSES: BusinessOverviewResponse['expenses'] = {
  totalExpenses: 0,
  vanRent: 0,
  salary: 0,
  fuel: 0,
  food: 0,
  otherExpenses: 0,
  breakdownByRoute: [],
  breakdownByPerson: [],
  list: [],
};

const EMPTY_FREE_ITEMS: BusinessOverviewResponse['freeItems'] = {
  totalQty: 0,
  totalCost: 0,
  totalRetailValue: 0,
  list: [],
};

const EMPTY_DAMAGE: BusinessOverviewResponse['damage'] = {
  totalQty: 0,
  totalLossValue: 0,
  totalRetailValue: 0,
  list: [],
};

const EMPTY_BUSINESS_HEALTH: BusinessOverviewResponse['businessHealth'] = {
  netBusinessWorth: 0,
  netBusinessAsset: 0,
  marketReceivables: 0,
  supplierPayable: 0,
  operationalLeakage: 0,
  leakagePct: 0,
  profitConsumedPct: 0,
  status: 'HEALTHY',
  label: 'Healthy',
  badgeColor: 'emerald',
};

const EMPTY_CHARTS: BusinessOverviewResponse['charts'] = {
  expenseTrend: [],
  dailyTrend: [],
  expenseCategoryPie: [],
  routeWiseExpense: [],
  deliveryPersonExpense: [],
  operationalLeakageBreakdown: [],
  companyProfitBreakdown: [],
};

export function ExpensesPage() {
  const { error: showErrorToast, success: showSuccessToast } = useToast();
  const [isLoading, setIsLoading] = useState(true);
  const [data, setData] = useState<BusinessOverviewResponse | null>(null);

  // Filter options
  const [routes, setRoutes] = useState<FilterRoute[]>([]);
  const [deliveryPeople, setDeliveryPeople] = useState<FilterDeliveryPerson[]>([]);
  const [companies, setCompanies] = useState<FilterCompany[]>([]);
  const [products, setProducts] = useState<FilterProduct[]>([]);

  // Filter state
  const [datePreset, setDatePreset] = useState<string>('this_month');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [selectedRouteId, setSelectedRouteId] = useState<string>('');
  const [selectedPersonnelId, setSelectedPersonnelId] = useState<string>('');
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>('');
  const [selectedProductId, setSelectedProductId] = useState<string>('');

  // Table & tab state
  const [tableSearch, setTableSearch] = useState<string>('');
  const [expandedCompanyId, setExpandedCompanyId] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [sortField, setSortField] = useState<string>('');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [currentPage, setCurrentPage] = useState<number>(1);

  useEffect(() => {
    const fetchFilterOptions = async () => {
      try {
        const [rList, pList, cList, prodRes] = await Promise.all([
          getRoutes(),
          getDeliveryPeople(),
          getCompanies(),
          getProducts({ limit: 500, isActive: true }).catch(() => []),
        ]);
        setRoutes(Array.isArray(rList) ? rList : []);
        setDeliveryPeople(Array.isArray(pList) ? pList : []);
        setCompanies(Array.isArray(cList) ? cList : []);
        setProducts(
          Array.isArray(prodRes) ? prodRes : prodRes?.items || [],
        );
      } catch {
        // Ignore filter dropdown preload failures
      }
    };
    void fetchFilterOptions();
  }, []);

  const visibleProducts = useMemo(() => {
    if (!selectedCompanyId) return products;
    const cid = Number(selectedCompanyId);
    return products.filter((p) => Number(p.companyId) === cid);
  }, [products, selectedCompanyId]);

  const fetchOverviewData = useCallback(async () => {
    if (datePreset === 'custom' && (!startDate || !endDate)) {
      return;
    }
    try {
      setIsLoading(true);
      const queryParams: Record<string, string> = {
        datePreset,
      };
      if (datePreset === 'custom') {
        queryParams.startDate = startDate;
        queryParams.endDate = endDate;
      }
      if (selectedRouteId) queryParams.routeId = selectedRouteId;
      if (selectedPersonnelId) queryParams.deliveryManId = selectedPersonnelId;
      if (selectedCompanyId) queryParams.companyId = selectedCompanyId;
      if (selectedProductId) queryParams.productId = selectedProductId;

      const res = await getBusinessOverview(queryParams);
      setData(res);
    } catch (e: unknown) {
      const msg =
        e instanceof Error ? e.message : 'Failed to load business analytics';
      showErrorToast(msg);
    } finally {
      setIsLoading(false);
    }
  }, [
    datePreset,
    startDate,
    endDate,
    selectedRouteId,
    selectedPersonnelId,
    selectedCompanyId,
    selectedProductId,
    showErrorToast,
  ]);

  useEffect(() => {
    void fetchOverviewData();
  }, [fetchOverviewData]);

  // Reset pagination when tab/search/sort/filters/data change
  useEffect(() => {
    setCurrentPage(1);
  }, [
    activeTab,
    tableSearch,
    sortField,
    sortOrder,
    datePreset,
    startDate,
    endDate,
    selectedRouteId,
    selectedPersonnelId,
    selectedCompanyId,
    selectedProductId,
    data,
  ]);

  const handleResetFilters = () => {
    setDatePreset('this_month');
    setStartDate('');
    setEndDate('');
    setSelectedRouteId('');
    setSelectedPersonnelId('');
    setSelectedCompanyId('');
    setSelectedProductId('');
    setTableSearch('');
  };

  const hasActiveEntityFilters = Boolean(
    selectedRouteId ||
      selectedPersonnelId ||
      selectedCompanyId ||
      selectedProductId ||
      datePreset !== 'this_month',
  );

  // Safe defaults (stable module-level references for memo hooks)
  const inventory = data?.inventory ?? EMPTY_INVENTORY;
  const sales = data?.sales ?? EMPTY_SALES;
  const companyProfits = data?.companyProfits ?? EMPTY_COMPANY_PROFITS;
  const pnl = data?.pnl ?? EMPTY_PNL;
  const collections = data?.collections ?? EMPTY_COLLECTIONS;
  const expenses = data?.expenses ?? EMPTY_EXPENSES;
  const freeItems = data?.freeItems ?? EMPTY_FREE_ITEMS;
  const damage = data?.damage ?? EMPTY_DAMAGE;
  const businessHealth = data?.businessHealth ?? EMPTY_BUSINESS_HEALTH;
  const insights = data?.insights ?? [];
  const charts = data?.charts ?? EMPTY_CHARTS;

  // Export safely with Blob (avoids '#' truncation in data URIs and handles quotes)
  const exportToCSV = (
    tableName: string,
    rows: Array<Record<string, unknown>>,
  ) => {
    let exportRows = rows;
    if (activeTab === 'overview') {
      exportRows = [
        { LineItem: 'Gross Order Value', Amount: pnl.grossOrderValue },
        {
          LineItem: 'Returned / Adjusted Value',
          Amount: -pnl.returnedAndCancelledValue,
        },
        { LineItem: 'Net Realized Sales', Amount: pnl.netRealizedSales },
        { LineItem: 'Cost of Goods Sold (COGS)', Amount: -pnl.cogs },
        { LineItem: 'Gross Profit', Amount: pnl.grossProfit },
        { LineItem: 'Free Items Cost (Buy Price)', Amount: -pnl.freeItemsCost },
        { LineItem: 'Damage Loss (Buy Price)', Amount: -pnl.damageLossCost },
        { LineItem: 'Product Net Profit', Amount: pnl.productNetProfit },
        {
          LineItem: 'Operational Expenses',
          Amount: -pnl.operationalExpenses,
        },
        { LineItem: 'True Operating Net Profit', Amount: pnl.trueNetProfit },
        { LineItem: 'Sales Cash Collected', Amount: collections.salesCashCollected },
        { LineItem: 'Old Due Recovered', Amount: collections.oldDueCollected },
        { LineItem: 'Inventory Cost Asset (Live)', Amount: inventory.totalStockValue },
        { LineItem: 'Market Receivables / Dues (Live)', Amount: businessHealth.marketReceivables },
        { LineItem: 'Supplier Payables (Live)', Amount: businessHealth.supplierPayable },
        { LineItem: 'Net Business Working Capital (Live)', Amount: businessHealth.netBusinessWorth },
      ];
    }

    if (!exportRows || exportRows.length === 0) {
      showErrorToast('No data available to export');
      return;
    }

    const cleanRows = exportRows.map((r) => {
      const copy: Record<string, unknown> = { ...r };
      delete copy.productBreakdown;
      delete copy.topProducts;
      return copy;
    });

    const escapeCsv = (val: unknown) =>
      `"${String(val ?? '').replace(/"/g, '""')}"`;

    const headers = Object.keys(cleanRows[0]);
    const csvLines = [
      headers.map(escapeCsv).join(','),
      ...cleanRows.map((r) =>
        headers.map((h) => escapeCsv(r[h])).join(','),
      ),
    ];

    const blob = new Blob(['\uFEFF' + csvLines.join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Business_Analytics_${tableName}_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showSuccessToast(`${tableName} exported to CSV successfully`);
  };

  const handlePrint = () => {
    window.print();
  };

  const toggleSort = (field: string) => {
    if (sortField === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortOrder('desc');
    }
  };

  const SortHeader = ({
    field,
    label,
    align = 'left',
  }: {
    field: string;
    label: string;
    align?: 'left' | 'right' | 'center';
  }) => (
    <button
      type="button"
      onClick={() => toggleSort(field)}
      className={`inline-flex items-center gap-1 font-semibold uppercase hover:text-indigo-600 dark:hover:text-indigo-400 transition ${
        align === 'right'
          ? 'justify-end w-full'
          : align === 'center'
            ? 'justify-center w-full'
            : ''
      }`}
    >
      <span>{label}</span>
      <ArrowUpDown
        className={`w-3 h-3 shrink-0 ${
          sortField === field ? 'text-indigo-600' : 'opacity-40'
        }`}
      />
    </button>
  );

  // Filtered & sorted rows for active tab
  const filteredTableData = useMemo(() => {
    let list: Array<Record<string, unknown>> = [];
    if (activeTab === 'companyProfits')
      list = (companyProfits.list || []) as unknown as Array<Record<string, unknown>>;
    else if (activeTab === 'expenses')
      list = (expenses.list || []) as unknown as Array<Record<string, unknown>>;
    else if (activeTab === 'freeItems')
      list = (freeItems.list || []) as unknown as Array<Record<string, unknown>>;
    else if (activeTab === 'damage')
      list = (damage.list || []) as unknown as Array<Record<string, unknown>>;
    else if (activeTab === 'inventory')
      list = (inventory.list || []) as unknown as Array<Record<string, unknown>>;
    else if (activeTab === 'sales')
      list = (sales.list || []) as unknown as Array<Record<string, unknown>>;
    else if (activeTab === 'collections')
      list = (collections.list || []) as unknown as Array<Record<string, unknown>>;

    let filtered = list;
    if (tableSearch.trim()) {
      const q = tableSearch.toLowerCase().trim();
      filtered = list.filter((item) =>
        Object.values(item).some((val) =>
          typeof val === 'object' && val !== null
            ? JSON.stringify(val).toLowerCase().includes(q)
            : String(val ?? '')
                .toLowerCase()
                .includes(q),
        ),
      );
    }

    if (!sortField) return filtered;

    return [...filtered].sort((a, b) => {
      const av = a?.[sortField];
      const bv = b?.[sortField];
      const an = Number(av);
      const bn = Number(bv);
      if (Number.isFinite(an) && Number.isFinite(bn)) {
        return sortOrder === 'asc' ? an - bn : bn - an;
      }
      const as = String(av ?? '').toLowerCase();
      const bs = String(bv ?? '').toLowerCase();
      return sortOrder === 'asc'
        ? as.localeCompare(bs)
        : bs.localeCompare(as);
    });
  }, [
    activeTab,
    tableSearch,
    sortField,
    sortOrder,
    companyProfits,
    expenses,
    freeItems,
    damage,
    inventory,
    sales,
    collections,
  ]);

  const paginatedTableData = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredTableData.slice(start, start + PAGE_SIZE);
  }, [filteredTableData, currentPage]);

  const dailyTrendSlice = useMemo(() => {
    const list = charts.dailyTrend || [];
    return list.slice(-14);
  }, [charts.dailyTrend]);

  const maxDailyChartVal = useMemo(() => {
    return Math.max(
      1,
      ...dailyTrendSlice.map((d) =>
        Math.max(d.sales, d.grossProfit, d.expenses),
      ),
    );
  }, [dailyTrendSlice]);

  const activePeriodLabel =
    DATE_PRESETS.find((d) => d.id === datePreset)?.label ||
    `Custom: ${startDate || 'Start'} to ${endDate || 'End'}`;

  const printDateRange =
    datePreset === 'all_time'
      ? null
      : data?.filters?.startDate && data?.filters?.endDate
        ? `${data.filters.startDate} → ${data.filters.endDate}`
        : datePreset === 'custom' && startDate && endDate
          ? `${startDate} → ${endDate}`
          : null;

  const selectedRouteName = useMemo(
    () => routes.find((r) => String(r.id) === selectedRouteId)?.name,
    [routes, selectedRouteId],
  );
  const selectedPersonnelName = useMemo(
    () =>
      deliveryPeople.find((dp) => String(dp.id) === selectedPersonnelId)?.name,
    [deliveryPeople, selectedPersonnelId],
  );
  const selectedCompanyName = useMemo(
    () => companies.find((c) => String(c.id) === selectedCompanyId)?.name,
    [companies, selectedCompanyId],
  );
  const selectedProductName = useMemo(() => {
    const prod = products.find((p) => String(p.id) === selectedProductId);
    if (!prod) return undefined;
    return prod.sku ? `${prod.name} (${prod.sku})` : prod.name;
  }, [products, selectedProductId]);

  return (
    <div className="space-y-6 pb-12 print:p-0 print:space-y-4">
      {/* Top Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-gray-200 dark:border-gray-800 pb-4">
        <div className="flex items-center gap-3">
          <span className="p-2.5 rounded-xl bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
            <TrendingUp className="w-6 h-6" />
          </span>
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white tracking-tight">
              Business Overview & P&L Analytics
            </h1>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Realized Sales, Profit & Loss Waterfall, Cash Flow & Working Capital Control Center
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={() => void fetchOverviewData()}
            disabled={isLoading}
            className="flex items-center gap-2 px-3 py-2 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-200 rounded-lg shadow-sm hover:bg-gray-50 dark:hover:bg-gray-700 text-sm font-medium transition disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="flex items-center gap-2 px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg shadow-sm text-sm font-medium transition"
          >
            <Printer className="w-4 h-4" />
            <span>Print Report</span>
          </button>
        </div>
      </div>

      {/* FILTER BAR */}
      <div className="bg-white dark:bg-gray-800 rounded-xl p-4 shadow-sm border border-gray-200 dark:border-gray-700 space-y-3 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-gray-700 dark:text-gray-300">
            <Filter className="w-4 h-4 text-indigo-500" />
            <span>Filter Period & Parameters:</span>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full bg-gray-100 dark:bg-gray-900 p-1 rounded-xl">
            {DATE_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setDatePreset(p.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg shrink-0 whitespace-nowrap transition active:scale-95 ${
                  datePreset === p.id
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Active Filter Period Indicator Banner */}
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-indigo-50/70 dark:bg-indigo-950/40 p-2.5 rounded-lg border border-indigo-100 dark:border-indigo-900/50">
          <Calendar className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
          <span>প্রদর্শিত সময়কাল:</span>
          <span className="font-black text-indigo-700 dark:text-indigo-300 bg-white dark:bg-slate-900 px-2.5 py-0.5 rounded shadow-sm border border-indigo-200 dark:border-indigo-800">
            {datePreset === 'custom'
              ? startDate && endDate
                ? `${startDate} থেকে ${endDate}`
                : 'দয়া করে Start ও End তারিখ নির্বাচন করুন'
              : activePeriodLabel}
          </span>
          {data?.filters?.startDate &&
            data?.filters?.endDate &&
            datePreset !== 'all_time' && (
              <span className="text-[11px] text-slate-500 font-normal">
                ({data.filters.startDate} → {data.filters.endDate})
              </span>
            )}
          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-normal ml-auto">
            * Inventory Stock, Market Due ও Supplier Payable বর্তমান Live Snapshot দেখায়
          </span>
        </div>

        {/* Custom date range & entity filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-6 gap-3 pt-2 border-t border-gray-100 dark:border-gray-700/60 items-end">
          {datePreset === 'custom' && (
            <>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">
                  Start Date
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full text-xs px-2.5 py-1.5 border border-gray-300 dark:border-gray-700 rounded-md bg-white dark:bg-gray-900 text-gray-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">
                  End Date
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full text-xs px-2.5 py-1.5 border border-gray-300 dark:border-gray-700 rounded-md bg-white dark:bg-gray-900 text-gray-900 dark:text-white"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">
              Route
            </label>
            <select
              value={selectedRouteId}
              onChange={(e) => setSelectedRouteId(e.target.value)}
              className="w-full text-xs px-2.5 py-1.5 border border-gray-300 dark:border-gray-700 rounded-md bg-white dark:bg-gray-900 text-gray-900 dark:text-white"
            >
              <option value="">All Routes</option>
              {routes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">
              Delivery Person
            </label>
            <select
              value={selectedPersonnelId}
              onChange={(e) => setSelectedPersonnelId(e.target.value)}
              className="w-full text-xs px-2.5 py-1.5 border border-gray-300 dark:border-gray-700 rounded-md bg-white dark:bg-gray-900 text-gray-900 dark:text-white"
            >
              <option value="">All Personnel</option>
              {deliveryPeople.map((dp) => (
                <option key={dp.id} value={dp.id}>
                  {dp.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">
              Company
            </label>
            <select
              value={selectedCompanyId}
              onChange={(e) => {
                setSelectedCompanyId(e.target.value);
                setSelectedProductId('');
              }}
              className="w-full text-xs px-2.5 py-1.5 border border-gray-300 dark:border-gray-700 rounded-md bg-white dark:bg-gray-900 text-gray-900 dark:text-white"
            >
              <option value="">All Companies</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">
              Product
            </label>
            <select
              value={selectedProductId}
              onChange={(e) => setSelectedProductId(e.target.value)}
              className="w-full text-xs px-2.5 py-1.5 border border-gray-300 dark:border-gray-700 rounded-md bg-white dark:bg-gray-900 text-gray-900 dark:text-white"
            >
              <option value="">All Products</option>
              {visibleProducts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} {p.sku ? `(${p.sku})` : ''}
                </option>
              ))}
            </select>
          </div>

          {hasActiveEntityFilters && (
            <div>
              <button
                type="button"
                onClick={handleResetFilters}
                className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Filters</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Print-Only Period & Active Filters Summary Header */}
      <div className="hidden print:block rounded-lg border border-gray-300 bg-gray-50 px-3 py-2 text-xs text-gray-800">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span>
            <span className="font-semibold">Period:</span>{' '}
            <span className="font-bold">{activePeriodLabel}</span>
            {printDateRange && (
              <span className="text-gray-600 ml-1">({printDateRange})</span>
            )}
          </span>
          <span>
            <span className="font-semibold">Route:</span>{' '}
            {selectedRouteName || 'All'}
          </span>
          {selectedPersonnelName && (
            <span>
              <span className="font-semibold">Delivery Person:</span>{' '}
              {selectedPersonnelName}
            </span>
          )}
          <span>
            <span className="font-semibold">Company:</span>{' '}
            {selectedCompanyName || 'All'}
          </span>
          <span>
            <span className="font-semibold">Product:</span>{' '}
            {selectedProductName || 'All'}
          </span>
        </div>
      </div>

      {/* Main Content Wrapper with subtle loading dim on refetch */}
      <div
        className={`space-y-6 transition-opacity duration-200 ${
          isLoading && data ? 'opacity-60 pointer-events-none' : 'opacity-100'
        }`}
      >
        {/* SIMPLE BANGLA SUMMARY STRIP */}
        <div className="rounded-xl border border-indigo-200 dark:border-indigo-900 bg-gradient-to-r from-indigo-50/80 via-white to-emerald-50/70 dark:from-gray-800 dark:via-gray-800 dark:to-gray-800 p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="text-sm font-extrabold text-gray-900 dark:text-white">
              সহজ ভাষায় ব্যবসার হিসাব (এক নজরে)
            </h2>
            <span className="text-[11px] text-gray-500 dark:text-gray-400">
              ফ্রি/স্কিম পণ্য আলাদা রাখা হয়েছে, যেন কোম্পানির অফারে আসল লাভ ভুল করে লস না দেখায়
            </span>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-white/90 dark:bg-gray-900/70 border border-gray-200/70 dark:border-gray-700">
              <div className="text-gray-500 dark:text-gray-400">১. আসল বিক্রি (সেটেলড)</div>
              <div className="text-lg font-extrabold text-gray-900 dark:text-white mt-0.5">
                {formatCurrency(pnl.netRealizedSales)}
              </div>
              <div className="text-[11px] text-gray-500 mt-0.5">
                মোট {sales.totalOrders} টি অর্ডার ডেলিভারি হয়েছে
              </div>
            </div>
            <div className="p-3 rounded-lg bg-white/90 dark:bg-gray-900/70 border border-emerald-200/70 dark:border-emerald-900/60">
              <div className="text-emerald-700 dark:text-emerald-400 font-semibold">২. মোট লাভ (বিক্রি − কেনা দাম)</div>
              <div className="text-lg font-extrabold text-emerald-700 dark:text-emerald-400 mt-0.5">
                {formatCurrency(pnl.grossProfit)}
              </div>
              <div className="text-[11px] text-gray-500 mt-0.5">
                লাভের হার: {pnl.grossMarginPct}% (কেনা দাম {formatCurrency(pnl.cogs)})
              </div>
            </div>
            <div className="p-3 rounded-lg bg-white/90 dark:bg-gray-900/70 border border-purple-200/70 dark:border-purple-900/60">
              <div className="text-purple-700 dark:text-purple-400 font-semibold">৩. মোট খরচ ও ড্যামেজ</div>
              <div className="text-lg font-extrabold text-purple-700 dark:text-purple-400 mt-0.5">
                {formatCurrency(businessHealth.operationalLeakage)}
              </div>
              <div className="text-[11px] text-gray-500 mt-0.5">
                খরচ {formatCurrency(expenses.totalExpenses)} + ড্যামেজ {formatCurrency(damage.totalLossValue)}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-white/90 dark:bg-gray-900/70 border border-teal-200/70 dark:border-teal-900/60">
              <div className="text-teal-700 dark:text-teal-400 font-semibold">৪. হাতে নিট লাভ (লাভ − খরচ)</div>
              <div
                className={`text-lg font-extrabold mt-0.5 ${
                  pnl.trueNetProfit >= 0
                    ? 'text-teal-700 dark:text-teal-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {formatCurrency(pnl.trueNetProfit)}
              </div>
              <div className="text-[11px] text-gray-500 mt-0.5">
                ফ্রি স্কিম দেওয়া হয়েছে: {formatCurrency(freeItems.totalCost)}
              </div>
            </div>
          </div>
        </div>

        {/* TOP 8 EXECUTIVE KPI CARDS */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {/* 1. Total Inventory */}
          <div className="bg-white dark:bg-gray-800 rounded-xl p-5 shadow-sm border border-gray-200 dark:border-gray-700 hover:shadow-md transition">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                  1. গুদামের মাল (Stock)
                </span>
                <div className="mt-0.5">
                  <span className="inline-block text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                    বর্তমান লাইভ স্টক
                  </span>
                </div>
              </div>
              <div className="p-2 rounded-lg bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400">
                <Box className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3">
              <div className="text-2xl font-bold text-gray-900 dark:text-white">
                {formatCurrency(inventory.totalStockValue)}
              </div>
              <div className="flex items-center justify-between mt-1.5 text-xs text-gray-500 dark:text-gray-400">
                <span>মোট পিস: {inventory.totalStockQty.toLocaleString('en-IN')}</span>
                <span className="font-semibold text-blue-600 dark:text-blue-400">
                  বিক্রয়মূল্য: {formatCurrency(inventory.currentStockWorth)}
                </span>
              </div>
            </div>
          </div>

          {/* 2. Net Realized Sales */}
          <div className="bg-white dark:bg-gray-800 rounded-xl p-5 shadow-sm border border-gray-200 dark:border-gray-700 hover:shadow-md transition">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                  2. আসল বিক্রি (Sales)
                </span>
                <div className="mt-0.5">
                  <span className="inline-block text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-300">
                    নির্বাচিত সময়কাল
                  </span>
                </div>
              </div>
              <div className="p-2 rounded-lg bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
                <TrendingUp className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3">
              <div className="text-2xl font-bold text-gray-900 dark:text-white">
                {formatCurrency(pnl.netRealizedSales)}
              </div>
              <div className="flex items-center justify-between mt-1.5 text-xs text-gray-500 dark:text-gray-400">
                <span>সম্পন্ন: {sales.totalOrders} অর্ডার</span>
                <span className="text-amber-600 dark:text-amber-400 font-medium">
                  চলমান/বাকি: {sales.pendingOrdersCount} অর্ডার
                </span>
              </div>
            </div>
          </div>

          {/* 3. Total Gross Profit */}
          <div className="bg-gradient-to-br from-emerald-50/70 via-white to-teal-50/50 dark:from-gray-800 dark:to-gray-800 rounded-xl p-5 shadow-sm border border-emerald-200 dark:border-emerald-800/80 hover:shadow-md transition">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                  3. মোট লাভ (Gross Profit)
                </span>
                <div className="mt-0.5">
                  <span className="inline-block text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
                    বিক্রি − কেনা দাম
                  </span>
                </div>
              </div>
              <div className="p-2 rounded-lg bg-emerald-600 text-white">
                <Coins className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3">
              <div className="text-2xl font-extrabold text-emerald-950 dark:text-emerald-300">
                {formatCurrency(pnl.grossProfit)}
              </div>
              <div className="flex items-center justify-between mt-1.5 text-xs text-emerald-800 dark:text-emerald-400 font-semibold">
                <span>কেনা দাম: {formatCurrency(pnl.cogs)}</span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 font-black">
                  {pnl.grossMarginPct}%
                </span>
              </div>
            </div>
          </div>

          {/* 4. True Operating Net Profit */}
          <div
            className={`rounded-xl p-5 shadow-sm border hover:shadow-md transition ${
              pnl.trueNetProfit >= 0
                ? 'bg-gradient-to-br from-teal-50/70 via-white to-sky-50/50 dark:from-gray-800 dark:to-gray-800 border-teal-200 dark:border-teal-800/80'
                : 'bg-gradient-to-br from-rose-50/70 via-white to-orange-50/40 dark:from-gray-800 dark:to-gray-800 border-rose-200 dark:border-rose-800/80'
            }`}
          >
            <div className="flex items-center justify-between">
              <div>
                <span
                  className={`text-[11px] font-bold uppercase tracking-wider ${
                    pnl.trueNetProfit >= 0
                      ? 'text-teal-800 dark:text-teal-300'
                      : 'text-rose-800 dark:text-rose-300'
                  }`}
                >
                  4. নিট লাভ (Net Profit)
                </span>
                <div className="mt-0.5">
                  <span
                    className={`inline-block text-[10px] font-bold px-1.5 py-0.5 rounded ${
                      pnl.trueNetProfit >= 0
                        ? 'bg-teal-100 dark:bg-teal-950 text-teal-700 dark:text-teal-300'
                        : 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    খরচ ও ড্যামেজ বাদে হাতে লাভ
                  </span>
                </div>
              </div>
              <div
                className={`p-2 rounded-lg text-white ${
                  pnl.trueNetProfit >= 0 ? 'bg-teal-600' : 'bg-rose-600'
                }`}
              >
                <Award className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3">
              <div
                className={`text-2xl font-extrabold ${
                  pnl.trueNetProfit >= 0
                    ? 'text-teal-950 dark:text-teal-300'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {formatCurrency(pnl.trueNetProfit)}
              </div>
              <div className="flex items-center justify-between mt-1.5 text-xs font-medium text-gray-600 dark:text-gray-400">
                <span>ফ্রি বাদে হলে: {formatCurrency(pnl.afterFreeNetProfit)}</span>
                <span className="font-bold">{pnl.netProfitMarginPct}%</span>
              </div>
            </div>
          </div>

          {/* 5. Cash Collection */}
          <div className="bg-white dark:bg-gray-800 rounded-xl p-5 shadow-sm border border-gray-200 dark:border-gray-700 hover:shadow-md transition">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                  5. মোট নগদ আদায় (Cash)
                </span>
                <div className="mt-0.5">
                  <span className="inline-block text-[10px] font-bold px-1.5 py-0.5 rounded bg-teal-50 dark:bg-teal-950 text-teal-600 dark:text-teal-300">
                    আদায়ের হার: {collections.collectionEfficiencyPct}%
                  </span>
                </div>
              </div>
              <div className="p-2 rounded-lg bg-teal-100 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400">
                <DollarSign className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3">
              <div className="text-2xl font-bold text-gray-900 dark:text-white">
                {formatCurrency(collections.totalCollectedCash)}
              </div>
              <div className="flex items-center justify-between mt-1.5 text-xs text-gray-500 dark:text-gray-400">
                <span>পুরোনো বাকি আদায়: {formatCurrency(collections.oldDueCollected)}</span>
                <span className="font-semibold text-amber-600 dark:text-amber-400">
                  মোট বাকি: {formatCurrency(collections.pendingCollection)}
                </span>
              </div>
            </div>
          </div>

          {/* 6. Operational Expenses */}
          <div className="bg-white dark:bg-gray-800 rounded-xl p-5 shadow-sm border border-gray-200 dark:border-gray-700 hover:shadow-md transition">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                  6. গাড়ি, বেতন ও খরচ
                </span>
                <div className="mt-0.5">
                  <span className="inline-block text-[10px] font-bold px-1.5 py-0.5 rounded bg-purple-50 dark:bg-purple-950 text-purple-600 dark:text-purple-300">
                    ব্যাচের পরিচালনা খরচ
                  </span>
                </div>
              </div>
              <div className="p-2 rounded-lg bg-purple-100 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400">
                <Receipt className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3">
              <div className="text-2xl font-bold text-gray-900 dark:text-white">
                {formatCurrency(expenses.totalExpenses)}
              </div>
              <div className="flex items-center justify-between mt-1.5 text-xs text-gray-500 dark:text-gray-400">
                <span>ভ্যান: {formatCurrency(expenses.vanRent)}</span>
                <span>বেতন: {formatCurrency(expenses.salary)}</span>
              </div>
            </div>
          </div>

          {/* 7. Damage & Free Items */}
          <div className="bg-white dark:bg-gray-800 rounded-xl p-5 shadow-sm border border-gray-200 dark:border-gray-700 hover:shadow-md transition">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                  7. ড্যামেজ ও ফ্রি স্কিম
                </span>
                <div className="mt-0.5">
                  <span className="inline-block text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950 text-rose-600 dark:text-rose-300">
                    ড্যামেজ (ক্ষতি) ও ফ্রি পণ্য
                  </span>
                </div>
              </div>
              <div className="p-2 rounded-lg bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400">
                <AlertTriangle className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3">
              <div className="text-2xl font-bold text-rose-600 dark:text-rose-400">
                {formatCurrency(damage.totalLossValue)}
              </div>
              <div className="flex items-center justify-between mt-1.5 text-xs text-gray-500 dark:text-gray-400">
                <span>ড্যামেজ: {damage.totalQty} পিস</span>
                <span className="text-sky-600 dark:text-sky-400 font-semibold">
                  ফ্রি স্কিম: {formatCurrency(freeItems.totalCost)}
                </span>
              </div>
            </div>
          </div>

          {/* 8. Net Business Position / Working Capital */}
          <div className="bg-white dark:bg-gray-800 rounded-xl p-5 shadow-sm border border-indigo-200 dark:border-indigo-900 bg-gradient-to-br from-indigo-50/50 to-white dark:from-gray-800 dark:to-gray-800 hover:shadow-md transition">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                  8. ব্যবসার নিট সম্পদ
                </span>
                <div className="mt-0.5">
                  <span className="inline-block text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">
                    মাল + বাকি − দেনা
                  </span>
                </div>
              </div>
              <div className="p-2 rounded-lg bg-indigo-600 text-white">
                <ShieldCheck className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3">
              <div className="text-2xl font-extrabold text-gray-900 dark:text-white">
                {formatCurrency(businessHealth.netBusinessWorth)}
              </div>
              <div className="flex items-center justify-between mt-1.5 text-xs text-indigo-600 dark:text-indigo-400 font-medium">
                <span>মার্কেট বাকি: {formatCurrency(businessHealth.marketReceivables)}</span>
                <span>দেনা: {formatCurrency(businessHealth.supplierPayable)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* BUSINESS HEALTH & WORKING CAPITAL CARD */}
        <div className="bg-white dark:bg-gray-800 rounded-xl p-6 shadow-sm border border-gray-200 dark:border-gray-700 relative overflow-hidden">
          <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
            <div className="space-y-1.5 max-w-2xl">
              <div className="flex items-center gap-2">
                <span className="p-2 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-600">
                  <Activity className="w-5 h-5" />
                </span>
                <h2 className="text-xl font-bold text-gray-900 dark:text-white">
                  ব্যবসার স্বাস্থ্য ও পুঁজির অবস্থান (Business Health & Capital)
                </h2>
              </div>
              <p className="text-sm text-gray-600 dark:text-gray-300">
                মোট বিক্রির বিপরীতে গাড়ি/বেতন/অন্যান্য খরচ ও ড্যামেজের অনুপাত এবং আপনার বর্তমান গুদামের মাল + মার্কেটে পাওনা − কোম্পানির দেনার হিসাব।
              </p>
            </div>

            {/* Status Badge */}
            <div className="flex flex-wrap items-center gap-4 bg-gray-50 dark:bg-gray-900/80 p-4 rounded-xl border border-gray-200 dark:border-gray-800">
              <div>
                <div className="text-xs text-gray-500 dark:text-gray-400">
                  Business Health Status
                </div>
                <div className="text-lg font-bold flex items-center gap-2 mt-0.5">
                  {businessHealth.status === 'HEALTHY' && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-sm font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                      <CheckCircle2 className="w-4 h-4" /> Healthy (≤ 8% of Sales)
                    </span>
                  )}
                  {businessHealth.status === 'ATTENTION_NEEDED' && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-sm font-semibold bg-yellow-100 text-yellow-800 dark:bg-yellow-950 dark:text-yellow-300">
                      <AlertCircle className="w-4 h-4" /> Attention (8–15% of Sales)
                    </span>
                  )}
                  {businessHealth.status === 'HIGH_RISK' && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-sm font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                      <AlertTriangle className="w-4 h-4" /> High Risk (15–25% of Sales)
                    </span>
                  )}
                  {businessHealth.status === 'CRITICAL' && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-sm font-semibold bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300">
                      <ShieldAlert className="w-4 h-4" /> Critical (Net Loss / 25%+)
                    </span>
                  )}
                </div>
              </div>
              <div className="border-l border-gray-200 dark:border-gray-700 pl-4">
                <div className="text-xs text-gray-500 dark:text-gray-400">
                  Leakage / Sales
                </div>
                <div className="text-2xl font-extrabold text-gray-900 dark:text-white">
                  {businessHealth.leakagePct}%
                </div>
              </div>
              <div className="border-l border-gray-200 dark:border-gray-700 pl-4">
                <div className="text-xs text-gray-500 dark:text-gray-400">
                  Profit Consumed
                </div>
                <div className="text-2xl font-extrabold text-indigo-600 dark:text-indigo-400">
                  {businessHealth.profitConsumedPct}%
                </div>
              </div>
            </div>
          </div>

          {/* Balance Sheet Snapshot Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-6 pt-6 border-t border-gray-100 dark:border-gray-700/60">
            <div className="p-3.5 bg-gray-50 dark:bg-gray-900/60 rounded-lg">
              <div className="text-xs text-gray-500">Inventory Asset (Cost)</div>
              <div className="text-lg font-bold text-gray-900 dark:text-white mt-0.5">
                {formatCurrency(businessHealth.netBusinessAsset)}
              </div>
            </div>
            <div className="p-3.5 bg-gray-50 dark:bg-gray-900/60 rounded-lg">
              <div className="text-xs text-gray-500">Market Receivables (Due)</div>
              <div className="text-lg font-bold text-amber-600 dark:text-amber-400 mt-0.5">
                + {formatCurrency(businessHealth.marketReceivables)}
              </div>
            </div>
            <div className="p-3.5 bg-gray-50 dark:bg-gray-900/60 rounded-lg">
              <div className="text-xs text-gray-500">Supplier Payables</div>
              <div className="text-lg font-bold text-rose-600 dark:text-rose-400 mt-0.5">
                − {formatCurrency(businessHealth.supplierPayable)}
              </div>
            </div>
            <div className="p-3.5 bg-indigo-50/60 dark:bg-indigo-950/30 rounded-lg border border-indigo-100 dark:border-indigo-900">
              <div className="text-xs text-indigo-600 dark:text-indigo-400 font-semibold">
                Net Business Worth
              </div>
              <div className="text-lg font-extrabold text-indigo-700 dark:text-indigo-300 mt-0.5">
                {formatCurrency(businessHealth.netBusinessWorth)}
              </div>
            </div>
          </div>

          {/* Leakage Ratio Progress Bar */}
          <div className="mt-4 space-y-1">
            <div className="flex justify-between text-xs font-semibold text-gray-600 dark:text-gray-400">
              <span>Operational Leakage vs Net Realized Sales Ratio</span>
              <span>{businessHealth.leakagePct}% of Sales</span>
            </div>
            <div className="w-full h-3 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden flex">
              <div
                style={{ width: `${Math.min(100, businessHealth.leakagePct)}%` }}
                className={`h-full transition-all duration-500 ${
                  businessHealth.status === 'CRITICAL'
                    ? 'bg-rose-500'
                    : businessHealth.status === 'HIGH_RISK'
                      ? 'bg-amber-500'
                      : businessHealth.status === 'ATTENTION_NEEDED'
                        ? 'bg-yellow-500'
                        : 'bg-emerald-500'
                }`}
              />
            </div>
          </div>
        </div>

        {/* SMART BUSINESS INSIGHTS */}
        {insights.length > 0 && (
          <div className="bg-white dark:bg-gray-800 rounded-xl p-5 shadow-sm border border-gray-200 dark:border-gray-700 space-y-4">
            <div className="flex items-center gap-2 text-base font-bold text-gray-900 dark:text-white">
              <Zap className="w-5 h-5 text-amber-500" />
              <span>Smart Business Insights & Automated Analysis</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {insights.map((ins, idx) => (
                <div
                  key={idx}
                  className={`p-3.5 rounded-lg border text-xs space-y-1 ${
                    ins.type === 'danger'
                      ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900 text-rose-900 dark:text-rose-200'
                      : ins.type === 'warning'
                        ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900 text-amber-900 dark:text-amber-200'
                        : ins.type === 'success'
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200'
                          : 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-900 text-blue-900 dark:text-blue-200'
                  }`}
                >
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{ins.title}</span>
                  </div>
                  <p className="leading-relaxed opacity-90">{ins.description}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* VISUAL CHARTS & BREAKDOWNS */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Daily Sales vs Gross Profit vs Expense Trend */}
          <div className="bg-white dark:bg-gray-800 rounded-xl p-5 shadow-sm border border-gray-200 dark:border-gray-700 lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <BarChart3 className="w-5 h-5 text-indigo-600" />
                  <span>Daily Sales, Gross Profit & Expenses Trend (দৈনিক বিক্রয়, লাভ ও খরচ)</span>
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Showing up to the last 14 active days in the selected period
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] font-semibold">
                <span className="flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400">
                  <span className="w-2.5 h-2.5 rounded-sm bg-indigo-500 inline-block" /> Sales
                </span>
                <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                  <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" /> Gross Profit
                </span>
                <span className="flex items-center gap-1.5 text-rose-600 dark:text-rose-400">
                  <span className="w-2.5 h-2.5 rounded-sm bg-rose-500 inline-block" /> Expenses
                </span>
              </div>
            </div>

            {dailyTrendSlice.length > 0 ? (
              <div className="overflow-x-auto pb-2">
                <div className="min-w-[540px] h-48 flex items-end gap-2 pt-6 px-2 border-b border-gray-200 dark:border-gray-700">
                  {dailyTrendSlice.map((d) => {
                    const salesH =
                      d.sales > 0
                        ? Math.max(
                            4,
                            Math.round((d.sales / maxDailyChartVal) * 100),
                          )
                        : 0;
                    const profitH = Math.max(
                      d.grossProfit > 0 ? 4 : 0,
                      Math.round((Math.max(0, d.grossProfit) / maxDailyChartVal) * 100),
                    );
                    const expH = Math.max(
                      d.expenses > 0 ? 4 : 0,
                      Math.round((d.expenses / maxDailyChartVal) * 100),
                    );
                    return (
                      <div
                        key={d.date}
                        className="flex-1 flex flex-col items-center gap-1.5 group relative h-full justify-end"
                        title={`${d.date} | Sales: ${formatCurrency(d.sales)} | Gross Profit: ${formatCurrency(d.grossProfit)} | Expenses: ${formatCurrency(d.expenses)}`}
                      >
                        <div className="w-full flex items-end justify-center gap-1 h-36">
                          <div
                            style={{ height: `${salesH}%` }}
                            className="w-2.5 sm:w-3 bg-indigo-500/90 hover:bg-indigo-600 rounded-t transition-all"
                          />
                          <div
                            style={{ height: `${profitH}%` }}
                            className="w-2.5 sm:w-3 bg-emerald-500/90 hover:bg-emerald-600 rounded-t transition-all"
                          />
                          <div
                            style={{ height: `${expH}%` }}
                            className="w-2.5 sm:w-3 bg-rose-500/90 hover:bg-rose-600 rounded-t transition-all"
                          />
                        </div>
                        <span className="text-[10px] font-medium text-gray-500 dark:text-gray-400 whitespace-nowrap">
                          {d.date.slice(5)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="text-center py-8 text-xs text-gray-400">
                No daily sales or expense activity in this period
              </div>
            )}
          </div>

          {/* Company Profit Ranking Card */}
          <div className="bg-white dark:bg-gray-800 rounded-xl p-5 shadow-sm border border-gray-200 dark:border-gray-700 lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <Building2 className="w-5 h-5 text-emerald-600" />
                  <span>Company-Wise Profit & Margin Ranking (কোম্পানি ভিত্তিক লাভ ও মার্জিন)</span>
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Gross profit, sales volume, and product net profit (after free & damage cost) per company
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('companyProfits');
                  setTableSearch('');
                  setSortField('');
                }}
                className="text-xs font-bold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 px-3 py-1.5 rounded-lg flex items-center gap-1 transition hover:bg-indigo-100 print:hidden"
              >
                <span>View All ({companyProfits.list?.length || 0}) Companies</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {(charts.companyProfitBreakdown || []).slice(0, 6).map((c, idx) => {
                const totalGross = Math.max(1, companyProfits.totalGrossProfit);
                const profitShare = Math.round((c.grossProfit / totalGross) * 100);
                return (
                  <div
                    key={idx}
                    className="p-3.5 rounded-xl border border-gray-100 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-900/60 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-xs text-gray-900 dark:text-white line-clamp-1">
                          {c.companyName}
                        </div>
                        <div className="text-[11px] text-gray-500">
                          Sales: {formatCurrency(c.sales)}
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 shrink-0">
                        {c.marginPct}% Margin
                      </span>
                    </div>
                    <div className="flex items-center justify-between pt-1 border-t border-gray-200/60 dark:border-gray-700 text-xs">
                      <span className="text-gray-500 text-[11px]">Gross / Net:</span>
                      <span className="font-black text-emerald-600 dark:text-emerald-400">
                        {formatCurrency(c.grossProfit)}{' '}
                        <span className="text-[11px] text-indigo-600 dark:text-indigo-400">
                          ({formatCurrency(c.netProfit)})
                        </span>
                      </span>
                    </div>
                    <div className="w-full bg-gray-200 dark:bg-gray-700 h-1.5 rounded-full overflow-hidden">
                      <div
                        style={{
                          width: `${Math.min(100, Math.max(0, profitShare))}%`,
                        }}
                        className="bg-emerald-500 h-full rounded-full"
                      />
                    </div>
                  </div>
                );
              })}
              {(!charts.companyProfitBreakdown ||
                charts.companyProfitBreakdown.length === 0) && (
                <div className="text-center py-6 text-xs text-gray-400 col-span-full">
                  No company profit records for this period
                </div>
              )}
            </div>
          </div>

          {/* Expense Category Pie Breakdown */}
          <div className="bg-white dark:bg-gray-800 rounded-xl p-5 shadow-sm border border-gray-200 dark:border-gray-700">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                <PieChart className="w-5 h-5 text-indigo-500" />
                <span>Expense Category Distribution</span>
              </h3>
            </div>
            <div className="space-y-3">
              {(charts.expenseCategoryPie || []).map((cat, i) => (
                <div key={i} className="space-y-1">
                  <div className="flex justify-between text-xs font-semibold text-gray-700 dark:text-gray-300">
                    <span>{cat.category}</span>
                    <span>
                      {formatCurrency(cat.amount)} ({cat.percentage}%)
                    </span>
                  </div>
                  <div className="w-full bg-gray-100 dark:bg-gray-700 h-2.5 rounded-full overflow-hidden">
                    <div
                      style={{ width: `${cat.percentage}%` }}
                      className="bg-indigo-600 h-full rounded-full transition-all"
                    />
                  </div>
                </div>
              ))}
              {(!charts.expenseCategoryPie ||
                charts.expenseCategoryPie.length === 0) && (
                <div className="text-center py-6 text-xs text-gray-400">
                  No expense category data
                </div>
              )}
            </div>
          </div>

          {/* Operational Leakage Breakdown */}
          <div className="bg-white dark:bg-gray-800 rounded-xl p-5 shadow-sm border border-gray-200 dark:border-gray-700">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-rose-500" />
                <span>Operational Leakage Breakdown (Cost Basis)</span>
              </h3>
            </div>
            <div className="space-y-4">
              {(charts.operationalLeakageBreakdown || []).map((item, idx) => {
                const totalL = Math.max(1, businessHealth.operationalLeakage);
                const pct =
                  businessHealth.operationalLeakage > 0
                    ? Math.round((item.amount / totalL) * 100)
                    : 0;
                return (
                  <div key={idx} className="space-y-1">
                    <div className="flex justify-between text-xs font-semibold text-gray-700 dark:text-gray-300">
                      <span>{item.name}</span>
                      <span className="font-bold text-gray-900 dark:text-white">
                        {formatCurrency(item.amount)} ({pct}%)
                      </span>
                    </div>
                    <div className="w-full bg-gray-100 dark:bg-gray-700 h-2.5 rounded-full overflow-hidden">
                      <div
                        style={{ width: `${pct}%` }}
                        className={`h-full rounded-full transition-all ${
                          idx === 0
                            ? 'bg-purple-600'
                            : idx === 1
                              ? 'bg-rose-600'
                              : 'bg-sky-600'
                        }`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Route-Wise Expense */}
          <div className="bg-white dark:bg-gray-800 rounded-xl p-5 shadow-sm border border-gray-200 dark:border-gray-700">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                <Truck className="w-5 h-5 text-teal-500" />
                <span>Route-Wise Expense Ranking</span>
              </h3>
            </div>
            <div className="space-y-3">
              {(charts.routeWiseExpense || []).slice(0, 5).map((r, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between text-xs p-2.5 bg-gray-50 dark:bg-gray-900/60 rounded-lg"
                >
                  <span className="font-medium text-gray-800 dark:text-gray-200">
                    {r.name}
                  </span>
                  <span className="font-bold text-indigo-600 dark:text-indigo-400">
                    {formatCurrency(r.amount)}
                  </span>
                </div>
              ))}
              {(!charts.routeWiseExpense ||
                charts.routeWiseExpense.length === 0) && (
                <div className="text-center py-6 text-xs text-gray-400">
                  No route expense records
                </div>
              )}
            </div>
          </div>

          {/* Delivery Person Expense */}
          <div className="bg-white dark:bg-gray-800 rounded-xl p-5 shadow-sm border border-gray-200 dark:border-gray-700">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-amber-500" />
                <span>Delivery Personnel Expense Ranking</span>
              </h3>
            </div>
            <div className="space-y-3">
              {(charts.deliveryPersonExpense || []).slice(0, 5).map((p, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between text-xs p-2.5 bg-gray-50 dark:bg-gray-900/60 rounded-lg"
                >
                  <span className="font-medium text-gray-800 dark:text-gray-200">
                    {p.name}
                  </span>
                  <span className="font-bold text-amber-600 dark:text-amber-400">
                    {formatCurrency(p.amount)}
                  </span>
                </div>
              ))}
              {(!charts.deliveryPersonExpense ||
                charts.deliveryPersonExpense.length === 0) && (
                <div className="text-center py-6 text-xs text-gray-400">
                  No personnel expense records
                </div>
              )}
            </div>
          </div>
        </div>

        {/* DETAIL TABLES & TABS SECTION */}
        <div className="bg-white dark:bg-gray-800 rounded-xl p-6 shadow-sm border border-gray-200 dark:border-gray-700 space-y-4">
          {/* Navigation Tabs */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-200 dark:border-gray-700 pb-3 print:hidden">
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5 -mx-2 px-2 sm:mx-0 sm:px-0">
              {(
                [
                  { id: 'overview', label: '📊 P&L Overview' },
                  {
                    id: 'companyProfits',
                    label: `🏢 Company Profit (${companyProfits.list?.length || 0})`,
                  },
                  {
                    id: 'sales',
                    label: `💰 Sales (${sales.list?.length || 0})`,
                  },
                  {
                    id: 'collections',
                    label: `💵 Collections (${collections.list?.length || 0})`,
                  },
                  {
                    id: 'expenses',
                    label: `💸 Expenses (${expenses.list?.length || 0})`,
                  },
                  {
                    id: 'freeItems',
                    label: `🎁 Free Items (${freeItems.list?.length || 0})`,
                  },
                  {
                    id: 'damage',
                    label: `⚠️ Damage Loss (${damage.list?.length || 0})`,
                  },
                  {
                    id: 'inventory',
                    label: `📦 Stock Assets (${inventory.list?.length || 0})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id);
                    setTableSearch('');
                    setSortField('');
                  }}
                  className={`px-3 py-2 text-xs font-bold rounded-lg shrink-0 whitespace-nowrap transition active:scale-95 ${
                    activeTab === tab.id
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              {activeTab !== 'overview' && (
                <div className="relative">
                  <Search className="w-4 h-4 text-gray-400 absolute left-2.5 top-2.5" />
                  <input
                    type="text"
                    placeholder="Search table..."
                    value={tableSearch}
                    onChange={(e) => setTableSearch(e.target.value)}
                    className="pl-8 pr-3 py-1.5 border border-gray-300 dark:border-gray-700 rounded-lg text-xs bg-white dark:bg-gray-900 text-gray-900 dark:text-white"
                  />
                </div>
              )}
              <button
                type="button"
                onClick={() => exportToCSV(activeTab, filteredTableData)}
                className="flex items-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg transition shrink-0"
              >
                <Download className="w-3.5 h-3.5" /> Export CSV
              </button>
            </div>
          </div>

          {/* Tab Content */}
          <div className="overflow-x-auto">
            {activeTab === 'overview' && (
              <div className="py-2 grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* P&L Waterfall Statement */}
                <div className="rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
                  <div className="px-4 py-3 bg-gray-50 dark:bg-gray-900/70 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-gray-900 dark:text-white">
                        Profit & Loss Statement (লাভ-ক্ষতির বিবরণী)
                      </h4>
                      <p className="text-[11px] text-gray-500">
                        Complete revenue-to-net-profit waterfall for selected period
                      </p>
                    </div>
                    <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">
                      {pnl.netProfitMarginPct}% Net Margin
                    </span>
                  </div>
                  <div className="divide-y divide-gray-100 dark:divide-gray-700/60 text-xs">
                    <div className="flex justify-between px-4 py-2.5">
                      <span className="text-gray-600 dark:text-gray-300">
                        1. Gross Order Value (অর্ডারকৃত মূল্য)
                      </span>
                      <span className="font-semibold text-gray-900 dark:text-white">
                        {formatCurrency(pnl.grossOrderValue)}
                      </span>
                    </div>
                    <div className="flex justify-between px-4 py-2.5">
                      <span className="text-gray-600 dark:text-gray-300">
                        (−) Returns & Post-Order Adjustments
                      </span>
                      <span className="font-semibold text-amber-600 dark:text-amber-400">
                        − {formatCurrency(pnl.returnedAndCancelledValue)}
                      </span>
                    </div>
                    <div className="flex justify-between px-4 py-2.5 bg-indigo-50/40 dark:bg-indigo-950/20">
                      <span className="font-bold text-gray-900 dark:text-white">
                        = ৩. আসল বিক্রি (ডেলিভারি সম্পন্ন • Itemized Sales)
                      </span>
                      <span className="font-extrabold text-indigo-700 dark:text-indigo-300">
                        {formatCurrency(pnl.netRealizedSales)}
                      </span>
                    </div>
                    {pnl.itemlessSettledSales > 0 && (
                      <div className="flex justify-between px-4 py-2 text-[11px] bg-slate-50/70 dark:bg-slate-900/30">
                        <span className="text-gray-500">
                          (+) ডাইরেক্ট/আইটেম ছাড়া সেটেলড অর্ডার (ক্রয়মূল্য বিহীন)
                        </span>
                        <span className="font-semibold text-gray-700 dark:text-gray-300">
                          {formatCurrency(pnl.itemlessSettledSales)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between px-4 py-2.5">
                      <span className="text-gray-600 dark:text-gray-300">
                        (−) বিক্রি হওয়া পণ্যের কেনা দাম (COGS)
                      </span>
                      <span className="font-semibold text-gray-700 dark:text-gray-300">
                        − {formatCurrency(pnl.cogs)}
                      </span>
                    </div>
                    <div className="flex justify-between px-4 py-2.5 bg-emerald-50/50 dark:bg-emerald-950/20">
                      <span className="font-bold text-emerald-900 dark:text-emerald-300">
                        = মোট লাভ (Gross Profit • {pnl.grossMarginPct}%)
                      </span>
                      <span className="font-extrabold text-emerald-600 dark:text-emerald-400">
                        {formatCurrency(pnl.grossProfit)}
                      </span>
                    </div>
                    <div className="flex justify-between px-4 py-2.5">
                      <span className="text-gray-600 dark:text-gray-300">
                        (−) ড্যামেজ ক্ষতি (ক্রয়মূল্য • বিক্রয়মূল্য:{' '}
                        {formatCurrency(pnl.damageLossRetailValue)})
                      </span>
                      <span className="font-semibold text-rose-600 dark:text-rose-400">
                        − {formatCurrency(pnl.damageLossCost)}
                      </span>
                    </div>
                    <div className="flex justify-between px-4 py-2.5">
                      <span className="text-gray-600 dark:text-gray-300">
                        (−) গাড়ি, বেতন ও পরিচালনা খরচ (Operational Expenses)
                      </span>
                      <span className="font-semibold text-purple-600 dark:text-purple-400">
                        − {formatCurrency(pnl.operationalExpenses)}
                      </span>
                    </div>
                    <div
                      className={`flex justify-between px-4 py-3 ${
                        pnl.trueNetProfit >= 0
                          ? 'bg-teal-50 dark:bg-teal-950/40'
                          : 'bg-rose-50 dark:bg-rose-950/40'
                      }`}
                    >
                      <span className="font-extrabold text-sm text-gray-900 dark:text-white">
                        = ব্যবসার আসল নিট লাভ (Operating Net Profit)
                      </span>
                      <span
                        className={`font-black text-base ${
                          pnl.trueNetProfit >= 0
                            ? 'text-teal-700 dark:text-teal-300'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {formatCurrency(pnl.trueNetProfit)}
                      </span>
                    </div>
                    <div className="flex justify-between px-4 py-2.5 bg-sky-50/40 dark:bg-sky-950/20 text-[11px]">
                      <span className="text-sky-800 dark:text-sky-300">
                        তথ্যসূত্র: ফ্রি/স্কিম পণ্য ({formatCurrency(pnl.freeItemsCost)} ক্রয়মূল্য / {formatCurrency(pnl.freeItemsRetailValue)} বিক্রয়মূল্য) • এটি বাদ দিলে:
                      </span>
                      <span className="font-bold text-sky-900 dark:text-sky-200">
                        {formatCurrency(pnl.afterFreeNetProfit)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Cash Flow & Balance Position Summary */}
                <div className="space-y-4">
                  <div className="rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
                    <div className="px-4 py-3 bg-gray-50 dark:bg-gray-900/70 border-b border-gray-200 dark:border-gray-700 flex items-center gap-2">
                      <Wallet className="w-4 h-4 text-teal-600" />
                      <div>
                        <h4 className="text-sm font-bold text-gray-900 dark:text-white">
                          Cash Flow Reconciliation (নগদ টাকার হিসাব)
                        </h4>
                        <p className="text-[11px] text-gray-500">
                          Selected period cash inflows vs batch expenses & dues
                        </p>
                      </div>
                    </div>
                    <div className="divide-y divide-gray-100 dark:divide-gray-700/60 text-xs">
                      <div className="flex justify-between px-4 py-2.5">
                        <span className="text-gray-600 dark:text-gray-300">
                          Cash Collected from Period Sales
                        </span>
                        <span className="font-bold text-emerald-600 dark:text-emerald-400">
                          {formatCurrency(collections.salesCashCollected)}
                        </span>
                      </div>
                      <div className="flex justify-between px-4 py-2.5">
                        <span className="text-gray-600 dark:text-gray-300">
                          Old Due Recoveries (Batch + Approved Collections)
                        </span>
                        <span className="font-bold text-teal-600 dark:text-teal-400">
                          + {formatCurrency(collections.oldDueCollected)}
                        </span>
                      </div>
                      <div className="flex justify-between px-4 py-2.5 bg-teal-50/40 dark:bg-teal-950/20">
                        <span className="font-bold text-gray-900 dark:text-white">
                          Total Gross Cash Inflow
                        </span>
                        <span className="font-extrabold text-teal-700 dark:text-teal-300">
                          {formatCurrency(collections.totalCollectedCash)}
                        </span>
                      </div>
                      <div className="flex justify-between px-4 py-2.5">
                        <span className="text-gray-600 dark:text-gray-300">
                          New Credit / Due Generated in Period
                        </span>
                        <span className="font-semibold text-amber-600 dark:text-amber-400">
                          {formatCurrency(collections.periodDueGenerated)}
                        </span>
                      </div>
                      <div className="flex justify-between px-4 py-2.5">
                        <span className="text-gray-600 dark:text-gray-300">
                          Net Cash Deposited in Settled Batches (After Batch Expenses)
                        </span>
                        <span className="font-bold text-gray-900 dark:text-white">
                          {formatCurrency(collections.totalBatchCashDeposited)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/40 dark:bg-indigo-950/20 p-4 space-y-2 text-xs">
                    <div className="font-bold text-indigo-900 dark:text-indigo-200 flex items-center justify-between">
                      <span>Live Balance Snapshot (বর্তমান স্থিতি)</span>
                      <span className="text-[10px] px-2 py-0.5 rounded bg-white dark:bg-gray-900 border border-indigo-200 dark:border-indigo-800">
                        Not Date-Filtered
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div className="p-2.5 bg-white dark:bg-gray-900/70 rounded-lg">
                        <div className="text-[11px] text-gray-500">Inventory (Cost)</div>
                        <div className="font-bold text-gray-900 dark:text-white">
                          {formatCurrency(inventory.totalStockValue)}
                        </div>
                      </div>
                      <div className="p-2.5 bg-white dark:bg-gray-900/70 rounded-lg">
                        <div className="text-[11px] text-gray-500">Market Dues</div>
                        <div className="font-bold text-amber-600">
                          {formatCurrency(businessHealth.marketReceivables)}
                        </div>
                      </div>
                      <div className="p-2.5 bg-white dark:bg-gray-900/70 rounded-lg">
                        <div className="text-[11px] text-gray-500">Company Payables</div>
                        <div className="font-bold text-rose-600">
                          {formatCurrency(businessHealth.supplierPayable)}
                        </div>
                      </div>
                      <div className="p-2.5 bg-indigo-600 text-white rounded-lg">
                        <div className="text-[11px] opacity-90">Working Capital</div>
                        <div className="font-extrabold">
                          {formatCurrency(businessHealth.netBusinessWorth)}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'companyProfits' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 p-4 rounded-xl bg-gradient-to-r from-emerald-50/80 via-teal-50/80 to-indigo-50/80 dark:from-gray-900 dark:via-gray-800 dark:to-gray-900 border border-emerald-100 dark:border-gray-700">
                  <div>
                    <div className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">
                      Realized Sales (বিক্রয়)
                    </div>
                    <div className="text-base sm:text-lg font-black text-gray-900 dark:text-white mt-0.5">
                      {formatCurrency(companyProfits.totalSalesAmount)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">
                      COGS (ক্রয় খরচ)
                    </div>
                    <div className="text-base sm:text-lg font-black text-gray-700 dark:text-gray-300 mt-0.5">
                      {formatCurrency(companyProfits.totalCostAmount)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
                      Gross Profit (মোট লাভ)
                    </div>
                    <div className="text-base sm:text-lg font-black text-emerald-600 dark:text-emerald-400 mt-0.5">
                      {formatCurrency(companyProfits.totalGrossProfit)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold text-teal-700 dark:text-teal-400 uppercase tracking-wider">
                      After Free & Damage
                    </div>
                    <div className="text-base sm:text-lg font-black text-teal-600 dark:text-teal-400 mt-0.5">
                      {formatCurrency(companyProfits.totalProductNetProfit)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-400 uppercase tracking-wider">
                      True Operating Net
                    </div>
                    <div className="text-base sm:text-lg font-black text-indigo-600 dark:text-indigo-400 mt-0.5">
                      {formatCurrency(companyProfits.totalNetProfit)} ({companyProfits.netProfitMarginPct}%)
                    </div>
                  </div>
                </div>

                <table className="w-full text-left text-xs text-gray-700 dark:text-gray-300">
                  <thead className="bg-gray-50 dark:bg-gray-900/60 uppercase font-semibold text-gray-500">
                    <tr>
                      <th className="py-2.5 px-3">
                        <SortHeader field="companyName" label="Company Name" />
                      </th>
                      <th className="py-2.5 px-3 text-center">
                        <SortHeader field="totalOrders" label="Orders" align="center" />
                      </th>
                      <th className="py-2.5 px-3 text-right">
                        <SortHeader field="totalSoldQty" label="Sold Units" align="right" />
                      </th>
                      <th className="py-2.5 px-3 text-right">
                        <SortHeader field="totalSalesAmount" label="Sales Revenue" align="right" />
                      </th>
                      <th className="py-2.5 px-3 text-right">
                        <SortHeader field="totalCostAmount" label="Product Cost" align="right" />
                      </th>
                      <th className="py-2.5 px-3 text-right">Free & Damage</th>
                      <th className="py-2.5 px-3 text-right">
                        <SortHeader field="grossProfit" label="Gross Profit" align="right" />
                      </th>
                      <th className="py-2.5 px-3 text-right">
                        <SortHeader field="netProfit" label="Product Net" align="right" />
                      </th>
                      <th className="py-2.5 px-3 text-center">
                        <SortHeader field="profitMarginPct" label="Margin" align="center" />
                      </th>
                      <th className="py-2.5 px-3 text-center">Products</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-gray-700/60">
                    {(paginatedTableData as unknown as BusinessOverviewCompanyProfit[]).map((row, i) => {
                      const isExpanded = expandedCompanyId === row.companyId;
                      return (
                        <Fragment key={row.companyId || i}>
                          <tr className="hover:bg-gray-50 dark:hover:bg-gray-700/40 transition">
                            <td className="py-3 px-3 font-bold text-gray-900 dark:text-white">
                              <div className="flex items-center gap-2">
                                <span className="p-1 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400">
                                  <Building2 className="w-3.5 h-3.5" />
                                </span>
                                <span>{row.companyName}</span>
                              </div>
                            </td>
                            <td className="py-3 px-3 text-center">
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300">
                                {row.totalOrders} ord
                              </span>
                            </td>
                            <td className="py-3 px-3 text-right font-medium">
                              {row.totalSoldQty?.toLocaleString('en-IN')} pcs
                            </td>
                            <td className="py-3 px-3 text-right font-semibold text-gray-900 dark:text-white">
                              {formatCurrency(row.totalSalesAmount)}
                            </td>
                            <td className="py-3 px-3 text-right text-gray-600 dark:text-gray-400">
                              {formatCurrency(row.totalCostAmount)}
                            </td>
                            <td className="py-3 px-3 text-right text-rose-600 dark:text-rose-400 font-medium">
                              {row.freeItemLoss + row.damageLoss > 0 ? (
                                <span>
                                  − {formatCurrency(row.freeItemLoss + row.damageLoss)}
                                </span>
                              ) : (
                                <span className="text-gray-400">৳ 0</span>
                              )}
                            </td>
                            <td className="py-3 px-3 text-right font-black text-emerald-600 dark:text-emerald-400 text-sm">
                              {formatCurrency(row.grossProfit)}
                            </td>
                            <td className="py-3 px-3 text-right font-black text-indigo-700 dark:text-indigo-300 text-sm">
                              {formatCurrency(row.netProfit)}
                            </td>
                            <td className="py-3 px-3 text-center">
                              <span
                                className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-black ${
                                  row.profitMarginPct >= 20
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                    : row.profitMarginPct >= 10
                                      ? 'bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300'
                                      : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                                }`}
                              >
                                {row.profitMarginPct}%
                              </span>
                            </td>
                            <td className="py-3 px-3 text-center">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedCompanyId(isExpanded ? null : row.companyId)
                                }
                                className="px-2.5 py-1 text-[11px] font-bold rounded-lg border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 transition inline-flex items-center gap-1"
                              >
                                <span>{row.topProducts?.length || 0} Items</span>
                                {isExpanded ? (
                                  <ChevronUp className="w-3 h-3" />
                                ) : (
                                  <ChevronDown className="w-3 h-3" />
                                )}
                              </button>
                            </td>
                          </tr>

                          {isExpanded && row.topProducts && row.topProducts.length > 0 && (
                            <tr className="bg-slate-50/90 dark:bg-slate-900/60">
                              <td colSpan={10} className="p-4">
                                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-gray-800 p-3 shadow-inner space-y-2">
                                  <div className="text-xs font-bold text-gray-800 dark:text-gray-200 flex items-center justify-between">
                                    <span>
                                      📦 Product Profit Breakdown for {row.companyName}:
                                    </span>
                                    <span className="text-[11px] text-gray-500 font-normal">
                                      Sorted by highest profit
                                    </span>
                                  </div>
                                  <div className="overflow-x-auto">
                                    <table className="w-full text-left text-xs">
                                      <thead className="bg-gray-50 dark:bg-gray-900/40 text-[10px] uppercase font-bold text-gray-500">
                                        <tr>
                                          <th className="py-2 px-3">Product Name</th>
                                          <th className="py-2 px-3">SKU</th>
                                          <th className="py-2 px-3 text-right">Buy Price</th>
                                          <th className="py-2 px-3 text-right">Sale Price</th>
                                          <th className="py-2 px-3 text-right">Sold Qty</th>
                                          <th className="py-2 px-3 text-right">Total Revenue</th>
                                          <th className="py-2 px-3 text-right">Total Cost</th>
                                          <th className="py-2 px-3 text-right font-bold text-emerald-600">
                                            Total Profit
                                          </th>
                                          <th className="py-2 px-3 text-center">Margin %</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-gray-100 dark:divide-gray-700/40">
                                        {row.topProducts.map((p, pIdx) => (
                                          <tr
                                            key={pIdx}
                                            className="hover:bg-gray-50/60 dark:hover:bg-gray-700/20"
                                          >
                                            <td className="py-2 px-3 font-semibold text-gray-900 dark:text-white">
                                              {p.productName}
                                            </td>
                                            <td className="py-2 px-3 font-mono text-[11px] text-gray-500">
                                              {p.sku || '-'}
                                            </td>
                                            <td className="py-2 px-3 text-right">
                                              {formatCurrency(p.buyPrice)}
                                            </td>
                                            <td className="py-2 px-3 text-right">
                                              {formatCurrency(p.salePrice)}
                                            </td>
                                            <td className="py-2 px-3 text-right font-medium">
                                              {p.soldQty} {p.unit}
                                            </td>
                                            <td className="py-2 px-3 text-right font-semibold">
                                              {formatCurrency(p.revenue)}
                                            </td>
                                            <td className="py-2 px-3 text-right text-gray-600">
                                              {formatCurrency(p.cost)}
                                            </td>
                                            <td className="py-2 px-3 text-right font-black text-emerald-600 dark:text-emerald-400">
                                              {formatCurrency(p.profit)}
                                            </td>
                                            <td className="py-2 px-3 text-center">
                                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                                                {p.profitMarginPct}%
                                              </span>
                                            </td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                    {paginatedTableData.length === 0 && (
                      <tr>
                        <td colSpan={10} className="text-center py-8 text-gray-400">
                          No company profit records found for the selected period.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {activeTab === 'sales' && (
              <table className="w-full text-left text-xs text-gray-700 dark:text-gray-300">
                <thead className="bg-gray-50 dark:bg-gray-900/60 uppercase font-semibold text-gray-500">
                  <tr>
                    <th className="py-2.5 px-3">
                      <SortHeader field="date" label="Date" />
                    </th>
                    <th className="py-2.5 px-3">
                      <SortHeader field="orderNo" label="Order Invoice" />
                    </th>
                    <th className="py-2.5 px-3">
                      <SortHeader field="shopName" label="Shop" />
                    </th>
                    <th className="py-2.5 px-3">
                      <SortHeader field="routeName" label="Route" />
                    </th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">
                      <SortHeader field="totalAmount" label="Ordered" align="right" />
                    </th>
                    <th className="py-2.5 px-3 text-right">
                      <SortHeader field="payableAmount" label="Actual Sold" align="right" />
                    </th>
                    <th className="py-2.5 px-3 text-right">
                      <SortHeader field="collectedAmount" label="Collected" align="right" />
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-700/60">
                  {(paginatedTableData as unknown as BusinessOverviewResponse['sales']['list']).map((row, i) => (
                    <tr key={row.id || i} className="hover:bg-gray-50 dark:hover:bg-gray-700/40">
                      <td className="py-2.5 px-3">{row.date}</td>
                      <td className="py-2.5 px-3 font-semibold text-indigo-600">{row.orderNo}</td>
                      <td className="py-2.5 px-3">{row.shopName}</td>
                      <td className="py-2.5 px-3">{row.routeName}</td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`px-2 py-0.5 text-[10px] font-bold rounded-full ${
                            row.status === 'SETTLED'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right text-gray-500">
                        {formatCurrency(row.totalAmount)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold text-gray-900 dark:text-white">
                        {formatCurrency(row.payableAmount)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold text-emerald-600">
                        {formatCurrency(row.collectedAmount)}
                      </td>
                    </tr>
                  ))}
                  {paginatedTableData.length === 0 && (
                    <tr>
                      <td colSpan={8} className="text-center py-6 text-gray-400">
                        No realized sales records found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}

            {activeTab === 'collections' && (
              <table className="w-full text-left text-xs text-gray-700 dark:text-gray-300">
                <thead className="bg-gray-50 dark:bg-gray-900/60 uppercase font-semibold text-gray-500">
                  <tr>
                    <th className="py-2.5 px-3">
                      <SortHeader field="date" label="Date" />
                    </th>
                    <th className="py-2.5 px-3">
                      <SortHeader field="reference" label="Reference" />
                    </th>
                    <th className="py-2.5 px-3">
                      <SortHeader field="type" label="Type" />
                    </th>
                    <th className="py-2.5 px-3">
                      <SortHeader field="shopName" label="Shop" />
                    </th>
                    <th className="py-2.5 px-3">
                      <SortHeader field="routeName" label="Route" />
                    </th>
                    <th className="py-2.5 px-3">Collector</th>
                    <th className="py-2.5 px-3 text-right">
                      <SortHeader field="amount" label="Amount" align="right" />
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-700/60">
                  {(paginatedTableData as unknown as BusinessOverviewResponse['collections']['list']).map((row, i) => (
                    <tr key={row.id || i} className="hover:bg-gray-50 dark:hover:bg-gray-700/40">
                      <td className="py-2.5 px-3">{row.date}</td>
                      <td className="py-2.5 px-3 font-semibold text-indigo-600">{row.reference}</td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`px-2 py-0.5 text-[10px] font-bold rounded-full ${
                            String(row.type).includes('Due')
                              ? 'bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300'
                              : 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'
                          }`}
                        >
                          {row.type}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">{row.shopName}</td>
                      <td className="py-2.5 px-3">{row.routeName}</td>
                      <td className="py-2.5 px-3">{row.collector}</td>
                      <td className="py-2.5 px-3 text-right font-bold text-emerald-600 dark:text-emerald-400">
                        {formatCurrency(row.amount)}
                      </td>
                    </tr>
                  ))}
                  {paginatedTableData.length === 0 && (
                    <tr>
                      <td colSpan={7} className="text-center py-6 text-gray-400">
                        No cash collection records found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}

            {activeTab === 'expenses' && (
              <table className="w-full text-left text-xs text-gray-700 dark:text-gray-300">
                <thead className="bg-gray-50 dark:bg-gray-900/60 uppercase font-semibold text-gray-500">
                  <tr>
                    <th className="py-2.5 px-3">
                      <SortHeader field="date" label="Date" />
                    </th>
                    <th className="py-2.5 px-3">
                      <SortHeader field="batchNo" label="Batch No" />
                    </th>
                    <th className="py-2.5 px-3">
                      <SortHeader field="category" label="Category" />
                    </th>
                    <th className="py-2.5 px-3">Description</th>
                    <th className="py-2.5 px-3">
                      <SortHeader field="route" label="Route" />
                    </th>
                    <th className="py-2.5 px-3">
                      <SortHeader field="deliveryPerson" label="Delivery Person" />
                    </th>
                    <th className="py-2.5 px-3 text-right">
                      <SortHeader field="amount" label="Amount" align="right" />
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-700/60">
                  {(paginatedTableData as unknown as BusinessOverviewResponse['expenses']['list']).map((row, i) => (
                    <tr key={row.id || i} className="hover:bg-gray-50 dark:hover:bg-gray-700/40">
                      <td className="py-2.5 px-3">{row.date}</td>
                      <td className="py-2.5 px-3 font-semibold text-indigo-600">{row.batchNo}</td>
                      <td className="py-2.5 px-3 font-semibold">{row.category}</td>
                      <td className="py-2.5 px-3">{row.name}</td>
                      <td className="py-2.5 px-3">{row.route}</td>
                      <td className="py-2.5 px-3">{row.deliveryPerson}</td>
                      <td className="py-2.5 px-3 text-right font-bold text-gray-900 dark:text-white">
                        {formatCurrency(row.amount)}
                      </td>
                    </tr>
                  ))}
                  {paginatedTableData.length === 0 && (
                    <tr>
                      <td colSpan={7} className="text-center py-6 text-gray-400">
                        No expense records found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}

            {activeTab === 'freeItems' && (
              <table className="w-full text-left text-xs text-gray-700 dark:text-gray-300">
                <thead className="bg-gray-50 dark:bg-gray-900/60 uppercase font-semibold text-gray-500">
                  <tr>
                    <th className="py-2.5 px-3">
                      <SortHeader field="date" label="Date" />
                    </th>
                    <th className="py-2.5 px-3">
                      <SortHeader field="productName" label="Product Name" />
                    </th>
                    <th className="py-2.5 px-3">Shop</th>
                    <th className="py-2.5 px-3">Route</th>
                    <th className="py-2.5 px-3 text-right">
                      <SortHeader field="freeQuantity" label="Free Qty" align="right" />
                    </th>
                    <th className="py-2.5 px-3 text-right">Buy Price</th>
                    <th className="py-2.5 px-3 text-right">
                      <SortHeader field="totalValue" label="Cost Loss" align="right" />
                    </th>
                    <th className="py-2.5 px-3 text-right">Retail Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-700/60">
                  {(paginatedTableData as unknown as BusinessOverviewResponse['freeItems']['list']).map((row, i) => (
                    <tr key={row.id || i} className="hover:bg-gray-50 dark:hover:bg-gray-700/40">
                      <td className="py-2.5 px-3">{row.date}</td>
                      <td className="py-2.5 px-3 font-semibold text-gray-900 dark:text-white">
                        {row.productName}
                      </td>
                      <td className="py-2.5 px-3">{row.shopName}</td>
                      <td className="py-2.5 px-3">{row.routeName}</td>
                      <td className="py-2.5 px-3 text-right font-semibold">
                        {row.freeQuantity} pcs
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {formatCurrency(row.unitPrice)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold text-sky-600 dark:text-sky-400">
                        {formatCurrency(row.totalValue)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-gray-500">
                        {formatCurrency(row.retailValue)}
                      </td>
                    </tr>
                  ))}
                  {paginatedTableData.length === 0 && (
                    <tr>
                      <td colSpan={8} className="text-center py-6 text-gray-400">
                        No free item records found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}

            {activeTab === 'damage' && (
              <table className="w-full text-left text-xs text-gray-700 dark:text-gray-300">
                <thead className="bg-gray-50 dark:bg-gray-900/60 uppercase font-semibold text-gray-500">
                  <tr>
                    <th className="py-2.5 px-3">
                      <SortHeader field="date" label="Date" />
                    </th>
                    <th className="py-2.5 px-3">
                      <SortHeader field="productName" label="Product" />
                    </th>
                    <th className="py-2.5 px-3">Route</th>
                    <th className="py-2.5 px-3">Reason / Note</th>
                    <th className="py-2.5 px-3 text-right">
                      <SortHeader field="quantity" label="Damaged Qty" align="right" />
                    </th>
                    <th className="py-2.5 px-3 text-right">Buy Price</th>
                    <th className="py-2.5 px-3 text-right">
                      <SortHeader field="lossValue" label="Cost Loss" align="right" />
                    </th>
                    <th className="py-2.5 px-3 text-right">Retail Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-700/60">
                  {(paginatedTableData as unknown as BusinessOverviewResponse['damage']['list']).map((row, i) => (
                    <tr key={row.id || i} className="hover:bg-gray-50 dark:hover:bg-gray-700/40">
                      <td className="py-2.5 px-3">{row.date}</td>
                      <td className="py-2.5 px-3 font-semibold text-gray-900 dark:text-white">
                        {row.productName}
                      </td>
                      <td className="py-2.5 px-3">{row.routeName}</td>
                      <td className="py-2.5 px-3">{row.reason}</td>
                      <td className="py-2.5 px-3 text-right font-semibold text-rose-600">
                        {row.quantity} pcs
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {formatCurrency(row.unitPrice)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold text-rose-600 dark:text-rose-400">
                        {formatCurrency(row.lossValue)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-gray-500">
                        {formatCurrency(row.retailValue)}
                      </td>
                    </tr>
                  ))}
                  {paginatedTableData.length === 0 && (
                    <tr>
                      <td colSpan={8} className="text-center py-6 text-gray-400">
                        No damage records found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}

            {activeTab === 'inventory' && (
              <table className="w-full text-left text-xs text-gray-700 dark:text-gray-300">
                <thead className="bg-gray-50 dark:bg-gray-900/60 uppercase font-semibold text-gray-500">
                  <tr>
                    <th className="py-2.5 px-3">SKU</th>
                    <th className="py-2.5 px-3">
                      <SortHeader field="name" label="Product Name" />
                    </th>
                    <th className="py-2.5 px-3">
                      <SortHeader field="companyName" label="Company" />
                    </th>
                    <th className="py-2.5 px-3 text-right">
                      <SortHeader field="currentStock" label="Current Stock" align="right" />
                    </th>
                    <th className="py-2.5 px-3 text-right">Buy Price</th>
                    <th className="py-2.5 px-3 text-right">Sale Price</th>
                    <th className="py-2.5 px-3 text-right">
                      <SortHeader field="stockValueCost" label="Stock Cost Asset" align="right" />
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-700/60">
                  {(paginatedTableData as unknown as BusinessOverviewResponse['inventory']['list']).map((row, i) => (
                    <tr key={row.id || i} className="hover:bg-gray-50 dark:hover:bg-gray-700/40">
                      <td className="py-2.5 px-3 font-mono text-gray-500">{row.sku}</td>
                      <td className="py-2.5 px-3 font-semibold text-gray-900 dark:text-white">
                        {row.name}
                      </td>
                      <td className="py-2.5 px-3">{row.companyName}</td>
                      <td className="py-2.5 px-3 text-right font-bold">
                        {row.currentStock} pcs
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {formatCurrency(row.buyPrice)}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {formatCurrency(row.salePrice)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold text-indigo-600 dark:text-indigo-400">
                        {formatCurrency(row.stockValueCost)}
                      </td>
                    </tr>
                  ))}
                  {paginatedTableData.length === 0 && (
                    <tr>
                      <td colSpan={7} className="text-center py-6 text-gray-400">
                        No stock items found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}
          </div>

          {activeTab !== 'overview' && (
            <div className="print:hidden">
              <Pagination
                currentPage={currentPage}
                totalItems={filteredTableData.length}
                pageSize={PAGE_SIZE}
                onPageChange={setCurrentPage}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
