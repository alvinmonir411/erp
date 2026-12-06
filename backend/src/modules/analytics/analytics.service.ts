import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Product } from '../products/entities/product.entity';
import { Order, OrderItem } from '../orders/entities/order.entity';
import { OrderStatus } from '../orders/orders.constants';
import {
  DispatchBatch,
  DispatchBatchStatus,
} from '../delivery-ops/entities/dispatch-batch.entity';
import { DispatchBatchExpense } from '../delivery-ops/entities/dispatch-batch-expense.entity';
import { DamageRecord } from '../delivery-ops/entities/damage-record.entity';
import { Due } from '../dues/entities/due.entity';
import {
  CollectionStatus,
  DueCollection,
} from '../dues/entities/due-collection.entity';
import { Purchase, PurchaseStatus } from '../purchases/entities/purchase.entity';
import { CompanyPayment } from '../purchases/entities/company-payment.entity';
import { Role } from '../../common/enums/role.enum';
import {
  getBDDateRangeForPeriod,
  getBDTodayString,
} from '../../common/utils/date.utils';

export interface BusinessOverviewQuery {
  datePreset?: string;
  startDate?: string;
  endDate?: string;
  routeId?: number;
  deliveryManId?: string;
  companyId?: number;
  productId?: number;
}

interface ParsedDateRange {
  preset: string;
  startDate?: string;
  endDate?: string;
  startUtc: Date | null;
  endUtc: Date | null;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BD_OFFSET_MS = 6 * 60 * 60 * 1000;

@Injectable()
export class AnalyticsService {
  constructor(
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
    @InjectRepository(Order)
    private readonly orderRepository: Repository<Order>,
    @InjectRepository(OrderItem)
    private readonly orderItemRepository: Repository<OrderItem>,
    @InjectRepository(DispatchBatch)
    private readonly batchRepository: Repository<DispatchBatch>,
    @InjectRepository(DispatchBatchExpense)
    private readonly expenseRepository: Repository<DispatchBatchExpense>,
    @InjectRepository(DamageRecord)
    private readonly damageRepository: Repository<DamageRecord>,
    @InjectRepository(Due)
    private readonly dueRepository: Repository<Due>,
    @InjectRepository(DueCollection)
    private readonly dueCollectionRepository: Repository<DueCollection>,
    @InjectRepository(Purchase)
    private readonly purchaseRepository: Repository<Purchase>,
    @InjectRepository(CompanyPayment)
    private readonly companyPaymentRepository: Repository<CompanyPayment>,
    private readonly dataSource: DataSource,
  ) {}

  private bdDateStrToUtcStart(dateStr: string): Date {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d, 0, 0, 0) - BD_OFFSET_MS);
  }

  private bdDateStrToUtcEndExclusive(dateStr: string): Date {
    return new Date(this.bdDateStrToUtcStart(dateStr).getTime() + 24 * 60 * 60 * 1000);
  }

  private shiftBDDateStr(baseDateStr: string, deltaDays: number): string {
    const [y, m, d] = baseDateStr.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
    const yy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    return `${yy}-${mm}-${dd}`;
  }

  private toBDDateString(value: Date | string | null | undefined): string {
    if (!value) return 'Unknown';
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
        return trimmed.slice(0, 10);
      }
    }
    const dt = typeof value === 'string' ? new Date(value) : value;
    if (Number.isNaN(dt.getTime())) return 'Unknown';
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Dhaka',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(dt);
  }

  private isValidBDDateStr(val?: string): val is string {
    if (!val || !/^\d{4}-\d{2}-\d{2}$/.test(val)) {
      return false;
    }
    const [y, m, d] = val.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return (
      dt.getUTCFullYear() === y &&
      dt.getUTCMonth() === m - 1 &&
      dt.getUTCDate() === d
    );
  }

  private parseDateRange(query: BusinessOverviewQuery): ParsedDateRange {
    const preset = query.datePreset || 'this_month';
    const todayStr = getBDTodayString();

    if (preset === 'today') {
      const r = getBDDateRangeForPeriod('today');
      const startDate = r.startDateStr || todayStr;
      const endDate = r.endDateStr || todayStr;
      return {
        preset,
        startDate,
        endDate,
        startUtc: this.bdDateStrToUtcStart(startDate),
        endUtc: this.bdDateStrToUtcEndExclusive(endDate),
      };
    }

    if (preset === 'yesterday') {
      const yStr = this.shiftBDDateStr(todayStr, -1);
      return {
        preset,
        startDate: yStr,
        endDate: yStr,
        startUtc: this.bdDateStrToUtcStart(yStr),
        endUtc: this.bdDateStrToUtcEndExclusive(yStr),
      };
    }

    if (preset === '7days') {
      const r = getBDDateRangeForPeriod('last_7_days');
      const startDate = r.startDateStr || this.shiftBDDateStr(todayStr, -6);
      const endDate = r.endDateStr || todayStr;
      return {
        preset,
        startDate,
        endDate,
        startUtc: this.bdDateStrToUtcStart(startDate),
        endUtc: this.bdDateStrToUtcEndExclusive(endDate),
      };
    }

    if (preset === '30days') {
      const startDate = this.shiftBDDateStr(todayStr, -29);
      return {
        preset,
        startDate,
        endDate: todayStr,
        startUtc: this.bdDateStrToUtcStart(startDate),
        endUtc: this.bdDateStrToUtcEndExclusive(todayStr),
      };
    }

    if (preset === 'last_month') {
      const r = getBDDateRangeForPeriod('last_month');
      const startDate = r.startDateStr || undefined;
      const endDate = r.endDateStr || undefined;
      return {
        preset,
        startDate,
        endDate,
        startUtc: startDate ? this.bdDateStrToUtcStart(startDate) : r.startUtc,
        endUtc: endDate ? this.bdDateStrToUtcEndExclusive(endDate) : r.endUtc,
      };
    }

    if (preset === 'this_year') {
      const r = getBDDateRangeForPeriod('this_year');
      const startDate = r.startDateStr || undefined;
      const endDate = r.endDateStr || undefined;
      return {
        preset,
        startDate,
        endDate,
        startUtc: startDate ? this.bdDateStrToUtcStart(startDate) : r.startUtc,
        endUtc: endDate ? this.bdDateStrToUtcEndExclusive(endDate) : r.endUtc,
      };
    }

    if (preset === 'all_time') {
      return {
        preset,
        startDate: undefined,
        endDate: undefined,
        startUtc: null,
        endUtc: null,
      };
    }

    if (preset === 'custom') {
      const rawStart = query.startDate?.trim();
      const rawEnd = query.endDate?.trim();
      const validStart = this.isValidBDDateStr(rawStart) ? rawStart : undefined;
      const validEnd = this.isValidBDDateStr(rawEnd) ? rawEnd : undefined;
      if (validStart || validEnd) {
        let startDate = validStart || validEnd!;
        let endDate = validEnd || validStart!;
        if (startDate > endDate) {
          [startDate, endDate] = [endDate, startDate];
        }
        return {
          preset,
          startDate,
          endDate,
          startUtc: this.bdDateStrToUtcStart(startDate),
          endUtc: this.bdDateStrToUtcEndExclusive(endDate),
        };
      }
      // Fall back to current month if custom was selected without any valid date yet
      const fallback = getBDDateRangeForPeriod('this_month');
      const startDate = fallback.startDateStr || undefined;
      const endDate = fallback.endDateStr || undefined;
      return {
        preset,
        startDate,
        endDate,
        startUtc: startDate
          ? this.bdDateStrToUtcStart(startDate)
          : fallback.startUtc,
        endUtc: endDate
          ? this.bdDateStrToUtcEndExclusive(endDate)
          : fallback.endUtc,
      };
    }

    const r = getBDDateRangeForPeriod('this_month');
    const startDate = r.startDateStr || undefined;
    const endDate = r.endDateStr || undefined;
    return {
      preset: 'this_month',
      startDate,
      endDate,
      startUtc: startDate ? this.bdDateStrToUtcStart(startDate) : r.startUtc,
      endUtc: endDate ? this.bdDateStrToUtcEndExclusive(endDate) : r.endUtc,
    };
  }

  private safeNum(val: any): number {
    const n = Number(val);
    return Number.isFinite(n) ? n : 0;
  }

  private roundMoney(val: number): number {
    return Math.round((val + Number.EPSILON) * 100) / 100;
  }

  private parseDeliveryManFilter(deliveryManId?: string) {
    if (!deliveryManId) {
      return { isUuid: false, uuid: undefined, legacyId: undefined };
    }
    const trimmed = deliveryManId.trim();
    if (!trimmed) {
      return { isUuid: false, uuid: undefined, legacyId: undefined };
    }
    if (UUID_REGEX.test(trimmed)) {
      return { isUuid: true, uuid: trimmed, legacyId: undefined };
    }
    const num = Number(trimmed);
    return {
      isUuid: false,
      uuid: undefined,
      legacyId: Number.isInteger(num) && num > 0 ? num : -1,
    };
  }

  private resolveAllowedRouteIds(
    requestedRouteId?: number,
    user?: any,
  ): { filterRoutes: number[] | null } {
    if (user?.role === Role.MANAGER && user?.allowedRouteIds) {
      const rawRoutes = Array.isArray(user.allowedRouteIds)
        ? user.allowedRouteIds
        : String(user.allowedRouteIds).split(',');
      const allowed = rawRoutes
        .map((v: any) => Number(String(v).trim()))
        .filter((id: number) => Number.isInteger(id) && id > 0);

      if (allowed.length > 0) {
        if (requestedRouteId) {
          return {
            filterRoutes: allowed.includes(requestedRouteId)
              ? [requestedRouteId]
              : [-1],
          };
        }
        return { filterRoutes: allowed };
      }
    }

    if (requestedRouteId) {
      return { filterRoutes: [requestedRouteId] };
    }

    return { filterRoutes: null };
  }

  async getBusinessOverview(query: BusinessOverviewQuery, user?: any) {
    const { startDate, endDate, startUtc, endUtc, preset } =
      this.parseDateRange(query);
    const dmFilter = this.parseDeliveryManFilter(query.deliveryManId);
    const { filterRoutes } = this.resolveAllowedRouteIds(query.routeId, user);

    // -----------------------------------------------------------------------
    // 1. INVENTORY SUMMARY (Live Snapshot - active products)
    // -----------------------------------------------------------------------
    const prodQb = this.productRepository
      .createQueryBuilder('p')
      .leftJoinAndSelect('p.company', 'company')
      .where('p.isActive = :isActive', { isActive: true });

    if (query.companyId) {
      prodQb.andWhere('p.companyId = :cId', { cId: query.companyId });
    }
    if (query.productId) {
      prodQb.andWhere('p.id = :pId', { pId: query.productId });
    }

    const products = await prodQb.getMany();
    const companyNameMap = new Map<number, string>();
    for (const p of products) {
      if (p.companyId && p.company?.name) {
        companyNameMap.set(p.companyId, p.company.name);
      }
    }

    let totalStockQty = 0;
    let totalStockValue = 0;
    let currentStockWorth = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;

    const inventoryList = products.map((p) => {
      const rawQty = this.safeNum(p.currentStock);
      const valuationQty = Math.max(0, rawQty);
      const buyP = this.safeNum(p.buyPrice);
      const saleP = this.safeNum(p.salePrice);
      const valCost = this.roundMoney(valuationQty * buyP);
      const valMarket = this.roundMoney(valuationQty * saleP);

      totalStockQty += valuationQty;
      totalStockValue += valCost;
      currentStockWorth += valMarket;

      if (rawQty <= 0) outOfStockCount++;
      else if (rawQty <= 10) lowStockCount++;

      return {
        id: p.id,
        name: p.name,
        sku: p.sku,
        companyName: p.company?.name || 'N/A',
        currentStock: rawQty,
        buyPrice: buyP,
        salePrice: saleP,
        stockValueCost: valCost,
        stockValueMarket: valMarket,
      };
    });

    totalStockValue = this.roundMoney(totalStockValue);
    currentStockWorth = this.roundMoney(currentStockWorth);

    // -----------------------------------------------------------------------
    // 2. DISPATCH BATCHES & OPERATIONAL EXPENSES (Non-cancelled batches)
    // -----------------------------------------------------------------------
    const batchQb = this.batchRepository
      .createQueryBuilder('b')
      .leftJoinAndSelect('b.route', 'route')
      .leftJoinAndSelect('b.deliveryPerson', 'deliveryPerson')
      .leftJoinAndSelect('b.assignedDeliveryMan', 'assignedDeliveryMan')
      .leftJoinAndSelect('b.expenses', 'expenses')
      .where('b.status <> :cancelledBatch', {
        cancelledBatch: DispatchBatchStatus.CANCELLED,
      });

    if (startDate && endDate) {
      batchQb.andWhere('b.dispatchDate BETWEEN :startDate AND :endDate', {
        startDate,
        endDate,
      });
    }
    if (filterRoutes) {
      batchQb.andWhere('b.routeId IN (:...routeIds)', {
        routeIds: filterRoutes,
      });
    }
    if (dmFilter.isUuid && dmFilter.uuid) {
      batchQb.andWhere('b.assignedDeliveryManId = :dUuid', {
        dUuid: dmFilter.uuid,
      });
    } else if (dmFilter.legacyId !== undefined) {
      batchQb.andWhere('b.deliveryPersonId = :dPersonId', {
        dPersonId: dmFilter.legacyId,
      });
    }
    if (query.companyId) {
      batchQb.andWhere(
        `(b.companyId = :cId OR EXISTS (
          SELECT 1 FROM dispatch_batch_orders dbo
          INNER JOIN orders bo ON bo.id = dbo."orderId"
          INNER JOIN order_items boi ON boi."orderId" = bo.id
          INNER JOIN products bp ON bp.id = boi."productId"
          WHERE dbo."batchId" = b.id AND bp."companyId" = :cId
        ))`,
        { cId: query.companyId },
      );
    }

    const batches = await batchQb.getMany();

    let totalVanRent = 0;
    let totalSalary = 0;
    let totalFuel = 0;
    let totalFood = 0;
    let totalOtherExpenses = 0;

    const routeExpenseMap = new Map<string, number>();
    const personExpenseMap = new Map<string, number>();
    const expenseList: any[] = [];
    const dateExpenseMap = new Map<
      string,
      {
        total: number;
        vanRent: number;
        salary: number;
        fuel: number;
        food: number;
        other: number;
      }
    >();

    let totalBatchCashDeposited = 0;
    let oldDueCollectedInBatches = 0;

    batches.forEach((batch) => {
      const dateStr = this.toBDDateString(batch.dispatchDate);
      const rName = batch.route?.name || 'Unassigned Route';
      const pName =
        batch.assignedDeliveryMan?.name ||
        batch.deliveryPerson?.name ||
        batch.assignedDeliveryMan?.username ||
        (batch.assignedDeliveryManId
          ? `Delivery Man (${batch.assignedDeliveryManId.substring(0, 8)})`
          : 'Unassigned');

      const vRent = this.safeNum(batch.vanRent);
      const sal = this.safeNum(batch.salary);

      totalVanRent += vRent;
      totalSalary += sal;

      let bOther = 0;
      let bFuel = 0;
      let bFood = 0;

      (batch.expenses || []).forEach((exp) => {
        const amt = this.safeNum(exp.amount);
        const typeLower = (exp.expenseType || '').toLowerCase();
        const nameLower = (exp.name || '').toLowerCase();

        if (
          typeLower.includes('fuel') ||
          nameLower.includes('fuel') ||
          nameLower.includes('তেল')
        ) {
          bFuel += amt;
          totalFuel += amt;
        } else if (
          typeLower.includes('food') ||
          nameLower.includes('food') ||
          nameLower.includes('খাবার')
        ) {
          bFood += amt;
          totalFood += amt;
        } else {
          bOther += amt;
          totalOtherExpenses += amt;
        }

        expenseList.push({
          id: `exp-${exp.id}`,
          date: dateStr,
          batchNo: batch.batchNo,
          route: rName,
          deliveryPerson: pName,
          category: exp.expenseType || 'Other',
          name: exp.name,
          amount: amt,
          note: exp.note || '',
        });
      });

      if (vRent > 0) {
        expenseList.push({
          id: `van-${batch.id}`,
          date: dateStr,
          batchNo: batch.batchNo,
          route: rName,
          deliveryPerson: pName,
          category: 'Van Rent',
          name: 'ভ্যান ভাড়া',
          amount: vRent,
          note: 'Fixed Batch Van Rent',
        });
      }

      if (sal > 0) {
        expenseList.push({
          id: `sal-${batch.id}`,
          date: dateStr,
          batchNo: batch.batchNo,
          route: rName,
          deliveryPerson: pName,
          category: 'Salary',
          name: 'বেতন/মজুরি',
          amount: sal,
          note: 'Fixed Batch Salary',
        });
      }

      const batchTotalExp = vRent + sal + bFuel + bFood + bOther;
      routeExpenseMap.set(
        rName,
        (routeExpenseMap.get(rName) || 0) + batchTotalExp,
      );
      personExpenseMap.set(
        pName,
        (personExpenseMap.get(pName) || 0) + batchTotalExp,
      );

      const dEntry = dateExpenseMap.get(dateStr) || {
        total: 0,
        vanRent: 0,
        salary: 0,
        fuel: 0,
        food: 0,
        other: 0,
      };
      dEntry.total += batchTotalExp;
      dEntry.vanRent += vRent;
      dEntry.salary += sal;
      dEntry.fuel += bFuel;
      dEntry.food += bFood;
      dEntry.other += bOther;
      dateExpenseMap.set(dateStr, dEntry);

      totalBatchCashDeposited += this.safeNum(batch.totalCollectedAmount);
      oldDueCollectedInBatches += this.safeNum(batch.oldDueCollectedAmount);
    });

    const grandTotalExpenses = this.roundMoney(
      totalVanRent + totalSalary + totalFuel + totalFood + totalOtherExpenses,
    );

    // -----------------------------------------------------------------------
    // 3. REALIZED SALES & ORDERS SUMMARY (SETTLED + PARTIAL_DUE)
    // -----------------------------------------------------------------------
    const orderQb = this.orderRepository
      .createQueryBuilder('o')
      .leftJoinAndSelect('o.shop', 'shop')
      .leftJoinAndSelect('o.route', 'route')
      .where('o.status <> :cancelledStatus', {
        cancelledStatus: OrderStatus.CANCELLED,
      });

    if (startDate && endDate) {
      orderQb.andWhere('o.orderDate BETWEEN :startDate AND :endDate', {
        startDate,
        endDate,
      });
    }
    if (filterRoutes) {
      orderQb.andWhere('o.routeId IN (:...routeIds)', {
        routeIds: filterRoutes,
      });
    }
    if (dmFilter.isUuid && dmFilter.uuid) {
      orderQb.andWhere('o.assignedDeliveryManId = :dUuid', {
        dUuid: dmFilter.uuid,
      });
    } else if (dmFilter.legacyId !== undefined) {
      orderQb.andWhere('o.deliveryPersonId = :dPersonId', {
        dPersonId: dmFilter.legacyId,
      });
    }
    if (query.companyId) {
      orderQb.andWhere(
        `(o.companyId = :cId OR EXISTS (
          SELECT 1 FROM order_items oi_c
          INNER JOIN products p_c ON p_c.id = oi_c."productId"
          WHERE oi_c."orderId" = o.id AND p_c."companyId" = :cId
        ))`,
        { cId: query.companyId },
      );
    }
    if (query.productId) {
      orderQb.andWhere(
        `EXISTS (
          SELECT 1 FROM order_items oi_p
          WHERE oi_p."orderId" = o.id AND oi_p."productId" = :pId
        )`,
        { pId: query.productId },
      );
    }

    const allActiveOrders = await orderQb
      .orderBy('o.orderDate', 'DESC')
      .addOrderBy('o.id', 'DESC')
      .getMany();

    const realizedStatuses = new Set<string>([
      OrderStatus.SETTLED,
      OrderStatus.PARTIAL_DUE,
    ]);

    const realizedOrders = allActiveOrders.filter((o) =>
      realizedStatuses.has(o.status),
    );
    const pendingOrders = allActiveOrders.filter(
      (o) => !realizedStatuses.has(o.status) && o.status !== OrderStatus.MANUAL_DUE,
    );

    const totalOrdersCount = realizedOrders.length;
    const pendingOrdersCount = pendingOrders.length;
    const pendingOrderValue = this.roundMoney(
      pendingOrders.reduce((sum, o) => sum + this.safeNum(o.grandTotal), 0),
    );

    // Query approved DueCollections per realized order so we don't double-count
    // DueCollection payments already added into order.collectedAmount by DuesService.approveCollection
    const approvedSumByOrderId = new Map<number, number>();
    const realizedOrderIds = realizedOrders.map((o) => o.id);
    if (realizedOrderIds.length > 0) {
      const approvedAggQb = this.dueCollectionRepository
        .createQueryBuilder('dc')
        .select('dc.orderId', 'orderId')
        .addSelect('SUM(COALESCE(dc.collectedAmount, 0))', 'totalApproved')
        .where('dc.status = :approvedStatus', {
          approvedStatus: CollectionStatus.APPROVED,
        })
        .andWhere('dc.orderId IN (:...orderIds)', {
          orderIds: realizedOrderIds,
        })
        .groupBy('dc.orderId');
      const approvedRows = await approvedAggQb.getRawMany();
      for (const row of approvedRows) {
        approvedSumByOrderId.set(
          Number(row.orderId),
          this.safeNum(row.totalApproved),
        );
      }
    }

    let grossOrderValue = 0;
    let totalSalesAmount = 0;
    let salesCashCollected = 0;
    let periodDueGenerated = 0;
    const dateSalesMap = new Map<string, number>();
    const initialOrderCashByOrderId = new Map<number, number>();

    const salesList = realizedOrders.map((o) => {
      const orderedTotal = this.safeNum(o.grandTotal);
      const actualSold =
        o.actualSoldAmount !== null && o.actualSoldAmount !== undefined
          ? this.safeNum(o.actualSoldAmount)
          : orderedTotal;
      const collectedOnOrder =
        this.safeNum(o.collectedAmount) + this.safeNum(o.advancePaid);
      const initialOrderCash =
        Math.max(
          0,
          this.safeNum(o.collectedAmount) -
            (approvedSumByOrderId.get(o.id) || 0),
        ) + this.safeNum(o.advancePaid);
      initialOrderCashByOrderId.set(o.id, initialOrderCash);
      const orderDateStr = this.toBDDateString(o.orderDate);

      grossOrderValue += orderedTotal;
      totalSalesAmount += actualSold;
      salesCashCollected += initialOrderCash;
      periodDueGenerated += Math.max(0, actualSold - initialOrderCash);

      dateSalesMap.set(
        orderDateStr,
        (dateSalesMap.get(orderDateStr) || 0) + actualSold,
      );

      return {
        id: o.id,
        orderNo: `ORD-#${o.id}`,
        date: orderDateStr,
        shopName: o.shop?.name || 'N/A',
        routeName: o.route?.name || 'N/A',
        totalAmount: orderedTotal,
        payableAmount: actualSold,
        collectedAmount: collectedOnOrder,
        dueAmount: this.safeNum(o.dueAmount),
        status: o.status,
      };
    });

    grossOrderValue = this.roundMoney(grossOrderValue);
    totalSalesAmount = this.roundMoney(totalSalesAmount);
    salesCashCollected = this.roundMoney(salesCashCollected);
    periodDueGenerated = this.roundMoney(periodDueGenerated);
    const returnedAndCancelledOrderValue = this.roundMoney(
      Math.max(0, grossOrderValue - totalSalesAmount),
    );

    // -----------------------------------------------------------------------
    // 4. DUES (Live Snapshot) & COLLECTIONS (Period Cash Flow)
    // -----------------------------------------------------------------------
    const duesQb = this.dueRepository
      .createQueryBuilder('d')
      .leftJoinAndSelect('d.shop', 'shop')
      .leftJoinAndSelect('d.order', 'order')
      .where('d.remainingDue > 0');

    if (filterRoutes) {
      duesQb.andWhere('d.routeId IN (:...routeIds)', {
        routeIds: filterRoutes,
      });
    }
    if (query.companyId) {
      duesQb.andWhere(
        `(order.companyId = :cId OR EXISTS (
          SELECT 1 FROM order_items oi_d
          INNER JOIN products p_d ON p_d.id = oi_d."productId"
          WHERE oi_d."orderId" = d."orderId" AND p_d."companyId" = :cId
        ))`,
        { cId: query.companyId },
      );
    }
    if (dmFilter.isUuid && dmFilter.uuid) {
      duesQb.andWhere('(d.srId = :dUuid OR order.assignedDeliveryManId = :dUuid)', {
        dUuid: dmFilter.uuid,
      });
    } else if (dmFilter.legacyId !== undefined) {
      duesQb.andWhere('order.deliveryPersonId = :dPersonId', {
        dPersonId: dmFilter.legacyId,
      });
    }

    const dues = await duesQb.getMany();
    const pendingCollection = this.roundMoney(
      dues.reduce((sum, d) => sum + this.safeNum(d.remainingDue), 0),
    );

    // Approved Due Collections (outside or supplementary to batch settlements)
    const dueCollQb = this.dueCollectionRepository
      .createQueryBuilder('c')
      .leftJoinAndSelect('c.shop', 'shop')
      .leftJoinAndSelect('c.route', 'route')
      .leftJoinAndSelect('c.order', 'order')
      .where('c.status = :approvedStatus', {
        approvedStatus: CollectionStatus.APPROVED,
      });

    if (startDate && endDate) {
      dueCollQb.andWhere('c.collectionDate BETWEEN :startDate AND :endDate', {
        startDate,
        endDate,
      });
    }
    if (filterRoutes) {
      dueCollQb.andWhere('c.routeId IN (:...routeIds)', {
        routeIds: filterRoutes,
      });
    }
    if (query.companyId) {
      dueCollQb.andWhere(
        `(order.companyId = :cId OR EXISTS (
          SELECT 1 FROM order_items oi_dc
          INNER JOIN products p_dc ON p_dc.id = oi_dc."productId"
          WHERE oi_dc."orderId" = c."orderId" AND p_dc."companyId" = :cId
        ))`,
        { cId: query.companyId },
      );
    }
    if (dmFilter.isUuid && dmFilter.uuid) {
      dueCollQb.andWhere(
        '(c.srId = :dUuid OR order.assignedDeliveryManId = :dUuid)',
        { dUuid: dmFilter.uuid },
      );
    } else if (dmFilter.legacyId !== undefined) {
      dueCollQb.andWhere('order.deliveryPersonId = :dPersonId', {
        dPersonId: dmFilter.legacyId,
      });
    }

    const approvedDueCollections = await dueCollQb
      .orderBy('c.collectionDate', 'DESC')
      .addOrderBy('c.id', 'DESC')
      .getMany();

    const approvedDueCollectionsTotal = this.roundMoney(
      approvedDueCollections.reduce(
        (sum, c) => sum + this.safeNum(c.collectedAmount),
        0,
      ),
    );

    const oldDueCollected = this.roundMoney(
      oldDueCollectedInBatches + approvedDueCollectionsTotal,
    );

    // Gross cash inflows = Cash collected on period sales + Old due recoveries
    const totalCollectedCash = this.roundMoney(
      salesCashCollected + oldDueCollected,
    );
    const collectionEfficiencyPct =
      totalSalesAmount > 0
        ? Math.min(100, Math.round((salesCashCollected / totalSalesAmount) * 100))
        : 0;

    const collectionsList = [
      ...approvedDueCollections.map((c) => ({
        id: `due-coll-${c.id}`,
        date: this.toBDDateString(c.collectionDate),
        reference: `ORD-#${c.orderId}`,
        shopName: c.shop?.name || 'N/A',
        routeName: c.route?.name || 'N/A',
        collector: c.srName || 'Admin',
        type: 'Due Recovery (Approved)',
        amount: this.safeNum(c.collectedAmount),
        note: c.note || '',
      })),
      ...realizedOrders
        .filter((o) => (initialOrderCashByOrderId.get(o.id) || 0) > 0)
        .map((o) => ({
          id: `ord-cash-${o.id}`,
          date: this.toBDDateString(o.settledAt || o.orderDate),
          reference: `ORD-#${o.id}`,
          shopName: o.shop?.name || 'N/A',
          routeName: o.route?.name || 'N/A',
          collector: 'Delivery Settlement',
          type: 'Order Cash Sale',
          amount: this.roundMoney(initialOrderCashByOrderId.get(o.id) || 0),
          note: o.settlementNote || '',
        })),
      ...batches
        .filter((b) => this.safeNum(b.oldDueCollectedAmount) !== 0)
        .map((b) => {
          const pName =
            b.assignedDeliveryMan?.name ||
            b.deliveryPerson?.name ||
            b.assignedDeliveryMan?.username ||
            (b.assignedDeliveryManId
              ? `Delivery Man (${b.assignedDeliveryManId.substring(0, 8)})`
              : 'Unassigned');
          return {
            id: `batch-due-${b.id}`,
            date: this.toBDDateString(b.dispatchDate),
            reference: b.batchNo || `BATCH-#${b.id}`,
            shopName: 'Batch Old Due',
            routeName: b.route?.name || 'Unassigned Route',
            collector: pName,
            type: 'Batch Old Due Recovery',
            amount: this.roundMoney(this.safeNum(b.oldDueCollectedAmount)),
            note: `Old due recovered in batch ${b.batchNo || b.id}`,
          };
        }),
    ].sort((a, b) => b.date.localeCompare(a.date));

    // -----------------------------------------------------------------------
    // 5. FREE ITEMS SUMMARY (Realized orders, Cost Basis + Retail Basis)
    // -----------------------------------------------------------------------
    const freeQb = this.orderItemRepository
      .createQueryBuilder('fi')
      .leftJoinAndSelect('fi.product', 'product')
      .leftJoinAndSelect('product.company', 'productCompany')
      .leftJoinAndSelect('fi.order', 'order')
      .leftJoinAndSelect('order.shop', 'shop')
      .leftJoinAndSelect('order.route', 'route')
      .where('fi.freeQuantity > 0')
      .andWhere('order.status IN (:...realizedStatuses)', {
        realizedStatuses: [OrderStatus.SETTLED, OrderStatus.PARTIAL_DUE],
      });

    if (startDate && endDate) {
      freeQb.andWhere('order.orderDate BETWEEN :startDate AND :endDate', {
        startDate,
        endDate,
      });
    }
    if (filterRoutes) {
      freeQb.andWhere('order.routeId IN (:...routeIds)', {
        routeIds: filterRoutes,
      });
    }
    if (dmFilter.isUuid && dmFilter.uuid) {
      freeQb.andWhere('order.assignedDeliveryManId = :dUuid', {
        dUuid: dmFilter.uuid,
      });
    } else if (dmFilter.legacyId !== undefined) {
      freeQb.andWhere('order.deliveryPersonId = :dPersonId', {
        dPersonId: dmFilter.legacyId,
      });
    }
    if (query.companyId) {
      freeQb.andWhere('product.companyId = :cId', { cId: query.companyId });
    }
    if (query.productId) {
      freeQb.andWhere('fi.productId = :pId', { pId: query.productId });
    }

    const freeItems = await freeQb.getMany();
    let totalFreeQty = 0;
    let totalFreeCost = 0;
    let totalFreeRetailValue = 0;
    const companyFreeCostMap = new Map<number, number>();
    const dateFreeCostMap = new Map<string, number>();

    const freeItemsList = freeItems
      .map((fi) => {
        const netQty = Math.max(
          0,
          this.safeNum(fi.freeQuantity) -
            this.safeNum(fi.returnedFreeQuantity) -
            this.safeNum(fi.damagedFreeQuantity),
        );
        const buyPrice = this.safeNum(
          fi.buyPrice ?? fi.product?.buyPrice ?? fi.product?.salePrice,
        );
        const salePrice = this.safeNum(
          (this.safeNum(fi.unitPrice) > 0 ? this.safeNum(fi.unitPrice) : null) ??
            fi.product?.salePrice ??
            fi.product?.buyPrice,
        );
        const costVal = this.roundMoney(netQty * buyPrice);
        const retailVal = this.roundMoney(netQty * salePrice);
        const dateStr = this.toBDDateString(fi.order?.orderDate);

        totalFreeQty += netQty;
        totalFreeCost += costVal;
        totalFreeRetailValue += retailVal;

        const cId = fi.product?.companyId || fi.order?.companyId || 0;
        if (cId > 0 && fi.product?.company?.name) {
          companyNameMap.set(cId, fi.product.company.name);
        }
        companyFreeCostMap.set(
          cId,
          (companyFreeCostMap.get(cId) || 0) + costVal,
        );
        if (netQty > 0 && costVal > 0) {
          dateFreeCostMap.set(
            dateStr,
            (dateFreeCostMap.get(dateStr) || 0) + costVal,
          );
        }

        return {
          id: fi.id,
          date: dateStr,
          productName: fi.product?.name || 'N/A',
          shopName: fi.order?.shop?.name || 'N/A',
          routeName: fi.order?.route?.name || 'N/A',
          freeQuantity: netQty,
          unitPrice: buyPrice,
          salePrice,
          totalValue: costVal,
          retailValue: retailVal,
        };
      })
      .filter((row) => row.freeQuantity > 0);

    totalFreeCost = this.roundMoney(totalFreeCost);
    totalFreeRetailValue = this.roundMoney(totalFreeRetailValue);

    // -----------------------------------------------------------------------
    // 6. DAMAGE SUMMARY (BD UTC Date Boundaries, Cost Basis + Retail Basis)
    // -----------------------------------------------------------------------
    const damageQb = this.damageRepository
      .createQueryBuilder('dmg')
      .leftJoinAndSelect('dmg.product', 'product')
      .leftJoinAndSelect('product.company', 'productCompany')
      .leftJoinAndSelect('dmg.company', 'dmgCompany')
      .leftJoinAndSelect('dmg.route', 'route')
      .leftJoinAndSelect('dmg.shop', 'shop')
      .leftJoinAndSelect('dmg.order', 'order')
      .leftJoinAndSelect('order.route', 'orderRoute')
      .leftJoinAndSelect('order.shop', 'orderShop')
      .leftJoinAndSelect('dmg.assignedDeliveryMan', 'assignedDeliveryMan');

    if (startUtc && endUtc) {
      damageQb.andWhere(
        'dmg.createdAt >= :startUtc AND dmg.createdAt < :endUtc',
        { startUtc, endUtc },
      );
    }
    if (filterRoutes) {
      damageQb.andWhere(
        '(dmg.routeId IN (:...routeIds) OR order.routeId IN (:...routeIds))',
        { routeIds: filterRoutes },
      );
    }
    if (dmFilter.isUuid && dmFilter.uuid) {
      damageQb.andWhere(
        '(dmg.assignedDeliveryManId = :dUuid OR order.assignedDeliveryManId = :dUuid)',
        { dUuid: dmFilter.uuid },
      );
    } else if (dmFilter.legacyId !== undefined) {
      damageQb.andWhere('order.deliveryPersonId = :dPersonId', {
        dPersonId: dmFilter.legacyId,
      });
    }
    if (query.companyId) {
      damageQb.andWhere(
        '(product.companyId = :cId OR dmg.companyId = :cId)',
        { cId: query.companyId },
      );
    }
    if (query.productId) {
      damageQb.andWhere('dmg.productId = :pId', { pId: query.productId });
    }

    const damages = await damageQb.getMany();
    let totalDamageQty = 0;
    let totalDamageLoss = 0;
    let totalDamageRetailValue = 0;
    const companyDamageLossMap = new Map<number, number>();
    const dateDamageCostMap = new Map<string, number>();

    const damageList = damages.map((d) => {
      const qty = this.safeNum(d.quantity);
      const buyPrice = this.safeNum(
        d.buyPrice ?? d.product?.buyPrice ?? d.product?.salePrice,
      );
      const salePrice = this.safeNum(
        d.salePrice ?? d.product?.salePrice ?? d.product?.buyPrice,
      );
      const lossCost = this.roundMoney(qty * buyPrice);
      const lossRetail = this.roundMoney(qty * salePrice);
      const dateStr = this.toBDDateString(d.createdAt);

      totalDamageQty += qty;
      totalDamageLoss += lossCost;
      totalDamageRetailValue += lossRetail;

      const cId = d.companyId || d.product?.companyId || 0;
      const cName = d.company?.name || d.product?.company?.name;
      if (cId > 0 && cName) {
        companyNameMap.set(cId, cName);
      }
      companyDamageLossMap.set(
        cId,
        (companyDamageLossMap.get(cId) || 0) + lossCost,
      );
      if (lossCost > 0) {
        dateDamageCostMap.set(
          dateStr,
          (dateDamageCostMap.get(dateStr) || 0) + lossCost,
        );
      }

      return {
        id: d.id,
        date: dateStr,
        productName: d.product?.name || 'N/A',
        routeName: d.route?.name || d.order?.route?.name || 'Manual Entry',
        shopName: d.shop?.name || d.order?.shop?.name || 'N/A',
        quantity: qty,
        unitPrice: buyPrice,
        salePrice,
        lossValue: lossCost,
        retailValue: lossRetail,
        reason: d.reason || 'Damaged product',
      };
    });

    totalDamageLoss = this.roundMoney(totalDamageLoss);
    totalDamageRetailValue = this.roundMoney(totalDamageRetailValue);

    // -----------------------------------------------------------------------
    // 7. COMPANY-WISE PROFIT & REALIZED P&L ANALYTICS
    // -----------------------------------------------------------------------
    const orderItemsQb = this.orderItemRepository
      .createQueryBuilder('item')
      .leftJoinAndSelect('item.product', 'product')
      .leftJoinAndSelect('product.company', 'productCompany')
      .leftJoinAndSelect('item.order', 'order')
      .leftJoinAndSelect('order.company', 'orderCompany')
      .where('order.status IN (:...realizedStatuses)', {
        realizedStatuses: [OrderStatus.SETTLED, OrderStatus.PARTIAL_DUE],
      });

    if (startDate && endDate) {
      orderItemsQb.andWhere('order.orderDate BETWEEN :startDate AND :endDate', {
        startDate,
        endDate,
      });
    }
    if (filterRoutes) {
      orderItemsQb.andWhere('order.routeId IN (:...routeIds)', {
        routeIds: filterRoutes,
      });
    }
    if (dmFilter.isUuid && dmFilter.uuid) {
      orderItemsQb.andWhere('order.assignedDeliveryManId = :dUuid', {
        dUuid: dmFilter.uuid,
      });
    } else if (dmFilter.legacyId !== undefined) {
      orderItemsQb.andWhere('order.deliveryPersonId = :dPersonId', {
        dPersonId: dmFilter.legacyId,
      });
    }
    if (query.companyId) {
      orderItemsQb.andWhere('product.companyId = :cId', {
        cId: query.companyId,
      });
    }
    if (query.productId) {
      orderItemsQb.andWhere('item.productId = :pId', { pId: query.productId });
    }

    const orderItems = await orderItemsQb.getMany();

    const companyMap = new Map<number, any>();
    const orderSetByCompany = new Map<number, Set<number>>();
    const dateProfitMap = new Map<string, number>();
    let filteredGrossOrderValue = 0;

    orderItems.forEach((item) => {
      const company = item.product?.company || item.order?.company;
      const companyId =
        company?.id || item.product?.companyId || item.order?.companyId || 0;
      const companyName =
        company?.name ||
        companyNameMap.get(companyId) ||
        (companyId ? `Company #${companyId}` : 'General / Other');

      if (!companyMap.has(companyId)) {
        companyMap.set(companyId, {
          companyId,
          companyName,
          totalOrders: 0,
          totalSoldQty: 0,
          totalSalesAmount: 0,
          totalCostAmount: 0,
          grossProfit: 0,
          profitMarginPct: 0,
          freeItemLoss: 0,
          damageLoss: 0,
          netProfit: 0,
          productBreakdown: new Map<number, any>(),
        });
        orderSetByCompany.set(companyId, new Set<number>());
      }

      const cData = companyMap.get(companyId);
      if (item.orderId) {
        orderSetByCompany.get(companyId)!.add(item.orderId);
      }

      // Only deliveredPaidQuantity counts as realized sales for settled orders
      const soldQty = Math.max(0, this.safeNum(item.deliveredPaidQuantity));
      const orderedQty = this.safeNum(item.quantity);
      const effectiveLineUnitPrice =
        orderedQty > 0
          ? this.safeNum(item.lineTotal) / orderedQty
          : this.safeNum(item.unitPrice) > 0
            ? this.safeNum(item.unitPrice)
            : this.safeNum(item.product?.salePrice);

      const orderSubtotal = this.safeNum(item.order?.subtotal);
      const orderDiscount = this.safeNum(item.order?.discountAmount);
      const invoiceDiscountFactor =
        orderSubtotal > 0
          ? Math.max(0, 1 - orderDiscount / orderSubtotal)
          : 1;

      const itemOrderedValue =
        orderedQty * effectiveLineUnitPrice * invoiceDiscountFactor;
      filteredGrossOrderValue += itemOrderedValue;

      const revenue = soldQty * effectiveLineUnitPrice * invoiceDiscountFactor;
      const buyPrice = this.safeNum(item.buyPrice ?? item.product?.buyPrice);
      const cost = soldQty * buyPrice;
      const itemProfit = revenue - cost;

      cData.totalSoldQty += soldQty;
      cData.totalSalesAmount += revenue;
      cData.totalCostAmount += cost;
      cData.grossProfit += itemProfit;

      const orderDateStr = this.toBDDateString(item.order?.orderDate);
      dateProfitMap.set(
        orderDateStr,
        (dateProfitMap.get(orderDateStr) || 0) + itemProfit,
      );

      const prodId = item.productId || item.product?.id || 0;
      const prodName = item.product?.name || `Product #${prodId}`;
      if (prodId > 0) {
        if (!cData.productBreakdown.has(prodId)) {
          cData.productBreakdown.set(prodId, {
            productId: prodId,
            productName: prodName,
            sku: item.product?.sku || '',
            unit: item.product?.unit || 'PCS',
            buyPrice,
            salePrice: effectiveLineUnitPrice,
            soldQty: 0,
            revenue: 0,
            cost: 0,
            profit: 0,
            profitMarginPct: 0,
          });
        }
        const pEntry = cData.productBreakdown.get(prodId);
        pEntry.soldQty += soldQty;
        pEntry.revenue += revenue;
        pEntry.cost += cost;
        pEntry.profit += itemProfit;
      }
    });

    // Ensure companies that only had free/damage losses still appear when needed
    const allLossCompanyIds = new Set<number>([
      ...companyFreeCostMap.keys(),
      ...companyDamageLossMap.keys(),
    ]);
    for (const cId of allLossCompanyIds) {
      if (cId > 0 && !companyMap.has(cId)) {
        companyMap.set(cId, {
          companyId: cId,
          companyName: companyNameMap.get(cId) || `Company #${cId}`,
          totalOrders: 0,
          totalSoldQty: 0,
          totalSalesAmount: 0,
          totalCostAmount: 0,
          grossProfit: 0,
          profitMarginPct: 0,
          freeItemLoss: 0,
          damageLoss: 0,
          netProfit: 0,
          productBreakdown: new Map<number, any>(),
        });
        orderSetByCompany.set(cId, new Set<number>());
      }
    }

    let overallTotalGrossProfit = 0;
    let overallTotalProductNetProfit = 0;
    let overallTotalSalesForProfit = 0;
    let overallTotalCostForProfit = 0;

    const companyProfitsList = Array.from(companyMap.values())
      .map((cData) => {
        cData.totalOrders = (
          orderSetByCompany.get(cData.companyId) || new Set()
        ).size;
        cData.totalSalesAmount = this.roundMoney(cData.totalSalesAmount);
        cData.totalCostAmount = this.roundMoney(cData.totalCostAmount);
        cData.grossProfit = this.roundMoney(cData.grossProfit);
        cData.freeItemLoss = this.roundMoney(
          companyFreeCostMap.get(cData.companyId) || 0,
        );
        cData.damageLoss = this.roundMoney(
          companyDamageLossMap.get(cData.companyId) || 0,
        );
        cData.netProfit = this.roundMoney(
          cData.grossProfit - (cData.freeItemLoss + cData.damageLoss),
        );
        cData.profitMarginPct =
          cData.totalSalesAmount > 0
            ? Math.round((cData.grossProfit / cData.totalSalesAmount) * 1000) /
              10
            : 0;

        overallTotalGrossProfit += cData.grossProfit;
        overallTotalProductNetProfit += cData.netProfit;
        overallTotalSalesForProfit += cData.totalSalesAmount;
        overallTotalCostForProfit += cData.totalCostAmount;

        const topProducts = Array.from(cData.productBreakdown.values())
          .map((p: any) => ({
            ...p,
            revenue: this.roundMoney(p.revenue),
            cost: this.roundMoney(p.cost),
            profit: this.roundMoney(p.profit),
            profitMarginPct:
              p.revenue > 0
                ? Math.round((p.profit / p.revenue) * 1000) / 10
                : 0,
          }))
          .sort((a: any, b: any) => b.profit - a.profit);

        return {
          companyId: cData.companyId,
          companyName: cData.companyName,
          totalOrders: cData.totalOrders,
          totalSoldQty: cData.totalSoldQty,
          totalSalesAmount: cData.totalSalesAmount,
          totalCostAmount: cData.totalCostAmount,
          grossProfit: cData.grossProfit,
          profitMarginPct: cData.profitMarginPct,
          freeItemLoss: cData.freeItemLoss,
          damageLoss: cData.damageLoss,
          netProfit: cData.netProfit,
          topProducts,
        };
      })
      .sort((a, b) => b.grossProfit - a.grossProfit);

    overallTotalGrossProfit = this.roundMoney(overallTotalGrossProfit);
    overallTotalProductNetProfit = this.roundMoney(overallTotalProductNetProfit);
    overallTotalSalesForProfit = this.roundMoney(overallTotalSalesForProfit);
    overallTotalCostForProfit = this.roundMoney(overallTotalCostForProfit);

    const overallProfitMarginPct =
      overallTotalSalesForProfit > 0
        ? Math.round(
            (overallTotalGrossProfit / overallTotalSalesForProfit) * 1000,
          ) / 10
        : 0;

    // True Operating Net Profit = Gross Profit - Damage Cost - Operational Expenses
    // (Free Scheme items are tracked separately so company-sponsored trade offers don't create a false operating loss)
    const operatingNetProfit = this.roundMoney(
      overallTotalGrossProfit - totalDamageLoss - grandTotalExpenses,
    );
    const afterFreeNetProfit = this.roundMoney(
      operatingNetProfit - totalFreeCost,
    );
    const netProfitMarginPct =
      overallTotalSalesForProfit > 0
        ? Math.round((operatingNetProfit / overallTotalSalesForProfit) * 1000) /
          10
        : 0;

    const companyProfits = {
      totalGrossProfit: overallTotalGrossProfit,
      totalProductNetProfit: overallTotalProductNetProfit,
      totalNetProfit: operatingNetProfit,
      afterFreeNetProfit,
      totalSalesAmount: overallTotalSalesForProfit,
      totalCostAmount: overallTotalCostForProfit,
      overallProfitMarginPct,
      netProfitMarginPct,
      topCompany: companyProfitsList[0] || null,
      list: companyProfitsList,
    };

    // -----------------------------------------------------------------------
    // 8. SUPPLIER PAYABLES (Live Snapshot) & BUSINESS HEALTH / P&L
    // -----------------------------------------------------------------------
    const purchaseAggQb = this.purchaseRepository
      .createQueryBuilder('pur')
      .select('pur.companyId', 'companyId')
      .addSelect('SUM(COALESCE(pur.totalAmount, 0))', 'totalPurchase')
      .addSelect('SUM(COALESCE(pur.paidAmount, 0))', 'totalPaidOnInvoice')
      .where('pur.status <> :cancelledPur', {
        cancelledPur: PurchaseStatus.CANCELLED,
      });

    if (query.companyId) {
      purchaseAggQb.andWhere('pur.companyId = :cId', { cId: query.companyId });
    }
    purchaseAggQb.groupBy('pur.companyId');
    const purchaseAggRows = await purchaseAggQb.getRawMany();

    const paymentAggQb = this.companyPaymentRepository
      .createQueryBuilder('cp')
      .select('cp.companyId', 'companyId')
      .addSelect('SUM(COALESCE(cp.amount, 0))', 'totalPayments');
    if (query.companyId) {
      paymentAggQb.andWhere('cp.companyId = :cId', { cId: query.companyId });
    }
    paymentAggQb.groupBy('cp.companyId');
    const paymentAggRows = await paymentAggQb.getRawMany();

    const payByCompany = new Map<number, number>();
    for (const row of paymentAggRows) {
      payByCompany.set(Number(row.companyId), this.safeNum(row.totalPayments));
    }

    let supplierPayable = 0;
    for (const row of purchaseAggRows) {
      const cId = Number(row.companyId);
      const totalPurchase = this.safeNum(row.totalPurchase);
      const paidOnInvoice = this.safeNum(row.totalPaidOnInvoice);
      const ledgerPayments = payByCompany.get(cId) || 0;
      const actualPaid = Math.max(paidOnInvoice, ledgerPayments);
      supplierPayable += Math.max(0, totalPurchase - actualPaid);
    }
    supplierPayable = this.roundMoney(supplierPayable);

    // Operational Leakage = Cash Expenses + Physical Damage Loss (Free Scheme tracked separately)
    const operationalLeakage = this.roundMoney(
      grandTotalExpenses + totalDamageLoss,
    );

    // Measure leakage against Realized Sales (Operating Cost Ratio) & Gross Profit
    const isItemScoped = Boolean(query.companyId || query.productId);
    const pnlNetRealizedSales = isItemScoped
      ? overallTotalSalesForProfit
      : overallTotalSalesForProfit || totalSalesAmount;
    const itemlessSettledSales = isItemScoped
      ? 0
      : this.roundMoney(Math.max(0, totalSalesAmount - overallTotalSalesForProfit));
    const pnlGrossOrderValue = isItemScoped
      ? this.roundMoney(filteredGrossOrderValue)
      : grossOrderValue;
    const pnlReturnedAndCancelledValue = isItemScoped
      ? this.roundMoney(Math.max(0, pnlGrossOrderValue - pnlNetRealizedSales))
      : returnedAndCancelledOrderValue;

    const salesBasis = pnlNetRealizedSales;
    const leakagePct =
      salesBasis > 0
        ? Math.round((operationalLeakage / salesBasis) * 1000) / 10
        : operationalLeakage > 0
          ? 100
          : 0;
    const profitConsumedPct =
      overallTotalGrossProfit > 0
        ? Math.round((operationalLeakage / overallTotalGrossProfit) * 1000) / 10
        : operationalLeakage > 0
          ? 100
          : 0;

    // Balance Sheet Net Working Capital: Inventory (Cost) + Market Receivables (Due) - Supplier Payables
    const netBusinessAsset = totalStockValue;
    const netBusinessWorth = this.roundMoney(
      totalStockValue + pendingCollection - supplierPayable,
    );

    let healthStatus: 'HEALTHY' | 'ATTENTION_NEEDED' | 'HIGH_RISK' | 'CRITICAL' =
      'HEALTHY';
    let healthLabel = 'ভালো অবস্থায় (Healthy)';
    let healthBadgeColor = 'emerald';

    if (
      operatingNetProfit < 0 &&
      (salesBasis > 0 || operationalLeakage > 0)
    ) {
      healthStatus = 'CRITICAL';
      healthLabel = 'ক্ষতির ঝুঁকি / নেট লস (Critical Risk)';
      healthBadgeColor = 'red';
    } else if (leakagePct > 25) {
      healthStatus = 'CRITICAL';
      healthLabel = 'জরুরী পর্যালোচনা প্রয়োজন (Critical Risk)';
      healthBadgeColor = 'red';
    } else if (leakagePct > 15) {
      healthStatus = 'HIGH_RISK';
      healthLabel = 'উচ্চ খরচ ঝুঁকি (High Risk)';
      healthBadgeColor = 'amber';
    } else if (leakagePct > 8) {
      healthStatus = 'ATTENTION_NEEDED';
      healthLabel = 'সতর্কতা প্রয়োজন (Attention Needed)';
      healthBadgeColor = 'yellow';
    }

    const pnl = {
      grossOrderValue: pnlGrossOrderValue,
      returnedAndCancelledValue: pnlReturnedAndCancelledValue,
      netRealizedSales: pnlNetRealizedSales,
      itemlessSettledSales,
      cogs: overallTotalCostForProfit,
      grossProfit: overallTotalGrossProfit,
      grossMarginPct: overallProfitMarginPct,
      freeItemsCost: totalFreeCost,
      freeItemsRetailValue: totalFreeRetailValue,
      damageLossCost: totalDamageLoss,
      damageLossRetailValue: totalDamageRetailValue,
      productNetProfit: overallTotalProductNetProfit,
      operationalExpenses: grandTotalExpenses,
      trueNetProfit: operatingNetProfit,
      afterFreeNetProfit,
      netProfitMarginPct,
    };

    // -----------------------------------------------------------------------
    // 9. SMART INSIGHTS
    // -----------------------------------------------------------------------
    const insights: any[] = [];

    if (companyProfitsList.length > 0 && companyProfitsList[0].grossProfit > 0) {
      insights.push({
        type: 'success',
        title: `সবচেয়ে বেশি লাভ করা কোম্পানি: ${companyProfitsList[0].companyName}`,
        description: `বিক্রি ৳ ${companyProfitsList[0].totalSalesAmount.toLocaleString('en-IN')}, মোট লাভ ৳ ${companyProfitsList[0].grossProfit.toLocaleString('en-IN')} (মার্জিন ${companyProfitsList[0].profitMarginPct}%)।`,
      });
    }

    insights.push({
      type: operatingNetProfit >= 0 ? 'success' : 'danger',
      title:
        operatingNetProfit >= 0
          ? 'ব্যবসার আসল নিট লাভ (খরচ ও ড্যামেজ বাদে)'
          : 'অপারেটিং ক্ষতির সতর্কতা (খরচ লাভের চেয়ে বেশি)',
      description: `মোট লাভ ৳ ${overallTotalGrossProfit.toLocaleString('en-IN')} থেকে ড্যামেজ (৳ ${totalDamageLoss.toLocaleString('en-IN')}) ও গাড়ি/বেতন/খরচ (৳ ${grandTotalExpenses.toLocaleString('en-IN')}) বাদ দিয়ে হাতে নিট লাভ ৳ ${operatingNetProfit.toLocaleString('en-IN')} (${netProfitMarginPct}%)।`,
    });

    const routeBreakdown = Array.from(routeExpenseMap.entries())
      .map(([name, amount]) => ({ name, amount: this.roundMoney(amount) }))
      .sort((a, b) => b.amount - a.amount);
    if (routeBreakdown.length > 0 && routeBreakdown[0].amount > 0) {
      insights.push({
        type: 'warning',
        title: 'সর্বোচ্চ খরচকারী রুট (Top Spending Route)',
        description: `রুট "${routeBreakdown[0].name}" তে সর্বাধিক মোট ৳ ${routeBreakdown[0].amount.toLocaleString('en-IN')} খরচ হয়েছে।`,
      });
    }

    const personBreakdown = Array.from(personExpenseMap.entries())
      .map(([name, amount]) => ({ name, amount: this.roundMoney(amount) }))
      .sort((a, b) => b.amount - a.amount);
    if (personBreakdown.length > 0 && personBreakdown[0].amount > 0) {
      insights.push({
        type: 'info',
        title: 'সর্বোচ্চ ডেলিভারি খরচকারী কর্মী',
        description: `ডেলিভারি কর্মী "${personBreakdown[0].name}" মোট ৳ ${personBreakdown[0].amount.toLocaleString('en-IN')} খরচ করেছেন।`,
      });
    }

    if (totalDamageLoss > grandTotalExpenses && totalDamageLoss > 0) {
      insights.push({
        type: 'danger',
        title: 'ড্যামেজ ক্ষতি সর্বোচ্চ সতর্কবার্তা',
        description: `ড্যামেজ জনিত ক্রয়মূল্য ক্ষতি (৳ ${totalDamageLoss.toLocaleString('en-IN')}) মোট অপারেটিং খরচের (৳ ${grandTotalExpenses.toLocaleString('en-IN')}) চেয়ে বেশি!`,
      });
    } else if (totalDamageLoss > 0) {
      insights.push({
        type: 'warning',
        title: 'ড্যামেজ ক্ষতির প্রভাব',
        description: `মোট ${totalDamageQty} টি পণ্যে ৳ ${totalDamageLoss.toLocaleString('en-IN')} ক্রয়মূল্যের ক্ষতি হয়েছে (বিক্রয়মূল্য ৳ ${totalDamageRetailValue.toLocaleString('en-IN')})।`,
      });
    }

    if (totalFreeCost > 0) {
      insights.push({
        type: 'info',
        title: 'ফ্রি প্রোডাক্ট প্রদান ট্র্যাকিং',
        description: `এই সময়সীমায় মোট ${totalFreeQty} পিস ফ্রি পণ্য (ক্রয়মূল্য ৳ ${totalFreeCost.toLocaleString('en-IN')}, বিক্রয়মূল্য ৳ ${totalFreeRetailValue.toLocaleString('en-IN')}) সরবরাহ করা হয়েছে।`,
      });
    }

    insights.push({
      type: collectionEfficiencyPct >= 85 ? 'success' : 'warning',
      title: 'ক্যাশ কালেকশন দক্ষতা',
      description: `পিরিয়ডের বিক্রয় থেকে নগদ আদায় ${collectionEfficiencyPct}% (৳ ${salesCashCollected.toLocaleString('en-IN')}) এবং পুরোনো বাকি আদায় ৳ ${oldDueCollected.toLocaleString('en-IN')}। মোট লাইভ বকেয়া ৳ ${pendingCollection.toLocaleString('en-IN')}।`,
    });

    // -----------------------------------------------------------------------
    // 10. CHARTS DATA PREPARATION
    // -----------------------------------------------------------------------
    const expenseTrend = Array.from(dateExpenseMap.entries())
      .map(([date, val]) => ({ date, ...val }))
      .sort((a, b) => a.date.localeCompare(b.date));

    const allTrendDates = new Set<string>([
      ...dateSalesMap.keys(),
      ...dateProfitMap.keys(),
      ...dateExpenseMap.keys(),
      ...dateFreeCostMap.keys(),
      ...dateDamageCostMap.keys(),
    ]);
    const dailyTrend = Array.from(allTrendDates)
      .filter((d) => d !== 'Unknown')
      .sort((a, b) => a.localeCompare(b))
      .map((date) => {
        const daySales = this.roundMoney(dateSalesMap.get(date) || 0);
        const dayGrossProfit = this.roundMoney(dateProfitMap.get(date) || 0);
        const dayExpense = this.roundMoney(
          dateExpenseMap.get(date)?.total || 0,
        );
        const dayFreeCost = this.roundMoney(dateFreeCostMap.get(date) || 0);
        const dayDamageCost = this.roundMoney(dateDamageCostMap.get(date) || 0);
        return {
          date,
          sales: daySales,
          grossProfit: dayGrossProfit,
          expenses: dayExpense,
          netProfit: this.roundMoney(
            dayGrossProfit - dayExpense - dayFreeCost - dayDamageCost,
          ),
        };
      });

    const totalCategorySum = Math.max(1, grandTotalExpenses);
    const expenseCategoryPie = [
      {
        category: 'ভ্যান ভাড়া (Van Rent)',
        amount: this.roundMoney(totalVanRent),
        percentage: Math.round((totalVanRent / totalCategorySum) * 100),
      },
      {
        category: 'বেতন (Salary)',
        amount: this.roundMoney(totalSalary),
        percentage: Math.round((totalSalary / totalCategorySum) * 100),
      },
      {
        category: 'ফুয়েল/তেল (Fuel)',
        amount: this.roundMoney(totalFuel),
        percentage: Math.round((totalFuel / totalCategorySum) * 100),
      },
      {
        category: 'খাবার (Food)',
        amount: this.roundMoney(totalFood),
        percentage: Math.round((totalFood / totalCategorySum) * 100),
      },
      {
        category: 'অন্যান্য (Other Expenses)',
        amount: this.roundMoney(totalOtherExpenses),
        percentage: Math.round((totalOtherExpenses / totalCategorySum) * 100),
      },
    ].filter((item) => item.amount > 0);

    const operationalLeakageBreakdown = [
      { name: 'ডেলিভারি খরচ (ভ্যান/বেতন/তেল)', amount: grandTotalExpenses },
      { name: 'ড্যামেজ ক্ষতি (Damage Cost)', amount: totalDamageLoss },
      { name: 'ফ্রি/স্কিম পণ্য (তথ্যসূত্র)', amount: totalFreeCost },
    ];

    const companyProfitBreakdown = companyProfitsList.map((c) => ({
      companyName: c.companyName,
      sales: c.totalSalesAmount,
      cost: c.totalCostAmount,
      grossProfit: c.grossProfit,
      netProfit: c.netProfit,
      marginPct: c.profitMarginPct,
    }));

    return {
      inventory: {
        totalStockQty,
        totalStockValue,
        currentStockWorth,
        lowStockCount,
        outOfStockCount,
        list: inventoryList,
      },
      sales: {
        totalSalesAmount,
        grossOrderValue,
        returnedAndCancelledOrderValue,
        totalOrders: totalOrdersCount,
        pendingOrdersCount,
        pendingOrderValue,
        list: salesList,
      },
      companyProfits,
      pnl,
      collections: {
        totalCollectedCash,
        salesCashCollected,
        oldDueCollected,
        totalBatchCashDeposited: this.roundMoney(totalBatchCashDeposited),
        periodDueGenerated,
        pendingCollection,
        collectionEfficiencyPct,
        list: collectionsList,
      },
      expenses: {
        totalExpenses: grandTotalExpenses,
        vanRent: this.roundMoney(totalVanRent),
        salary: this.roundMoney(totalSalary),
        fuel: this.roundMoney(totalFuel),
        food: this.roundMoney(totalFood),
        otherExpenses: this.roundMoney(totalOtherExpenses),
        breakdownByRoute: routeBreakdown,
        breakdownByPerson: personBreakdown,
        list: expenseList,
      },
      freeItems: {
        totalQty: totalFreeQty,
        totalCost: totalFreeCost,
        totalRetailValue: totalFreeRetailValue,
        list: freeItemsList,
      },
      damage: {
        totalQty: totalDamageQty,
        totalLossValue: totalDamageLoss,
        totalRetailValue: totalDamageRetailValue,
        list: damageList,
      },
      businessHealth: {
        netBusinessWorth,
        netBusinessAsset,
        marketReceivables: pendingCollection,
        supplierPayable,
        operationalLeakage,
        leakagePct,
        profitConsumedPct,
        status: healthStatus,
        label: healthLabel,
        badgeColor: healthBadgeColor,
      },
      insights,
      charts: {
        expenseTrend,
        dailyTrend,
        expenseCategoryPie,
        operationalLeakageBreakdown,
        routeWiseExpense: routeBreakdown,
        deliveryPersonExpense: personBreakdown,
        companyProfitBreakdown,
      },
      filters: {
        preset,
        startDate,
        endDate,
      },
    };
  }
}
