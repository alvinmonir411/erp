import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Product } from '../products/entities/product.entity';
import { Order, OrderItem } from '../orders/entities/order.entity';
import { OrderStatus } from '../orders/orders.constants';
import { DispatchBatch } from '../delivery-ops/entities/dispatch-batch.entity';
import { DispatchBatchExpense } from '../delivery-ops/entities/dispatch-batch-expense.entity';
import { DamageRecord } from '../delivery-ops/entities/damage-record.entity';
import { Due } from '../dues/entities/due.entity';
import { DueCollection, CollectionStatus } from '../dues/entities/due-collection.entity';
import { getBDDateRangeForPeriod, getBDTodayString } from '../../common/utils/date.utils';

export interface BusinessOverviewQuery {
  datePreset?: string;
  startDate?: string;
  endDate?: string;
  routeId?: number;
  deliveryManId?: string;
  companyId?: number;
  productId?: number;
  allowedRouteIds?: number[];
}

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
    private readonly dataSource: DataSource,
  ) {}

  private parseDateRange(query: BusinessOverviewQuery) {
    const preset = query.datePreset || 'this_month';
    const today = getBDTodayString();
    const shiftDate = (date: string, days: number) => {
      const value = new Date(`${date}T12:00:00Z`);
      value.setUTCDate(value.getUTCDate() + days);
      return value.toISOString().slice(0, 10);
    };

    if (preset === 'custom') {
      if (!query.startDate || !query.endDate || !/^\d{4}-\d{2}-\d{2}$/.test(query.startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(query.endDate) || query.startDate > query.endDate) {
        throw new BadRequestException('Custom date range requires valid startDate and endDate, with startDate on or before endDate.');
      }
      return { startDate: query.startDate, endDate: query.endDate, preset };
    }
    if (preset === 'all_time') {
      return { startDate: undefined, endDate: undefined, preset };
    }
    if (preset === 'today') {
      return { startDate: today, endDate: today, preset };
    }
    if (preset === 'yesterday') {
      const yesterday = shiftDate(today, -1);
      return { startDate: yesterday, endDate: yesterday, preset };
    }
    if (preset === '7days' || preset === '30days') {
      const days = preset === '7days' ? 6 : 29;
      return { startDate: shiftDate(today, -days), endDate: today, preset };
    }

    const period = preset === 'last_month' ? 'last_month' : 'this_month';
    const range = getBDDateRangeForPeriod(period);
    return {
      startDate: range.startDateStr || undefined,
      endDate: preset === 'last_month' ? range.endDateStr || undefined : today,
      preset,
    };
  }

  private safeNum(val: any): number {
    const n = Number(val);
    return isFinite(n) ? n : 0;
  }

  async getBusinessOverview(query: BusinessOverviewQuery) {
    const { startDate, endDate, preset } = this.parseDateRange(query);

    // 1. INVENTORY SUMMARY
    const prodQb = this.productRepository
      .createQueryBuilder('p')
      .leftJoinAndSelect('p.company', 'company')
      .andWhere('p.isActive = :isActive', { isActive: true });

    if (query.companyId) {
      prodQb.andWhere('p.companyId = :cId', { cId: query.companyId });
    }
    if (query.productId) {
      prodQb.andWhere('p.id = :pId', { pId: query.productId });
    }

    const products = await prodQb.getMany();

    let totalStockQty = 0;
    let totalStockValue = 0;
    let currentStockWorth = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;
    let negativeStockCount = 0;

    const inventoryList = products.map((p) => {
      const qty = this.safeNum(p.currentStock);
      const valuedQty = Math.max(0, qty);
      const buyP = this.safeNum(p.buyPrice);
      const saleP = this.safeNum(p.salePrice);
      const valCost = valuedQty * buyP;
      const valMarket = valuedQty * saleP;
      if (qty < 0) negativeStockCount++;

      totalStockQty += qty;
      totalStockValue += valCost;
      currentStockWorth += valMarket;

      if (qty <= 0) outOfStockCount++;
      else if (qty <= 10) lowStockCount++;

      return {
        id: p.id,
        name: p.name,
        sku: p.sku,
        companyName: p.company?.name || 'N/A',
        currentStock: qty,
        buyPrice: buyP,
        salePrice: saleP,
        stockValueCost: valCost,
        stockValueMarket: valMarket,
      };
    });

    // 2. DISPATCH BATCHES & EXPENSES
    const batchQb = this.batchRepository
      .createQueryBuilder('b')
      .leftJoinAndSelect('b.route', 'route')
      .leftJoinAndSelect('b.deliveryPerson', 'deliveryPerson')
      .leftJoinAndSelect('b.assignedDeliveryMan', 'assignedDeliveryMan')
      .leftJoinAndSelect('b.expenses', 'expenses')
      .andWhere("b.status NOT IN ('CANCELLED', 'DRAFT')");

    if (startDate && endDate) {
      batchQb.andWhere('b.dispatchDate BETWEEN :startDate AND :endDate', {
        startDate,
        endDate,
      });
    }
    if (query.routeId) {
      batchQb.andWhere('b.routeId = :rId', { rId: query.routeId });
    }
    if (query.deliveryManId) {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(query.deliveryManId);
      if (isUuid) {
        batchQb.andWhere('b.assignedDeliveryManId = :dId', { dId: query.deliveryManId });
      } else if (/^\d+$/.test(query.deliveryManId)) {
        batchQb.andWhere('b.deliveryPersonId = :dPersonId', { dPersonId: Number(query.deliveryManId) });
      } else {
        batchQb.andWhere('1 = 0');
      }
    }
    if (query.companyId) {
      batchQb.andWhere('(b.companyId = :cId OR EXISTS (SELECT 1 FROM dispatch_batch_items dbi INNER JOIN products p ON p.id = dbi."productId" WHERE dbi."batchId" = b.id AND p."companyId" = :cId))', { cId: query.companyId });
    }

    if (query.allowedRouteIds) {
      if (query.allowedRouteIds.length === 0) batchQb.andWhere('1 = 0');
      else batchQb.andWhere('b.routeId IN (:...allowedRouteIds)', { allowedRouteIds: query.allowedRouteIds });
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
    const dateExpenseMap = new Map<string, { total: number; vanRent: number; salary: number; fuel: number; food: number; other: number }>();

    let totalSalesFromBatches = 0;
    let totalBatchNetCashDeposited = 0;
    let totalBatchOldDueCollected = 0;
    let totalCollectedCash = 0;

    batches.forEach((batch) => {
      const dateStr = batch.dispatchDate
        ? new Date(batch.dispatchDate).toISOString().split('T')[0]
        : 'Unknown';
      const rName = batch.route?.name || 'Unassigned Route';
      const pName =
        batch.deliveryPerson?.name ||
        batch.assignedDeliveryMan?.name ||
        batch.assignedDeliveryMan?.username ||
        (batch.assignedDeliveryManId ? `Delivery Man (${batch.assignedDeliveryManId.substring(0, 8)})` : 'Unassigned');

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

        if (typeLower.includes('fuel') || nameLower.includes('fuel') || nameLower.includes('তেল')) {
          bFuel += amt;
          totalFuel += amt;
        } else if (typeLower.includes('food') || nameLower.includes('food') || nameLower.includes('খাবার')) {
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
      routeExpenseMap.set(rName, (routeExpenseMap.get(rName) || 0) + batchTotalExp);
      personExpenseMap.set(pName, (personExpenseMap.get(pName) || 0) + batchTotalExp);

      const dEntry = dateExpenseMap.get(dateStr) || { total: 0, vanRent: 0, salary: 0, fuel: 0, food: 0, other: 0 };
      dEntry.total += batchTotalExp;
      dEntry.vanRent += vRent;
      dEntry.salary += sal;
      dEntry.fuel += bFuel;
      dEntry.food += bFood;
      dEntry.other += bOther;
      dateExpenseMap.set(dateStr, dEntry);

      // Financials from batch
      totalSalesFromBatches += this.safeNum(batch.finalSoldValue || batch.grossDispatchedValue);
      totalBatchNetCashDeposited += this.safeNum(batch.totalCollectedAmount);
      totalBatchOldDueCollected += this.safeNum(batch.oldDueCollectedAmount);
    });

    const grandTotalExpenses = totalVanRent + totalSalary + totalFuel + totalFood + totalOtherExpenses;

    // 3. SALES & ORDERS SUMMARY
    const orderQb = this.orderRepository
      .createQueryBuilder('o')
      .leftJoinAndSelect('o.shop', 'shop')
      .leftJoinAndSelect('o.route', 'route');

    if (startDate && endDate) {
      orderQb.andWhere('o.orderDate BETWEEN :startDate AND :endDate', {
        startDate,
        endDate,
      });
    }
    if (query.routeId) {
      orderQb.andWhere('o.routeId = :rId', { rId: query.routeId });
    }
    if (query.deliveryManId) {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(query.deliveryManId);
      if (isUuid) orderQb.andWhere('o.assignedDeliveryManId = :dId', { dId: query.deliveryManId });
      else if (/^\d+$/.test(query.deliveryManId)) orderQb.andWhere('o.deliveryPersonId = :dPersonId', { dPersonId: Number(query.deliveryManId) });
      else orderQb.andWhere('1 = 0');
    }
    if (query.companyId) {
      orderQb.andWhere('(o.companyId = :cId OR EXISTS (SELECT 1 FROM order_items oi INNER JOIN products p ON p.id = oi."productId" WHERE oi."orderId" = o.id AND p."companyId" = :cId))', { cId: query.companyId });
    }
    orderQb.andWhere('o.status IN (:...realizedStatuses)', { realizedStatuses: [OrderStatus.SETTLED, OrderStatus.PARTIAL_DUE] });

    if (query.allowedRouteIds) {
      if (query.allowedRouteIds.length === 0) orderQb.andWhere('1 = 0');
      else orderQb.andWhere('o.routeId IN (:...allowedRouteIds)', { allowedRouteIds: query.allowedRouteIds });
    }

    const orders = await orderQb.getMany();
    const totalOrdersCount = orders.length;
    const totalSalesAmount = orders.reduce((sum, o) => sum + this.safeNum(o.actualSoldAmount), 0);

    const periodOrderCashCollected = orders.reduce(
      (sum, order) => sum + this.safeNum(order.collectedAmount) + this.safeNum(order.advancePaid),
      0,
    );

    const salesList = orders.map((o) => ({
      id: o.id,
      orderNo: `ORD-#${o.id}`,
      date: o.orderDate,
      shopName: o.shop?.name || 'N/A',
      routeName: o.route?.name || 'N/A',
      totalAmount: this.safeNum(o.grandTotal),
      payableAmount: this.safeNum(o.actualSoldAmount),
      status: o.status,
    }));

    // 4. DUES & COLLECTIONS
    const duesQb = this.dueRepository.createQueryBuilder('d')
      .leftJoinAndSelect('d.shop', 'shop')
      .leftJoin('d.order', 'dueOrder')
      .leftJoin('dueOrder.items', 'dueItem')
      .leftJoin('dueItem.product', 'dueProduct');
    // Pending due is a current balance snapshot, so it intentionally ignores the selected period.
    if (query.routeId) duesQb.andWhere('d.routeId = :rId', { rId: query.routeId });
    if (query.companyId) duesQb.andWhere('(dueOrder.companyId = :cId OR dueProduct.companyId = :cId)', { cId: query.companyId });
    if (query.productId) duesQb.andWhere('dueItem.productId = :pId', { pId: query.productId });
    if (query.allowedRouteIds) {
      if (query.allowedRouteIds.length === 0) duesQb.andWhere('1 = 0');
      else duesQb.andWhere('d.routeId IN (:...allowedRouteIds)', { allowedRouteIds: query.allowedRouteIds });
    }

    const dues = await duesQb.getMany();
    const pendingCollection = dues.reduce((sum, d) => sum + this.safeNum(d.remainingDue), 0);

    const dueCollectionsQb = this.dueCollectionRepository
      .createQueryBuilder('collection')
      .leftJoinAndSelect('collection.shop', 'collectionShop')
      .leftJoin('collection.order', 'collectionOrder')
      .leftJoin('collectionOrder.items', 'collectionItem')
      .leftJoin('collectionItem.product', 'collectionProduct')
      .where('collection.status = :approvedStatus', { approvedStatus: CollectionStatus.APPROVED });
    if (startDate && endDate) {
      dueCollectionsQb.andWhere('collection.collectionDate BETWEEN :startDate AND :endDate', { startDate, endDate });
    }
    if (query.routeId) dueCollectionsQb.andWhere('collection.routeId = :rId', { rId: query.routeId });
    if (query.companyId) dueCollectionsQb.andWhere('(collectionOrder.companyId = :cId OR collectionProduct.companyId = :cId)', { cId: query.companyId });
    if (query.productId) dueCollectionsQb.andWhere('collectionItem.productId = :pId', { pId: query.productId });
    if (query.allowedRouteIds) {
      if (query.allowedRouteIds.length === 0) dueCollectionsQb.andWhere('1 = 0');
      else dueCollectionsQb.andWhere('collection.routeId IN (:...allowedRouteIds)', { allowedRouteIds: query.allowedRouteIds });
    }
    const dueCollections = await dueCollectionsQb.getMany();
    const approvedDueCollections = dueCollections.reduce((sum, item) => sum + this.safeNum(item.collectedAmount), 0);
    // Use order-level gross receipts plus approved standalone due collections.
    // Batch net deposits are exposed separately because they already subtract route expenses
    // and may include older dues.
    totalCollectedCash = periodOrderCashCollected + approvedDueCollections + totalBatchOldDueCollected;
    const dueCollectionsList = [
      ...dueCollections.map((item) => ({
      id: item.id,
      date: item.collectionDate,
      shopName: item.shop?.name || 'N/A',
      routeId: item.routeId,
      amount: this.safeNum(item.collectedAmount),
      status: item.status,
      note: item.note || '',
      })),
      ...orders.filter((order) => this.safeNum(order.collectedAmount) + this.safeNum(order.advancePaid) > 0).map((order) => ({
        id: `order-cash-${order.id}`,
        date: order.orderDate,
        shopName: order.shop?.name || 'N/A',
        routeId: order.routeId,
        amount: this.safeNum(order.collectedAmount) + this.safeNum(order.advancePaid),
        status: 'ORDER_PAYMENT',
        note: `Order #${order.id} (settlement + advance)`,
      })),
      ...batches.filter((batch) => this.safeNum(batch.oldDueCollectedAmount) > 0).map((batch) => ({
        id: `batch-old-due-${batch.id}`,
        date: batch.dispatchDate,
        shopName: 'Previous dues collected in dispatch batch',
        routeId: batch.routeId,
        amount: this.safeNum(batch.oldDueCollectedAmount),
        status: 'BATCH_SETTLED',
        note: batch.batchNo,
      })),
    ];
    const collectionEfficiencyPct = totalSalesAmount > 0
      ? Math.min(100, Math.round((periodOrderCashCollected / totalSalesAmount) * 100))
      : 0;

    // 5. FREE ITEMS SUMMARY
    const freeQb = this.orderItemRepository
      .createQueryBuilder('fi')
      .leftJoinAndSelect('fi.product', 'product')
      .leftJoinAndSelect('fi.order', 'order')
      .leftJoinAndSelect('order.shop', 'shop')
      .leftJoinAndSelect('order.route', 'route')
      .where('fi.freeQuantity > 0')
      .andWhere("order.status <> 'CANCELLED'");

    if (startDate && endDate) {
      freeQb.andWhere('order.orderDate BETWEEN :startDate AND :endDate', {
        startDate,
        endDate,
      });
    }
    if (query.routeId) {
      freeQb.andWhere('order.routeId = :rId', { rId: query.routeId });
    }
    if (query.deliveryManId) {
      freeQb.andWhere('order.assignedDeliveryManId = :dId', { dId: query.deliveryManId });
    }
    if (query.productId) freeQb.andWhere('fi.productId = :pId', { pId: query.productId });
    if (query.companyId) freeQb.andWhere('(product.companyId = :cId OR order.companyId = :cId)', { cId: query.companyId });

    if (query.allowedRouteIds) {
      if (query.allowedRouteIds.length === 0) freeQb.andWhere('1 = 0');
      else freeQb.andWhere('order.routeId IN (:...allowedRouteIds)', { allowedRouteIds: query.allowedRouteIds });
    }

    const freeItems = await freeQb.getMany();
    let totalFreeQty = 0;
    let totalFreeCost = 0;

    const freeItemsList = freeItems.map((fi) => {
      const netQty = Math.max(0, this.safeNum(fi.freeQuantity) - this.safeNum(fi.returnedFreeQuantity));
      const unitPrice = this.safeNum(fi.product?.buyPrice);
      const val = netQty * unitPrice;

      totalFreeQty += netQty;
      totalFreeCost += val;

      return {
        id: fi.id,
        date: fi.order?.orderDate || 'N/A',
        productName: fi.product?.name || 'N/A',
        shopName: fi.order?.shop?.name || 'N/A',
        routeName: fi.order?.route?.name || 'N/A',
        freeQuantity: netQty,
        unitPrice,
        totalValue: val,
      };
    });

    // 6. DAMAGE SUMMARY
    const damageQb = this.damageRepository
      .createQueryBuilder('dmg')
      .leftJoinAndSelect('dmg.product', 'product')
      .leftJoinAndSelect('dmg.route', 'route')
      .leftJoinAndSelect('dmg.shop', 'shop')
      .leftJoinAndSelect('dmg.assignedDeliveryMan', 'assignedDeliveryMan')
      .leftJoinAndSelect('dmg.order', 'damageOrder');

    if (startDate && endDate) {
      const startUtc = new Date(`${startDate}T00:00:00+06:00`);
      const endExclusiveUtc = new Date(new Date(`${endDate}T00:00:00+06:00`).getTime() + 24 * 60 * 60 * 1000);
      damageQb.andWhere('dmg.createdAt >= :startUtc AND dmg.createdAt < :endExclusiveUtc', { startUtc, endExclusiveUtc });
    }
    if (query.routeId) {
      damageQb.andWhere('(dmg.routeId = :rId OR damageOrder.routeId = :rId)', { rId: query.routeId });
    }
    if (query.deliveryManId) {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(query.deliveryManId);
      if (isUuid) damageQb.andWhere('(dmg.assignedDeliveryManId = :dId OR damageOrder.assignedDeliveryManId = :dId)', { dId: query.deliveryManId });
      else if (/^\d+$/.test(query.deliveryManId)) damageQb.andWhere('damageOrder.deliveryPersonId = :dPersonId', { dPersonId: Number(query.deliveryManId) });
      else damageQb.andWhere('1 = 0');
    }
    if (query.productId) damageQb.andWhere('dmg.productId = :pId', { pId: query.productId });
    if (query.companyId) damageQb.andWhere('(dmg.companyId = :cId OR product.companyId = :cId OR damageOrder.companyId = :cId)', { cId: query.companyId });

    if (query.allowedRouteIds) {
      if (query.allowedRouteIds.length === 0) damageQb.andWhere('1 = 0');
      else damageQb.andWhere('dmg.routeId IN (:...allowedRouteIds)', { allowedRouteIds: query.allowedRouteIds });
    }

    const damages = await damageQb.getMany();
    let totalDamageQty = 0;
    let totalDamageLoss = 0;

    const damageList = damages.map((d) => {
      const qty = this.safeNum(d.quantity);
      const price = this.safeNum(d.product?.buyPrice);
      const loss = qty * price;

      totalDamageQty += qty;
      totalDamageLoss += loss;

      return {
        id: d.id,
        date: d.createdAt ? new Date(d.createdAt).toISOString().split('T')[0] : 'N/A',
        productName: d.product?.name || 'N/A',
        routeName: d.route?.name || 'N/A',
        shopName: d.shop?.name || 'N/A',
        quantity: qty,
        unitPrice: price,
        lossValue: loss,
        reason: d.reason || 'Damaged product',
      };
    });

    // 7. COMPANY-WISE PROFIT & PERFORMANCE ANALYTICS
    const orderItemsQb = this.orderItemRepository
      .createQueryBuilder('item')
      .leftJoinAndSelect('item.product', 'product')
      .leftJoinAndSelect('product.company', 'productCompany')
      .leftJoinAndSelect('item.order', 'order')
      .leftJoinAndSelect('order.company', 'orderCompany')
      .where('order.status IN (:...realizedStatuses)', { realizedStatuses: [OrderStatus.SETTLED, OrderStatus.PARTIAL_DUE] });

    if (startDate && endDate) {
      orderItemsQb.andWhere('order.orderDate BETWEEN :startDate AND :endDate', {
        startDate,
        endDate,
      });
    }
    if (query.routeId) {
      orderItemsQb.andWhere('order.routeId = :rId', { rId: query.routeId });
    }
    if (query.deliveryManId) {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(query.deliveryManId);
      if (isUuid) orderItemsQb.andWhere('order.assignedDeliveryManId = :dId', { dId: query.deliveryManId });
      else if (/^\d+$/.test(query.deliveryManId)) orderItemsQb.andWhere('order.deliveryPersonId = :dPersonId', { dPersonId: Number(query.deliveryManId) });
      else orderItemsQb.andWhere('1 = 0');
    }
    if (query.companyId) {
      orderItemsQb.andWhere(
        '(product.companyId = :cId OR order.companyId = :cId)',
        { cId: query.companyId },
      );
    }
    if (query.productId) {
      orderItemsQb.andWhere('item.productId = :pId', { pId: query.productId });
    }

    if (query.allowedRouteIds) {
      if (query.allowedRouteIds.length === 0) orderItemsQb.andWhere('1 = 0');
      else orderItemsQb.andWhere('order.routeId IN (:...allowedRouteIds)', { allowedRouteIds: query.allowedRouteIds });
    }

    const orderItems = await orderItemsQb.getMany();

    // Map company free items and damages
    const companyFreeCostMap = new Map<number, number>();
    freeItems.forEach((fi) => {
      const cId = fi.product?.companyId || fi.order?.companyId || 0;
      const netQty = Math.max(0, this.safeNum(fi.freeQuantity) - this.safeNum(fi.returnedFreeQuantity));
      const unitPrice = this.safeNum(fi.product?.buyPrice);
      const val = netQty * unitPrice;
      companyFreeCostMap.set(cId, (companyFreeCostMap.get(cId) || 0) + val);
    });

    const companyDamageLossMap = new Map<number, number>();
    damages.forEach((d) => {
      const cId = d.product?.companyId || d.companyId || 0;
      const qty = this.safeNum(d.quantity);
      const price = this.safeNum(d.product?.buyPrice);
      const loss = qty * price;
      companyDamageLossMap.set(cId, (companyDamageLossMap.get(cId) || 0) + loss);
    });

    const companyMap = new Map<number, any>();
    const orderSetByCompany = new Map<number, Set<number>>();

    orderItems.forEach((item) => {
      const company = item.product?.company || item.order?.company;
      const companyId = company?.id || item.product?.companyId || item.order?.companyId || 0;
      const companyName = company?.name || (companyId ? `Company #${companyId}` : 'General / Other');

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

      // A zero delivered quantity is a real full return/damage, not a missing value.
      const soldQty = Math.max(0, this.safeNum(item.deliveredPaidQuantity));
      const lineTotal = this.safeNum(item.lineTotal);
      const unitPrice = this.safeNum(item.unitPrice) > 0 ? this.safeNum(item.unitPrice) : this.safeNum(item.product?.salePrice);
      const effectiveUnitPrice = this.safeNum(item.quantity) > 0 ? lineTotal / this.safeNum(item.quantity) : unitPrice;
      const grossItemRevenue = soldQty * effectiveUnitPrice;
      const orderSubtotal = this.safeNum(item.order?.subtotal);
      const invoiceDiscount = this.safeNum(item.order?.discountAmount);
      const discountFactor = orderSubtotal > 0 ? Math.max(0, 1 - invoiceDiscount / orderSubtotal) : 1;
      const revenue = grossItemRevenue * discountFactor;
      const buyPrice = this.safeNum(item.product?.buyPrice);
      const cost = soldQty * buyPrice;
      const itemProfit = revenue - cost;

      cData.totalSoldQty += soldQty;
      cData.totalSalesAmount += revenue;
      cData.totalCostAmount += cost;
      cData.grossProfit += itemProfit;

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
            salePrice: unitPrice,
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

    let overallTotalGrossProfit = 0;
    let overallTotalNetProfit = 0;
    let overallTotalSalesForProfit = 0;
    let overallTotalCostForProfit = 0;

    const companyProfitsList = Array.from(companyMap.values()).map((cData) => {
      cData.totalOrders = (orderSetByCompany.get(cData.companyId) || new Set()).size;
      cData.freeItemLoss = companyFreeCostMap.get(cData.companyId) || 0;
      cData.damageLoss = companyDamageLossMap.get(cData.companyId) || 0;
      cData.netProfit = cData.grossProfit - (cData.freeItemLoss + cData.damageLoss);
      cData.profitMarginPct = cData.totalSalesAmount > 0
        ? Math.round((cData.grossProfit / cData.totalSalesAmount) * 1000) / 10
        : 0;

      overallTotalGrossProfit += cData.grossProfit;
      overallTotalNetProfit += cData.netProfit;
      overallTotalSalesForProfit += cData.totalSalesAmount;
      overallTotalCostForProfit += cData.totalCostAmount;

      const topProducts = Array.from(cData.productBreakdown.values())
        .map((p: any) => ({
          ...p,
          profitMarginPct: p.revenue > 0 ? Math.round((p.profit / p.revenue) * 1000) / 10 : 0,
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
    }).sort((a, b) => b.grossProfit - a.grossProfit);

    const overallProfitMarginPct = overallTotalSalesForProfit > 0
      ? Math.round((overallTotalGrossProfit / overallTotalSalesForProfit) * 1000) / 10
      : 0;

    const totalFreeAndDamageCost = totalFreeCost + totalDamageLoss;
    const operatingNetProfit = overallTotalGrossProfit - totalFreeAndDamageCost - grandTotalExpenses;
    const companyProfits = {
      totalGrossProfit: overallTotalGrossProfit,
      totalNetProfit: operatingNetProfit,
      totalProductNetProfit: overallTotalNetProfit,
      totalOperatingExpenses: grandTotalExpenses,
      totalSalesAmount: overallTotalSalesForProfit,
      totalCostAmount: overallTotalCostForProfit,
      overallProfitMarginPct,
      topCompany: companyProfitsList[0] || null,
      list: companyProfitsList,
    };

    // 8. BUSINESS HEALTH CALCULATIONS
    const operationalLeakage = grandTotalExpenses + totalDamageLoss + totalFreeCost;
    const leakagePct = totalSalesAmount > 0
      ? Math.round((operationalLeakage / totalSalesAmount) * 1000) / 10
      : 0;
    // Inventory at cost is a live balance-sheet snapshot, not a period profit metric.
    const netBusinessWorth = totalStockValue;
    const netBusinessAsset = totalStockValue;

    let healthStatus: 'HEALTHY' | 'ATTENTION_NEEDED' | 'HIGH_RISK' | 'CRITICAL' = 'HEALTHY';
    let healthLabel = 'সন্তুষ্টজনক (Healthy)';
    let healthBadgeColor = 'emerald';

    if (leakagePct > 20) {
      healthStatus = 'CRITICAL';
      healthLabel = 'জরুরী পর্যালোচনা প্রয়োজন (Critical Risk)';
      healthBadgeColor = 'red';
    } else if (leakagePct > 10) {
      healthStatus = 'HIGH_RISK';
      healthLabel = 'উচ্চ ঝুঁকি (High Risk)';
      healthBadgeColor = 'amber';
    } else if (leakagePct > 5) {
      healthStatus = 'ATTENTION_NEEDED';
      healthLabel = 'সতর্কতা প্রয়োজন (Attention Needed)';
      healthBadgeColor = 'yellow';
    }

    // 9. GENERATE SMART INSIGHTS
    const insights: any[] = [];

    // Highest profit generating company
    if (companyProfitsList.length > 0 && companyProfitsList[0].grossProfit > 0) {
      insights.push({
        type: 'success',
        title: `সর্বোচ্চ লাভজনক কোম্পানি: ${companyProfitsList[0].companyName}`,
        description: `এই কোম্পানি থেকে মোট বিক্রয় ৳ ${companyProfitsList[0].totalSalesAmount.toLocaleString('en-IN')}, মোট লাভ ৳ ${companyProfitsList[0].grossProfit.toLocaleString('en-IN')} (প্রকৃত লাভ ৳ ${companyProfitsList[0].netProfit.toLocaleString('en-IN')}, মার্জিন ${companyProfitsList[0].profitMarginPct}%)।`,
      });
    }

    // Highest expense route
    const routeBreakdown = Array.from(routeExpenseMap.entries())
      .map(([name, amount]) => ({ name, amount }))
      .sort((a, b) => b.amount - a.amount);
    if (routeBreakdown.length > 0 && routeBreakdown[0].amount > 0) {
      insights.push({
        type: 'warning',
        title: 'সর্বোচ্চ খরচকারী রুট (Top Spending Route)',
        description: `রুট "${routeBreakdown[0].name}" তে সর্বাধিক মোট ৳ ${routeBreakdown[0].amount.toLocaleString('en-IN')} খরচ হয়েছে।`,
      });
    }

    // Highest expense person
    const personBreakdown = Array.from(personExpenseMap.entries())
      .map(([name, amount]) => ({ name, amount }))
      .sort((a, b) => b.amount - a.amount);
    if (personBreakdown.length > 0 && personBreakdown[0].amount > 0) {
      insights.push({
        type: 'info',
        title: 'সর্বোচ্চ ডেলিভারি খরচকারী কর্মী',
        description: `ডেলিভারি ম্যান/ম্যানুয়াল "${personBreakdown[0].name}" মোট ৳ ${personBreakdown[0].amount.toLocaleString('en-IN')} খরচ করেছেন।`,
      });
    }

    // Damage loss insight
    if (totalDamageLoss > grandTotalExpenses && totalDamageLoss > 0) {
      insights.push({
        type: 'danger',
        title: 'ড্যামেজ ক্ষতি সর্বোচ্চ সতর্কবার্তা',
        description: `ড্যামেজ জনিত ক্ষতি (৳ ${totalDamageLoss.toLocaleString('en-IN')}) মোট অপারেটিং খরচের (৳ ${grandTotalExpenses.toLocaleString('en-IN')}) চেয়ে বেশি!`,
      });
    } else if (totalDamageLoss > 0) {
      insights.push({
        type: 'warning',
        title: 'ড্যামেজ ক্ষতির প্রভাব',
        description: `মোট ${totalDamageQty} টি পণ্যে মোট ৳ ${totalDamageLoss.toLocaleString('en-IN')} টাকার ক্ষতি হয়েছে।`,
      });
    }

    // Free Items insight
    if (totalFreeCost > 0) {
      insights.push({
        type: 'info',
        title: 'ফ্রি প্রোডাক্ট প্রদান ট্র্যাকিং',
        description: `এই সময়সীমায় মোট ${totalFreeQty} পিস পণ্য (মুল্য ৳ ${totalFreeCost.toLocaleString('en-IN')}) ফ্রি হিসেবে সরবরাহ করা হয়েছে।`,
      });
    }

    // Collection efficiency insight
    insights.push({
      type: collectionEfficiencyPct >= 90 ? 'success' : 'warning',
      title: 'ক্যাশ কালেকশন দক্ষতা',
      description: `বর্তমান কালেকশন দক্ষতা ${collectionEfficiencyPct}%। বকেয়া/ডিউ পরিমাণ ৳ ${pendingCollection.toLocaleString('en-IN')}।`,
    });

    // Health overall insight
    insights.push({
      type: healthStatus === 'HEALTHY' ? 'success' : healthStatus === 'ATTENTION_NEEDED' ? 'warning' : 'danger',
      title: `ব্যবসার বর্তমান স্বাস্থ্য: ${healthLabel}`,
      description: `নির্বাচিত সময়ের বিক্রয়ের তুলনায় অপারেটিং খরচ ও পণ্য ক্ষতির হার ${leakagePct}% (মোট ৳ ${operationalLeakage.toLocaleString('en-IN')})।`,
    });

    // 10. CHARTS DATA PREPARATION
    const expenseTrend = Array.from(dateExpenseMap.entries())
      .map(([date, val]) => ({ date, ...val }))
      .sort((a, b) => a.date.localeCompare(b.date));

    const totalCategorySum = Math.max(1, grandTotalExpenses);
    const expenseCategoryPie = [
      { category: 'ভ্যান ভাড়া (Van Rent)', amount: totalVanRent, percentage: Math.round((totalVanRent / totalCategorySum) * 100) },
      { category: 'বেতন (Salary)', amount: totalSalary, percentage: Math.round((totalSalary / totalCategorySum) * 100) },
      { category: 'ফুয়েল/তেল (Fuel)', amount: totalFuel, percentage: Math.round((totalFuel / totalCategorySum) * 100) },
      { category: 'খাবার (Food)', amount: totalFood, percentage: Math.round((totalFood / totalCategorySum) * 100) },
      { category: 'অন্যান্য (Other Expenses)', amount: totalOtherExpenses, percentage: Math.round((totalOtherExpenses / totalCategorySum) * 100) },
    ].filter((item) => item.amount > 0);

    const operationalLeakageBreakdown = [
      { name: 'ডেলিভারি খরচ (Expenses)', amount: grandTotalExpenses },
      { name: 'ড্যামেজ ক্ষতি (Damage Loss)', amount: totalDamageLoss },
      { name: 'ফ্রি মালামাল মুল্য (Free Items)', amount: totalFreeCost },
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
        negativeStockCount,
        list: inventoryList,
      },
      sales: {
        totalSalesAmount,
        totalOrders: totalOrdersCount,
        list: salesList,
      },
      companyProfits,
      collections: {
        totalCollectedCash,
        batchNetCashDeposited: totalBatchNetCashDeposited,
        approvedDueCollections,
        pendingCollection,
        collectionEfficiencyPct,
        list: dueCollectionsList,
      },
      expenses: {
        totalExpenses: grandTotalExpenses,
        vanRent: totalVanRent,
        salary: totalSalary,
        fuel: totalFuel,
        food: totalFood,
        otherExpenses: totalOtherExpenses,
        breakdownByRoute: routeBreakdown,
        breakdownByPerson: personBreakdown,
        list: expenseList,
      },
      freeItems: {
        totalQty: totalFreeQty,
        totalCost: totalFreeCost,
        list: freeItemsList,
      },
      damage: {
        totalQty: totalDamageQty,
        totalLossValue: totalDamageLoss,
        list: damageList,
      },
      businessHealth: {
        netBusinessWorth,
        netBusinessAsset,
        operationalLeakage,
        leakagePct,
        status: healthStatus,
        label: healthLabel,
        badgeColor: healthBadgeColor,
      },
      insights,
      charts: {
        expenseTrend,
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
