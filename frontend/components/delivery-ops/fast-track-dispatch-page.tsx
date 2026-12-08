'use client';

import { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  Plus,
  Minus,
  Trash2,
  Send,
  CheckCircle,
  Zap,
  Calendar,
  MapPin,
  User,
  Store,
  FileText,
  Sparkles,
  AlertCircle,
  RefreshCw,
  ChevronDown,
  Search,
  X,
  PackageOpen,
  ShoppingCart,
  Truck,
  ShieldCheck,
  Check,
} from 'lucide-react';

import { getCompanies } from '@/lib/api/companies';
import { getRoutes } from '@/lib/api/routes';
import { getShops } from '@/lib/api/shops';
import { getProducts } from '@/lib/api/products';
import { createDispatchBatch } from '@/lib/api/delivery-ops';
import { getDeliveryMen } from '@/lib/api/users';
import { getStockSummary } from '@/lib/api/stock';
import { createOrder } from '@/lib/api/orders';
import { LoadingBlock } from '@/components/ui/loading-block';
import { useToast } from '@/components/ui/toast-provider';
import { formatCurrency, getTodayBDDate } from '@/lib/utils/format';
import type { Company, Route, Shop, Product, User as UserType } from '@/types/api';

interface OrderLine {
  productId: number;
  productName: string;
  quantity: number;
  freeQuantity: number;
  unitPrice: number;
  discountType: 'FIXED' | 'PERCENT';
  discountValue: number;
  lineTotal: number;
  companyId: number;
  companyName: string;
  // Search state
  searchText?: string;
  showResults?: boolean;
}

type FastTrackSnapshot = {
  orderDate: string;
  routeId: number | '';
  shopId: number | '';
  assignedDeliveryManId: string;
  marketArea: string;
  note: string;
  lines: OrderLine[];
  savedAt: string;
};

const FAST_TRACK_DRAFT_KEY = 'fast_track_dispatch_draft_v1';
const FAST_TRACK_LAST_DISPATCH_KEY = 'fast_track_dispatch_last_v1';

interface ProductSearchInputProps {
  line: OrderLine;
  products: Product[];
  stockMap: Record<number, number>;
  placeholder?: string;
  compact?: boolean;
  onSearchChange: (value: string) => void;
  onOpen: () => void;
  onClose: () => void;
  onSelect: (product: Product) => void;
}

/**
 * Product search input with a document.body portal dropdown so table/card overflow rules never clip results.
 */
function ProductSearchInput({
  line,
  products,
  stockMap,
  placeholder = 'Search or select product...',
  compact = true,
  onSearchChange,
  onOpen,
  onClose,
  onSelect,
}: ProductSearchInputProps) {
  const anchorRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!line.showResults) return;

    const syncPosition = () => {
      const anchor = anchorRef.current;
      const menu = menuRef.current;
      if (!anchor || !menu) return;

      const rect = anchor.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        menu.style.display = 'none';
        return;
      }

      menu.style.display = 'block';
      const margin = 12;
      const vv = window.visualViewport;
      const viewportHeight = vv ? vv.height : window.innerHeight;
      const viewportTop = vv ? vv.offsetTop : 0;
      const viewportBottom = viewportTop + viewportHeight;
      const spaceBelow = viewportBottom - rect.bottom - margin;
      const spaceAbove = rect.top - viewportTop - margin;
      const openUpward = spaceBelow < 180 && spaceAbove > spaceBelow;
      const dropdownWidth = Math.min(Math.max(rect.width, 320), window.innerWidth - margin * 2);
      const left = Math.min(Math.max(margin, rect.left), window.innerWidth - dropdownWidth - margin);

      menu.style.left = `${left}px`;
      menu.style.width = `${dropdownWidth}px`;
      if (openUpward) {
        menu.style.top = 'auto';
        menu.style.bottom = `${window.innerHeight - rect.top + 4}px`;
        menu.style.maxHeight = `${Math.min(280, Math.max(140, spaceAbove))}px`;
      } else {
        menu.style.bottom = 'auto';
        menu.style.top = `${rect.bottom + 4}px`;
        menu.style.maxHeight = `${Math.min(280, Math.max(140, spaceBelow))}px`;
      }
    };

    syncPosition();
    window.addEventListener('scroll', syncPosition, true);
    window.addEventListener('resize', syncPosition);
    window.visualViewport?.addEventListener('resize', syncPosition);
    window.visualViewport?.addEventListener('scroll', syncPosition);
    return () => {
      window.removeEventListener('scroll', syncPosition, true);
      window.removeEventListener('resize', syncPosition);
      window.visualViewport?.removeEventListener('resize', syncPosition);
      window.visualViewport?.removeEventListener('scroll', syncPosition);
    };
  }, [line.showResults]);

  const query = (line.searchText || '').toLowerCase();
  const filteredProducts = useMemo(
    () =>
      products.filter(
        (p) =>
          p.name.toLowerCase().includes(query) ||
          p.sku?.toLowerCase().includes(query) ||
          p.company?.name.toLowerCase().includes(query),
      ),
    [products, query],
  );

  const inputText = line.productId ? line.productName : line.searchText || '';

  return (
    <div className="relative product-row-container">
      <div ref={anchorRef} className="relative">
        <Search
          className={`absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none ${
            compact ? 'w-3.5 h-3.5' : 'w-4 h-4'
          }`}
        />
        <input
          type="text"
          placeholder={placeholder}
          className={
            compact
              ? 'w-full rounded-xl border border-slate-200 bg-white pl-8 pr-8 py-2 text-xs font-bold text-slate-800 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition shadow-2xs'
              : 'w-full min-h-[44px] rounded-2xl border border-slate-200 bg-white pl-10 pr-10 py-2.5 text-base sm:text-xs font-bold text-slate-800 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition shadow-2xs'
          }
          value={inputText}
          onChange={(e) => onSearchChange(e.target.value)}
          onFocus={onOpen}
          onClick={onOpen}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              onClose();
            }
          }}
        />
        {inputText && (
          <button
            type="button"
            aria-label="Clear product search"
            onMouseDown={(e) => {
              e.preventDefault();
              onSearchChange('');
            }}
            className={`absolute right-2 top-1/2 -translate-y-1/2 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition ${
              compact ? 'h-6 w-6' : 'h-8 w-8'
            }`}
          >
            <X className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
          </button>
        )}
      </div>

      {line.productId > 0 &&
        (compact ? (
          <div className="flex items-center gap-2 mt-1 px-1">
            <span className="text-[10px] font-black text-indigo-600 uppercase tracking-wider">
              {line.companyName}
            </span>
            <span className="text-[10px] text-slate-400">•</span>
            <span className="text-[10px] font-bold text-slate-500">
              Stock: <strong className="text-emerald-600">{stockMap[line.productId] || 0}</strong>
            </span>
          </div>
        ) : (
          <div className="flex justify-between items-center mt-1.5 px-1">
            <p className="text-[10px] font-black text-indigo-700 uppercase">{line.companyName}</p>
            <p className="text-xs font-black text-slate-900">{formatCurrency(line.unitPrice)}</p>
          </div>
        ))}

      {line.showResults &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: 'fixed',
              zIndex: 9999,
              display: 'none',
            }}
            className="product-row-container overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xl"
          >
            {filteredProducts.length === 0 ? (
              <div className="p-3 text-center text-xs text-slate-400 font-bold">No products found</div>
            ) : (
              filteredProducts.map((p) => {
                const stock = stockMap[p.id] || 0;
                const isOutOfStock = stock <= 0;
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={isOutOfStock}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      if (isOutOfStock) return;
                      onSelect(p);
                    }}
                    className={`flex w-full items-center justify-between rounded-xl px-3.5 py-3 sm:py-2.5 min-h-[48px] sm:min-h-0 text-left text-sm sm:text-xs transition border-b border-slate-50 last:border-0 ${
                      isOutOfStock
                        ? 'opacity-40 cursor-not-allowed bg-slate-50'
                        : 'hover:bg-indigo-50/50 active:bg-indigo-50 cursor-pointer'
                    }`}
                  >
                    <div className="flex-1 pr-2">
                      <div className="font-bold text-slate-900">{p.name}</div>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="text-[10px] font-black uppercase text-slate-400">
                          {p.company?.name}
                        </span>
                        <span
                          className={`text-[9px] font-black px-1.5 py-0.5 rounded-md ${
                            isOutOfStock
                              ? 'bg-rose-50 text-rose-600 border border-rose-200'
                              : stock <= 10
                              ? 'bg-amber-50 text-amber-700 border border-amber-200'
                              : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          }`}
                        >
                          Stock: {stock}
                        </span>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="font-black text-slate-900">{formatCurrency(p.salePrice)}</p>
                    </div>
                  </button>
                );
              })
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}

export function FastTrackDispatchPage() {
  const router = useRouter();
  const { error: showErrorToast, success: showSuccessToast } = useToast();
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  // Master Data
  const [companies, setCompanies] = useState<Company[]>([]);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [shops, setShops] = useState<Shop[]>([]);
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [deliveryMen, setDeliveryMen] = useState<UserType[]>([]);
  const [stockMap, setStockMap] = useState<Record<number, number>>({});

  // Form Header
  const [orderDate, setOrderDate] = useState(() => getTodayBDDate());
  const [routeId, setRouteId] = useState<number | ''>('');
  const [shopId, setShopId] = useState<number | ''>('');
  const [assignedDeliveryManId, setAssignedDeliveryManId] = useState('');
  const [marketArea, setMarketArea] = useState('');
  const [note, setNote] = useState('');

  // Search visibility
  const [showRouteResults, setShowRouteResults] = useState(false);
  const [showShopResults, setShowShopResults] = useState(false);
  const [routeSearch, setRouteSearch] = useState('');
  const [shopSearch, setShopSearch] = useState('');

  // Refs for click outside
  const routeRef = useRef<HTMLDivElement>(null);
  const shopRef = useRef<HTMLDivElement>(null);

  // Lines
  const [lines, setLines] = useState<OrderLine[]>([]);
  const [hasSavedDraft, setHasSavedDraft] = useState(false);
  const [hasPreviousDispatch, setHasPreviousDispatch] = useState(false);
  const isSubmittedRef = useRef(false);

  // Accidental Page Close Protection (ভুলে page close প্রতিরোধ)
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isSubmittedRef.current) return;
      const isDirty = lines.length > 0 || !!routeId || !!shopId || !!note;
      if (isDirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [lines, routeId, shopId, note]);

  // Continuous Auto-save Draft
  useEffect(() => {
    if (isLoading) return;
    const isDirty = lines.length > 0 || !!routeId || !!shopId || !!note;
    if (!isDirty) return;

    const timer = setTimeout(() => {
      if (isSubmittedRef.current) return;
      try {
        const snapshot = buildSnapshot();
        localStorage.setItem(FAST_TRACK_DRAFT_KEY, JSON.stringify(snapshot));
        setHasSavedDraft(true);
      } catch (err) {
        // Silently ignore storage errors in auto-save
      }
    }, 800);

    return () => clearTimeout(timer);
  }, [lines, routeId, shopId, orderDate, assignedDeliveryManId, marketArea, note, isLoading]);

  useEffect(() => {
    async function load() {
      try {
        setIsLoading(true);
        const [c, r, s, p, d] = await Promise.all([
          getCompanies(),
          getRoutes(),
          getShops(),
          getProducts(),
          getDeliveryMen(),
        ]);
        setCompanies(c);
        setRoutes(r);
        setShops(s);
        setAllProducts(p);
        setDeliveryMen(d);

        // Pre-load all stock for all companies
        const stockPromises = c.map((comp) => getStockSummary(comp.id));
        const stockResults = await Promise.all(stockPromises);
        const map: Record<number, number> = {};
        stockResults.forEach((data) => {
          (data.currentStockList || []).forEach((item: any) => {
            map[item.id] = Number(item.currentStock || 0);
          });
        });
        setStockMap(map);
      } catch (e) {
        showErrorToast('Failed to load initial data');
      } finally {
        setIsLoading(false);
      }
    }
    void load();
  }, []);

  useEffect(() => {
    try {
      setHasSavedDraft(Boolean(localStorage.getItem(FAST_TRACK_DRAFT_KEY)));
      setHasPreviousDispatch(Boolean(localStorage.getItem(FAST_TRACK_LAST_DISPATCH_KEY)));
    } catch {
      // The form still works when browser storage is unavailable.
    }
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        routeRef.current?.contains(event.target as Node) ||
        shopRef.current?.contains(event.target as Node)
      ) {
        return;
      }
      const isProductClick = (event.target as HTMLElement).closest('.product-row-container');
      if (isProductClick) return;

      setShowRouteResults(false);
      setShowShopResults(false);
      setLines((prev) => prev.map((l) => ({ ...l, showResults: false })));
    };

    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, []);

  const filteredShops = useMemo(() => {
    if (!routeId) return [];
    return shops.filter((s) => s.routeId === routeId);
  }, [shops, routeId]);

  const calculateLineTotal = (line: OrderLine) => {
    const gross = line.quantity * line.unitPrice;
    let disc = 0;
    if (line.discountType === 'PERCENT') {
      disc = gross * (line.discountValue / 100);
    } else {
      disc = line.discountValue;
    }
    return Math.max(0, gross - disc);
  };

  const addLine = () => {
    setLines([
      ...lines,
      {
        productId: 0,
        productName: '',
        quantity: 1,
        freeQuantity: 0,
        unitPrice: 0,
        discountType: 'FIXED',
        discountValue: 0,
        lineTotal: 0,
        companyId: 0,
        companyName: '',
      },
    ]);
  };

  const removeLine = (index: number) => {
    setLines(lines.filter((_, i) => i !== index));
  };

  const updateLine = (index: number, updates: Partial<OrderLine>) => {
    const newLines = [...lines];
    const line = { ...newLines[index], ...updates };

    if (updates.productId) {
      const prod = allProducts.find((p) => p.id === updates.productId);
      if (prod) {
        line.productName = prod.name;
        line.unitPrice = prod.salePrice;
        line.companyId = prod.companyId;
        line.companyName = prod.company?.name || '';
      }
    }

    // Limit quantity and freeQuantity to available stock
    if (line.productId) {
      const stock = stockMap[line.productId] || 0;

      if (updates.productId) {
        if (line.quantity + line.freeQuantity > stock) {
          if (line.quantity > stock) {
            line.quantity = stock;
            line.freeQuantity = 0;
          } else {
            line.freeQuantity = stock - line.quantity;
          }
        }
      } else {
        const qty = updates.quantity !== undefined ? updates.quantity : line.quantity;
        const free = updates.freeQuantity !== undefined ? updates.freeQuantity : line.freeQuantity;
        if (qty + free > stock) {
          if (updates.quantity !== undefined) {
            line.quantity = Math.max(0, stock - line.freeQuantity);
          } else if (updates.freeQuantity !== undefined) {
            line.freeQuantity = Math.max(0, stock - line.quantity);
          }
        }
      }
    }

    line.lineTotal = calculateLineTotal(line);
    newLines[index] = line;
    setLines(newLines);
  };

  const subtotal = lines.reduce((sum, l) => sum + l.lineTotal, 0);
  const totalQty = lines.reduce((sum, l) => sum + Number(l.quantity), 0);
  const totalFreeQty = lines.reduce((sum, l) => sum + Number(l.freeQuantity), 0);

  const isFormValid = !!orderDate && !!routeId && !!assignedDeliveryManId && lines.length > 0 && lines.every(l => l.productId > 0);
  const mobileMissingStep = !orderDate
    ? 'Select dispatch date'
    : !routeId
    ? 'Select a route'
    : !assignedDeliveryManId
    ? 'Select delivery person'
    : lines.length === 0
    ? 'Add at least 1 product'
    : lines.some((l) => l.productId === 0)
    ? 'Select product for all rows'
    : '';

  const buildSnapshot = (): FastTrackSnapshot => ({
    orderDate,
    routeId,
    shopId,
    assignedDeliveryManId,
    marketArea,
    note,
    lines,
    savedAt: new Date().toISOString(),
  });

  const applySnapshot = (snapshot: FastTrackSnapshot, resetDate = false) => {
    setOrderDate(resetDate ? getTodayBDDate() : snapshot.orderDate || getTodayBDDate());
    setRouteId(snapshot.routeId || '');
    setShopId(snapshot.shopId || '');
    setAssignedDeliveryManId(snapshot.assignedDeliveryManId || '');
    setMarketArea(snapshot.marketArea || '');
    setNote(snapshot.note || '');
    setLines((snapshot.lines || []).map((line) => ({ ...line, showResults: false })));
    const selectedRoute = routes.find((route) => route.id === snapshot.routeId);
    const selectedShop = shops.find((shop) => shop.id === snapshot.shopId);
    setRouteSearch(selectedRoute?.name || '');
    setShopSearch(selectedShop?.name || '');
  };

  const handleSaveDraft = () => {
    try {
      localStorage.setItem(FAST_TRACK_DRAFT_KEY, JSON.stringify(buildSnapshot()));
      setHasSavedDraft(true);
      showSuccessToast('Fast Track draft saved on this device');
    } catch {
      showErrorToast('Could not save the draft in this browser');
    }
  };

  const handleResumeDraft = () => {
    try {
      const rawDraft = localStorage.getItem(FAST_TRACK_DRAFT_KEY);
      if (!rawDraft) return;
      applySnapshot(JSON.parse(rawDraft));
      showSuccessToast('Saved Fast Track draft restored');
    } catch {
      showErrorToast('The saved draft could not be restored');
    }
  };

  const handleDuplicatePrevious = () => {
    try {
      const rawPrevious = localStorage.getItem(FAST_TRACK_LAST_DISPATCH_KEY);
      if (!rawPrevious) return;
      applySnapshot(JSON.parse(rawPrevious), true);
      showSuccessToast('Previous dispatch copied. Please review stock and quantities before confirming.');
    } catch {
      showErrorToast('The previous dispatch could not be restored');
    }
  };

  const handleConfirmAndDispatch = async () => {
    if (!orderDate || !routeId || !assignedDeliveryManId) {
      showErrorToast('Please select dispatch date, route, and delivery person');
      return;
    }

    if (lines.length === 0) {
      showErrorToast('Please add at least one product');
      return;
    }

    if (lines.some((l) => l.productId === 0)) {
      showErrorToast('Please select a valid product for all rows');
      return;
    }

    const insufficientStock = lines.find((l) => {
      const stock = stockMap[l.productId] || 0;
      return Number(l.quantity) + Number(l.freeQuantity) > stock;
    });

    if (insufficientStock) {
      showErrorToast(
        `Insufficient stock for ${insufficientStock.productName}. Available stock: ${
          stockMap[insufficientStock.productId] || 0
        }`,
      );
      return;
    }

    try {
      setIsSaving(true);
      isSubmittedRef.current = true;

      // 1. Create order for all items
      const orderPayload: any = {
        orderDate,
        routeId: Number(routeId),
        shopId: shopId ? Number(shopId) : undefined,
        marketArea: marketArea.trim() || undefined,
        discountType: 'FIXED',
        discountValue: 0,
        note: note.trim() || undefined,
        items: lines.map((l) => ({
          productId: l.productId,
          quantity: Number(l.quantity),
          freeQuantity: Number(l.freeQuantity),
          unitPrice: Number(l.unitPrice),
          discountType: l.discountType,
          discountValue: Number(l.discountValue),
        })),
      };
      const order = await createOrder(orderPayload);

      // 2. Create dispatch batch for this order
      const batchPayload = {
        dispatchDate: orderDate,
        companyId: undefined,
        routeId: Number(routeId),
        assignedDeliveryManId,
        marketArea: marketArea.trim() || undefined,
        note: note.trim() || undefined,
        orderIds: [order.id],
      };

      const batch = await createDispatchBatch(batchPayload);

      try {
        localStorage.setItem(FAST_TRACK_LAST_DISPATCH_KEY, JSON.stringify(buildSnapshot()));
        localStorage.removeItem(FAST_TRACK_DRAFT_KEY);
        setHasPreviousDispatch(true);
        setHasSavedDraft(false);
      } catch {
        // Dispatch completion must not fail just because browser storage is unavailable.
      }

      showSuccessToast('Order and instant delivery challan created successfully!');
      router.push(`/delivery-ops/batches/${batch.id}`);
    } catch (e: any) {
      showErrorToast(e.message || 'Failed to create delivery challan');
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) return <LoadingBlock label="Loading fast-track dispatch form..." />;

  return (
    <div className="space-y-4 sm:space-y-6 pb-40 lg:pb-16 max-w-[1600px] mx-auto">
      {/* Top Header & Breadcrumb */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-slate-200/90 rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 shadow-xs">
        <div className="flex items-center gap-3">
          <Link
            href="/delivery-ops"
            className="h-10 w-10 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center text-slate-600 shadow-xs transition hover:bg-slate-100 hover:text-slate-900 active:scale-95 shrink-0"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-50 border border-cyan-200 text-cyan-700 text-[10px] font-black uppercase tracking-wider">
                <Zap className="h-3 w-3 fill-cyan-500 text-cyan-500" /> Fast-Track
              </span>
            </div>
            <h1 className="mt-0.5 text-base sm:text-xl font-black text-slate-900 tracking-tight truncate">
              Instant Order & Challan
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 pt-2.5 sm:pt-0 border-t sm:border-t-0 border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleSaveDraft}
              className="min-h-[36px] rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-[11px] font-black uppercase tracking-wider text-indigo-700 transition hover:bg-indigo-100 active:scale-95 cursor-pointer"
            >
              Save Draft
            </button>
            {hasSavedDraft && (
              <button
                type="button"
                onClick={handleResumeDraft}
                className="min-h-[36px] rounded-xl border border-cyan-200 bg-cyan-50 px-3 py-1.5 text-[11px] font-black uppercase tracking-wider text-cyan-700 transition hover:bg-cyan-100 active:scale-95 cursor-pointer"
              >
                Resume
              </button>
            )}
            {hasPreviousDispatch && (
              <button
                type="button"
                onClick={handleDuplicatePrevious}
                className="min-h-[36px] rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-700 transition hover:bg-emerald-100 active:scale-95 cursor-pointer"
              >
                Duplicate
              </button>
            )}
          </div>
          <div className="min-h-[36px] bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 flex items-center gap-2 text-xs font-bold text-slate-700">
            <Calendar className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
            <span>{orderDate}</span>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_380px] xl:grid-cols-[1fr_430px]">
        {/* Main Left Section */}
        <div className="space-y-6">
          
          {/* 1. Delivery Setup Card */}
          <div className="rounded-2xl sm:rounded-3xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-xl bg-gradient-to-tr from-cyan-600 to-blue-600 text-white flex items-center justify-center shadow-xs">
                  <Truck className="h-4 w-4" />
                </div>
                <h2 className="text-sm sm:text-base font-black text-slate-900">
                  1. Delivery Setup
                </h2>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {/* Date Input */}
              <div className="space-y-1.5 sm:space-y-1">
                <label className="flex items-center gap-1 text-xs font-bold text-slate-700">
                  <Calendar className="w-3.5 h-3.5 text-cyan-600" />
                  <span>Date</span>
                  <span className="text-rose-500 font-bold">*</span>
                </label>
                <input
                  type="date"
                  value={orderDate}
                  onChange={(e) => setOrderDate(e.target.value)}
                  className="w-full min-h-[44px] sm:min-h-0 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 sm:py-2 text-base sm:text-xs font-bold text-slate-800 focus:bg-white focus:ring-2 focus:ring-cyan-500/20 focus:border-cyan-500 outline-none transition shadow-2xs"
                />
              </div>

              {/* Route Input */}
              <div className="relative space-y-1.5 sm:space-y-1" ref={routeRef}>
                <label className="flex items-center gap-1 text-xs font-bold text-slate-700">
                  <MapPin className="w-3.5 h-3.5 text-cyan-600" />
                  <span>Route</span>
                  <span className="text-rose-500 font-bold">*</span>
                </label>
                <div className="relative">
                  <input
                    type="text"
                    placeholder="Select route..."
                    className={`w-full min-h-[44px] sm:min-h-0 rounded-xl border px-3 py-2.5 sm:py-2 text-base sm:text-xs font-bold focus:ring-2 focus:ring-cyan-500/20 focus:border-cyan-500 outline-none transition shadow-2xs pr-9 ${
                      routeId ? 'border-cyan-300 bg-cyan-50/30 text-cyan-900' : 'border-slate-200 bg-slate-50/70 text-slate-800 focus:bg-white'
                    }`}
                    value={routeSearch}
                    onChange={(e) => {
                      setRouteSearch(e.target.value);
                      setRouteId('');
                      setShowRouteResults(true);
                    }}
                    onFocus={() => setShowRouteResults(true)}
                    onClick={() => setShowRouteResults(true)}
                  />
                  {routeSearch ? (
                    <button
                      type="button"
                      aria-label="Clear route"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setRouteSearch('');
                        setRouteId('');
                        setShopId('');
                        setShopSearch('');
                        setShowRouteResults(true);
                      }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                  )}
                </div>

                {showRouteResults && (
                  <div className="absolute z-50 mt-1 max-h-64 w-full overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xl animate-in fade-in slide-in-from-top-1">
                    {routes.filter((r) => r.name.toLowerCase().includes(routeSearch.toLowerCase())).length === 0 ? (
                      <div className="p-3 text-center text-xs text-slate-400 font-bold">No routes found</div>
                    ) : (
                      routes
                        .filter((r) => r.name.toLowerCase().includes(routeSearch.toLowerCase()))
                        .map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setRouteId(r.id);
                              setRouteSearch(r.name);
                              setShowRouteResults(false);
                              setShopId('');
                              setShopSearch('');
                            }}
                            className={`w-full min-h-[44px] sm:min-h-0 rounded-xl px-3.5 py-3 sm:py-2.5 text-left text-sm sm:text-xs transition flex items-center justify-between font-bold ${
                              routeId === r.id ? 'bg-cyan-50 text-cyan-900' : 'text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <span className="flex items-center gap-2">
                              <MapPin className="w-3.5 h-3.5 text-cyan-600 shrink-0" />
                              <span>{r.name}</span>
                            </span>
                            {routeId === r.id && <Check className="w-4 h-4 text-cyan-600 shrink-0" />}
                          </button>
                        ))
                    )}
                  </div>
                )}
              </div>

              {/* Delivery Personnel Select */}
              <div className="space-y-1.5 sm:space-y-1">
                <label className="flex items-center gap-1 text-xs font-bold text-slate-700">
                  <User className="w-3.5 h-3.5 text-cyan-600" />
                  <span>Delivery Person</span>
                  <span className="text-rose-500 font-bold">*</span>
                </label>
                <div className="relative">
                  <select
                    value={assignedDeliveryManId}
                    onChange={(e) => setAssignedDeliveryManId(e.target.value)}
                    className={`w-full min-h-[44px] sm:min-h-0 rounded-xl border px-3 py-2.5 sm:py-2 pr-8 text-base sm:text-xs font-bold focus:ring-2 focus:ring-cyan-500/20 focus:border-cyan-500 outline-none transition appearance-none cursor-pointer shadow-2xs ${
                      assignedDeliveryManId ? 'border-cyan-300 bg-cyan-50/30 text-cyan-900' : 'border-slate-200 bg-slate-50/70 text-slate-800 focus:bg-white'
                    }`}
                  >
                    <option value="">Select Delivery Person</option>
                    {deliveryMen.map((person) => (
                      <option key={person.id} value={person.id}>
                        {person.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                </div>
              </div>

              {/* Shop Select (Optional) */}
              <div className="relative space-y-1.5 sm:space-y-1" ref={shopRef}>
                <label className="flex items-center gap-1 text-xs font-bold text-slate-700">
                  <Store className="w-3.5 h-3.5 text-cyan-600" />
                  <span>Shop (Optional)</span>
                </label>
                <div className="relative">
                  <input
                    type="text"
                    placeholder={routeId ? 'Search shop...' : 'Select route first'}
                    className={`w-full min-h-[44px] sm:min-h-0 rounded-xl border px-3 py-2.5 sm:py-2 text-base sm:text-xs font-bold focus:ring-2 focus:ring-cyan-500/20 focus:border-cyan-500 outline-none transition shadow-2xs pr-9 ${
                      !routeId
                        ? 'bg-slate-100 cursor-not-allowed text-slate-400 border-slate-200'
                        : shopId
                        ? 'border-cyan-300 bg-cyan-50/30 text-cyan-900'
                        : 'bg-slate-50/70 text-slate-800 border-slate-200 focus:bg-white'
                    }`}
                    value={shopSearch}
                    disabled={!routeId}
                    onChange={(e) => {
                      setShopSearch(e.target.value);
                      setShopId('');
                      setShowShopResults(true);
                    }}
                    onFocus={() => routeId && setShowShopResults(true)}
                    onClick={() => routeId && setShowShopResults(true)}
                  />
                  {routeId && shopSearch ? (
                    <button
                      type="button"
                      aria-label="Clear shop"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setShopSearch('');
                        setShopId('');
                        setShowShopResults(true);
                      }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                  )}
                </div>

                {routeId && showShopResults && (
                  <div className="absolute z-50 mt-1 max-h-64 w-full overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xl animate-in fade-in slide-in-from-top-1">
                    {filteredShops.filter((s) => s.name.toLowerCase().includes(shopSearch.toLowerCase())).length === 0 ? (
                      <div className="p-3 text-center text-xs text-slate-400 font-bold">No shops found</div>
                    ) : (
                      filteredShops
                        .filter((s) => s.name.toLowerCase().includes(shopSearch.toLowerCase()))
                        .map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setShopId(s.id);
                              setShopSearch(s.name);
                              setShowShopResults(false);
                            }}
                            className={`w-full min-h-[44px] sm:min-h-0 rounded-xl px-3.5 py-3 sm:py-2.5 text-left text-sm sm:text-xs transition flex items-center justify-between font-bold ${
                              shopId === s.id ? 'bg-cyan-50 text-cyan-900' : 'text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <span className="flex items-center gap-2">
                              <Store className="w-3.5 h-3.5 text-cyan-600 shrink-0" />
                              <span>{s.name}</span>
                            </span>
                            {shopId === s.id && <Check className="w-4 h-4 text-cyan-600 shrink-0" />}
                          </button>
                        ))
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Market Area & Dispatch Note */}
            <div className="grid gap-3 sm:grid-cols-2 pt-2 border-t border-slate-100">
              <div className="space-y-1.5 sm:space-y-1">
                <label className="flex items-center gap-1 text-xs font-bold text-slate-700">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" />
                  <span>Area / Location</span>
                </label>
                <input
                  value={marketArea}
                  onChange={(e) => setMarketArea(e.target.value)}
                  placeholder="e.g. Chawkbazar..."
                  className="w-full min-h-[44px] sm:min-h-0 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 sm:py-2 text-base sm:text-xs font-bold text-slate-800 focus:bg-white focus:ring-2 focus:ring-cyan-500/20 focus:border-cyan-500 outline-none transition shadow-2xs"
                />
              </div>

              <div className="space-y-1.5 sm:space-y-1">
                <label className="flex items-center gap-1 text-xs font-bold text-slate-700">
                  <FileText className="w-3.5 h-3.5 text-slate-400" />
                  <span>Note (Optional)</span>
                </label>
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Dispatch instructions..."
                  className="w-full min-h-[44px] sm:min-h-0 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 sm:py-2 text-base sm:text-xs font-bold text-slate-800 focus:bg-white focus:ring-2 focus:ring-cyan-500/20 focus:border-cyan-500 outline-none transition shadow-2xs"
                />
              </div>
            </div>
          </div>

          {/* 2. Order Items Card */}
          <div className="rounded-2xl sm:rounded-3xl border border-slate-200 bg-white shadow-xs overflow-hidden">
            <div className="p-3.5 sm:p-5 border-b border-slate-100 flex items-center justify-between gap-3 bg-slate-50/40">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-xl bg-gradient-to-tr from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-xs">
                  <ShoppingCart className="h-4 w-4" />
                </div>
                <h2 className="text-sm sm:text-base font-black text-slate-900">
                  2. Dispatch Items
                </h2>
              </div>

              <button
                type="button"
                onClick={addLine}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-black shadow-md shadow-indigo-600/20 hover:bg-indigo-700 active:scale-95 transition-all self-start sm:self-center cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add Item</span>
              </button>
            </div>

            {/* Desktop Table View */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-[10px] font-black uppercase tracking-wider text-slate-500 border-b border-slate-200/80">
                  <tr>
                    <th className="px-6 py-3.5 min-w-[280px]">Product & Company</th>
                    <th className="px-3 py-3.5 w-24 text-center">Qty</th>
                    <th className="px-3 py-3.5 w-24 text-center">Free</th>
                    <th className="px-3 py-3.5 w-32 text-right">Unit Price (৳)</th>
                    <th className="px-3 py-3.5 w-40 text-center">Discount</th>
                    <th className="px-4 py-3.5 w-36 text-right">Total (৳)</th>
                    <th className="px-4 py-3.5 w-12 text-center">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lines.map((line, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/60 transition-colors">
                      {/* Product Search & Select */}
                      <td className="px-6 py-3 relative">
                        <ProductSearchInput
                          line={line}
                          products={allProducts}
                          stockMap={stockMap}
                          placeholder="Search or select product..."
                          compact
                          onSearchChange={(val) => {
                            setLines((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, searchText: val, showResults: true, productId: 0 }
                                  : { ...item, showResults: false },
                              ),
                            );
                          }}
                          onOpen={() => {
                            setLines((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, showResults: true } : { ...item, showResults: false },
                              ),
                            );
                          }}
                          onClose={() => {
                            setLines((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, showResults: false } : item)),
                            );
                          }}
                          onSelect={(p) => {
                            updateLine(idx, {
                              productId: p.id,
                              productName: p.name,
                              unitPrice: p.salePrice,
                              showResults: false,
                              searchText: p.name,
                              companyId: p.companyId,
                              companyName: p.company?.name || '',
                            });
                          }}
                        />
                      </td>

                      {/* Quantity */}
                      <td className="px-3 py-3 text-center">
                        <input
                          type="number"
                          min="1"
                          value={line.quantity === 0 ? '' : line.quantity}
                          onChange={(e) =>
                            updateLine(idx, {
                              quantity: e.target.value === '' ? 0 : Number(e.target.value),
                            })
                          }
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2 py-2 text-center font-black text-slate-800 outline-none focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 shadow-2xs"
                        />
                      </td>

                      {/* Free Quantity */}
                      <td className="px-3 py-3 text-center">
                        <input
                          type="number"
                          min="0"
                          value={line.freeQuantity === 0 ? '' : line.freeQuantity}
                          onChange={(e) =>
                            updateLine(idx, {
                              freeQuantity: e.target.value === '' ? 0 : Number(e.target.value),
                            })
                          }
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2 py-2 text-center font-bold text-emerald-700 outline-none focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 shadow-2xs"
                        />
                      </td>

                      {/* Unit Price */}
                      <td className="px-3 py-3 text-right">
                        <p className="font-bold text-slate-700">{formatCurrency(line.unitPrice)}</p>
                      </td>

                      {/* Discount */}
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min="0"
                            value={line.discountValue === 0 ? '' : line.discountValue}
                            placeholder="0"
                            onChange={(e) =>
                              updateLine(idx, {
                                discountValue: e.target.value === '' ? 0 : Number(e.target.value),
                              })
                            }
                            className="w-20 rounded-xl border border-slate-200 bg-slate-50 px-2 py-2 text-center font-bold outline-none focus:bg-white focus:ring-2 focus:ring-indigo-500/20"
                          />
                          <select
                            value={line.discountType}
                            onChange={(e) =>
                              updateLine(idx, {
                                discountType: e.target.value as 'FIXED' | 'PERCENT',
                              })
                            }
                            className="rounded-xl bg-slate-100 px-2 py-2 font-black text-xs border border-slate-200 text-slate-700 cursor-pointer"
                          >
                            <option value="FIXED">৳</option>
                            <option value="PERCENT">%</option>
                          </select>
                        </div>
                      </td>

                      {/* Line Total */}
                      <td className="px-4 py-3 text-right font-black text-slate-900 text-sm">
                        {formatCurrency(line.lineTotal)}
                      </td>

                      {/* Delete */}
                      <td className="px-4 py-3 text-center">
                        <button
                          type="button"
                          onClick={() => removeLine(idx)}
                          className="h-8 w-8 rounded-xl bg-rose-50 text-rose-500 hover:bg-rose-500 hover:text-white transition-all flex items-center justify-center cursor-pointer active:scale-90"
                          title="Remove row"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile View */}
            <div className="lg:hidden divide-y divide-slate-100">
              {lines.map((line, idx) => {
                const availableStock = line.productId > 0 ? stockMap[line.productId] || 0 : 0;
                return (
                  <div key={idx} className="p-3.5 sm:p-4 space-y-3.5 bg-white">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-100 text-[11px] font-black text-slate-600 uppercase tracking-wider">
                          Item #{idx + 1}
                        </span>
                        {line.productId > 0 && (
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-lg text-[10px] font-black ${
                              availableStock <= 10
                                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            }`}
                          >
                            Stock: {availableStock}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        aria-label={`Remove item ${idx + 1}`}
                        onClick={() => removeLine(idx)}
                        className="h-9 w-9 flex items-center justify-center rounded-xl bg-rose-50 text-rose-500 hover:bg-rose-100 active:scale-95 transition"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    <ProductSearchInput
                      line={line}
                      products={allProducts}
                      stockMap={stockMap}
                      placeholder="Search product..."
                      compact={false}
                      onSearchChange={(val) => {
                        setLines((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, searchText: val, showResults: true, productId: 0 }
                              : { ...item, showResults: false },
                          ),
                        );
                      }}
                      onOpen={() => {
                        setLines((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, showResults: true } : { ...item, showResults: false },
                          ),
                        );
                      }}
                      onClose={() => {
                        setLines((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, showResults: false } : item)),
                        );
                      }}
                      onSelect={(p) => {
                        updateLine(idx, {
                          productId: p.id,
                          productName: p.name,
                          unitPrice: p.salePrice,
                          showResults: false,
                          searchText: p.name,
                          companyId: p.companyId,
                          companyName: p.company?.name || '',
                        });
                      }}
                    />

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-[11px] font-bold text-slate-600">Quantity (Qty)</label>
                        <div className="mt-1 flex items-center rounded-xl border border-slate-200 bg-slate-50 overflow-hidden">
                          <button
                            type="button"
                            aria-label="Decrease quantity"
                            onClick={() => updateLine(idx, { quantity: Math.max(1, Number(line.quantity || 0) - 1) })}
                            className="h-11 w-10 flex items-center justify-center text-slate-600 hover:bg-slate-200/70 active:bg-slate-200 transition shrink-0"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <input
                            type="number"
                            inputMode="numeric"
                            min="1"
                            value={line.quantity === 0 ? '' : line.quantity}
                            onChange={(e) =>
                              updateLine(idx, {
                                quantity: e.target.value === '' ? 0 : Number(e.target.value),
                              })
                            }
                            className="w-full min-w-0 bg-transparent py-2 text-center font-black text-base sm:text-xs text-slate-900 outline-none"
                          />
                          <button
                            type="button"
                            aria-label="Increase quantity"
                            onClick={() => updateLine(idx, { quantity: Number(line.quantity || 0) + 1 })}
                            className="h-11 w-10 flex items-center justify-center text-indigo-600 hover:bg-indigo-50 active:bg-indigo-100 transition shrink-0"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-emerald-700">Free Qty</label>
                        <div className="mt-1 flex items-center rounded-xl border border-slate-200 bg-slate-50 overflow-hidden">
                          <button
                            type="button"
                            aria-label="Decrease free quantity"
                            onClick={() =>
                              updateLine(idx, { freeQuantity: Math.max(0, Number(line.freeQuantity || 0) - 1) })
                            }
                            className="h-11 w-10 flex items-center justify-center text-slate-600 hover:bg-slate-200/70 active:bg-slate-200 transition shrink-0"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <input
                            type="number"
                            inputMode="numeric"
                            min="0"
                            value={line.freeQuantity === 0 ? '' : line.freeQuantity}
                            placeholder="0"
                            onChange={(e) =>
                              updateLine(idx, {
                                freeQuantity: e.target.value === '' ? 0 : Number(e.target.value),
                              })
                            }
                            className="w-full min-w-0 bg-transparent py-2 text-center font-black text-emerald-700 text-base sm:text-xs outline-none"
                          />
                          <button
                            type="button"
                            aria-label="Increase free quantity"
                            onClick={() => updateLine(idx, { freeQuantity: Number(line.freeQuantity || 0) + 1 })}
                            className="h-11 w-10 flex items-center justify-center text-emerald-600 hover:bg-emerald-50 active:bg-emerald-100 transition shrink-0"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-slate-100">
                      <div>
                        <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Line Total</p>
                        <p className="text-base font-black text-indigo-700">{formatCurrency(line.lineTotal)}</p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-bold text-slate-500">Disc:</span>
                        <input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          placeholder="0"
                          value={line.discountValue === 0 ? '' : line.discountValue}
                          onChange={(e) =>
                            updateLine(idx, {
                              discountValue: e.target.value === '' ? 0 : Number(e.target.value),
                            })
                          }
                          className="w-20 min-h-[42px] rounded-xl border border-slate-200 bg-slate-50 px-2 py-1.5 text-center text-base sm:text-xs font-bold outline-none focus:bg-white focus:border-indigo-500"
                        />
                        <select
                          value={line.discountType}
                          onChange={(e) =>
                            updateLine(idx, {
                              discountType: e.target.value as 'FIXED' | 'PERCENT',
                            })
                          }
                          className="min-h-[42px] rounded-xl bg-slate-100 border border-slate-200 px-3 py-1.5 text-sm font-black text-slate-700"
                        >
                          <option value="FIXED">৳</option>
                          <option value="PERCENT">%</option>
                        </select>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Empty State */}
            {lines.length === 0 && (
              <div className="py-16 text-center space-y-3 bg-slate-50/50">
                <div className="h-12 w-12 rounded-2xl bg-indigo-50 text-indigo-500 mx-auto flex items-center justify-center border border-indigo-100">
                  <PackageOpen className="h-6 w-6" />
                </div>
                <div>
                  <p className="text-sm font-black text-slate-700">No items added to dispatch yet</p>
                  <p className="text-xs text-slate-400">Click the button below to add products</p>
                </div>
              </div>
            )}

            {/* Add Line Bottom Button */}
            <div className="p-3.5 sm:p-6 border-t border-slate-100 bg-slate-50/40">
              <button
                type="button"
                onClick={addLine}
                className="flex w-full min-h-[46px] items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-indigo-200 bg-indigo-50/30 py-3.5 text-sm sm:text-xs font-black text-indigo-700 hover:bg-indigo-50 hover:border-indigo-300 transition-all active:scale-99 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>Add Product Row</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right Sidebar: Summary & Actions */}
        <div className="space-y-6">
          
          {/* Summary Card */}
          <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-950 p-6 sm:p-7 text-white shadow-xl border border-slate-800 relative overflow-hidden">
            {/* Ambient Background Glow */}
            <div className="absolute top-0 right-0 w-48 h-48 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />
            <div className="absolute bottom-0 left-0 w-48 h-48 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />

            <div className="flex items-center justify-between pb-4 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-xl bg-cyan-500/20 text-cyan-400 flex items-center justify-center border border-cyan-500/30">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-black tracking-wide text-cyan-300 uppercase">
                    Immediate Dispatch Summary
                  </p>
                  <p className="text-[11px] text-slate-400">Dispatch Summary</p>
                </div>
              </div>
            </div>

            <div className="mt-6 space-y-4">
              <div className="flex items-center justify-between p-3 rounded-2xl bg-white/5 border border-white/5">
                <span className="text-xs font-bold text-slate-300">Total Items</span>
                <span className="text-base font-black text-white">{lines.length} Items</span>
              </div>

              <div className="flex items-center justify-between p-3 rounded-2xl bg-white/5 border border-white/5">
                <span className="text-xs font-bold text-slate-300">Total Sale Qty</span>
                <span className="text-base font-black text-white">
                  {totalQty} Pcs
                  {totalFreeQty > 0 && (
                    <span className="ml-1.5 text-xs text-emerald-400 font-bold">
                      (+{totalFreeQty} Free)
                    </span>
                  )}
                </span>
              </div>

              <div className="p-4 rounded-2xl bg-white/10 border border-white/10 space-y-1 mt-2">
                <span className="text-xs font-bold text-slate-300">Grand Total Amount</span>
                <div className="text-2xl sm:text-3xl font-black text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 via-teal-300 to-cyan-300 truncate">
                  {formatCurrency(subtotal)}
                </div>
              </div>

              {/* Status Validation Checklist */}
              <div className="space-y-2 pt-2 text-[11px]">
                <div className="flex items-center gap-2">
                  {routeId ? (
                    <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5 text-amber-400" />
                  )}
                  <span className={routeId ? 'text-slate-300 font-semibold' : 'text-amber-300/90 font-bold'}>
                    {routeId ? 'Route selected' : 'Select a route'}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {assignedDeliveryManId ? (
                    <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5 text-amber-400" />
                  )}
                  <span className={assignedDeliveryManId ? 'text-slate-300 font-semibold' : 'text-amber-300/90 font-bold'}>
                    {assignedDeliveryManId ? 'Delivery person selected' : 'Select delivery person'}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {lines.length > 0 && lines.every(l => l.productId > 0) ? (
                    <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5 text-amber-400" />
                  )}
                  <span className={lines.length > 0 && lines.every(l => l.productId > 0) ? 'text-slate-300 font-semibold' : 'text-amber-300/90 font-bold'}>
                    {lines.length > 0 && lines.every(l => l.productId > 0) ? `${lines.length} items ready` : 'Select items'}
                  </span>
                </div>
              </div>

              {/* Action Button */}
              <button
                type="button"
                onClick={handleConfirmAndDispatch}
                disabled={isSaving || !isFormValid}
                className="mt-6 w-full rounded-2xl bg-gradient-to-r from-cyan-500 via-teal-500 to-emerald-500 p-4 text-xs sm:text-sm font-black uppercase tracking-wider text-slate-950 shadow-lg shadow-cyan-500/25 hover:opacity-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2.5 active:scale-98 cursor-pointer"
              >
                {isSaving ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin text-slate-950" />
                    <span>Creating dispatch...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle className="h-4 w-4 text-slate-950" />
                    <span>Confirm & Create Delivery Challan</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Workflow Guide Card */}
          <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
              <ShieldCheck className="w-4 h-4 text-indigo-600" />
              <h3 className="text-xs font-black text-slate-800 uppercase tracking-wider">
                Workflow Guide
              </h3>
            </div>

            <div className="space-y-3">
              <div className="flex items-start gap-3">
                <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-xl bg-cyan-100 text-xs font-black text-cyan-800">
                  1
                </div>
                <p className="text-xs font-medium text-slate-600 leading-relaxed">
                  Select delivery date, route, and assigned delivery person.
                </p>
              </div>

              <div className="flex items-start gap-3">
                <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-xs font-black text-indigo-800">
                  2
                </div>
                <p className="text-xs font-medium text-slate-600 leading-relaxed">
                  Search products and enter quantity, free items, and discounts (stock is automatically checked).
                </p>
              </div>

              <div className="flex items-start gap-3">
                <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-xs font-black text-emerald-800">
                  3
                </div>
                <p className="text-xs font-medium text-slate-600 leading-relaxed">
                  Click confirm to automatically generate orders and dispatch challans.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Sticky Floating Bar (sits cleanly above global MobileBottomNav) */}
      <div className="fixed bottom-[calc(4rem+env(safe-area-inset-bottom))] left-0 right-0 px-3.5 py-2.5 bg-white/95 backdrop-blur-md border-t border-slate-200/90 lg:hidden z-40 shadow-[0_-6px_24px_rgba(15,23,42,0.08)]">
        <div className="flex items-center justify-between gap-3 max-w-lg mx-auto">
          <div className="min-w-0">
            <p className="text-[10px] font-bold text-slate-500 truncate">
              {mobileMissingStep ? (
                <span className="text-amber-600 font-black">{mobileMissingStep}</span>
              ) : (
                <span>
                  {lines.length} {lines.length === 1 ? 'Item' : 'Items'} • {totalQty} Pcs
                  {totalFreeQty > 0 ? ` (+${totalFreeQty} Free)` : ''}
                </span>
              )}
            </p>
            <p className="text-base font-black text-slate-900 truncate">{formatCurrency(subtotal)}</p>
          </div>
          <button
            type="button"
            onClick={handleConfirmAndDispatch}
            disabled={isSaving || !isFormValid}
            className="shrink-0 min-h-[44px] py-2.5 px-4 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 text-slate-950 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-md disabled:opacity-40 active:scale-98"
          >
            {isSaving ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            <span>{isSaving ? 'Processing...' : 'Confirm'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
