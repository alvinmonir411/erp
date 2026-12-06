import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, Brackets } from 'typeorm';
import { Order, OrderItem } from '../orders/entities/order.entity';
import { DamageRecord } from '../delivery-ops/entities/damage-record.entity';
import { Product } from '../products/entities/product.entity';
import { OrderStatus } from '../orders/orders.constants';
import { getBDDayRange, isTodayBDDate, getBDTodayString, getBDMonthRange } from '../../common/utils/date.utils';
import { Role } from '../../common/enums/role.enum';

@Injectable()
export class ReportsService {
  constructor(
    @InjectRepository(Order)
    private readonly ordersRepository: Repository<Order>,
    @InjectRepository(OrderItem)
    private readonly orderItemsRepository: Repository<OrderItem>,
    @InjectRepository(DamageRecord)
    private readonly damageRecordRepository: Repository<DamageRecord>,
    private readonly dataSource: DataSource,
  ) {}

  async getFreeQuantityReport(filters: any, user?: any) {
    const qb = this.orderItemsRepository
      .createQueryBuilder('item')
      .leftJoinAndSelect('item.product', 'product')
      .leftJoinAndSelect('product.company', 'productCompany')
      .leftJoinAndSelect('item.order', 'order')
      .leftJoinAndSelect('order.company', 'company')
      .leftJoinAndSelect('order.route', 'route')
      .leftJoinAndSelect('order.shop', 'shop')
      .leftJoinAndSelect('order.assignedDeliveryMan', 'assignedDeliveryMan')
      .where('item.freeQuantity > 0');

    if (user && user.role === Role.SR) {
      qb.andWhere('order.createdById = :userId', {
        userId: user.id || user.sub,
      });
    }

    // Apply Date Filters
    if (filters.dateMode === 'Today') {
      qb.andWhere('order.orderDate = :today', {
        today: getBDTodayString(),
      });
    } else if (filters.dateMode === 'This Month') {
      const { startDateStr, endDateStr } = getBDMonthRange();
      qb.andWhere('order.orderDate BETWEEN :fromDate AND :toDate', {
        fromDate: startDateStr,
        toDate: endDateStr,
      });
    } else if (filters.dateMode === 'Selected Date' && filters.date) {
      qb.andWhere('order.orderDate = :date', { date: filters.date });
    } else if (
      filters.dateMode === 'Date Range' &&
      filters.fromDate &&
      filters.toDate
    ) {
      qb.andWhere('order.orderDate BETWEEN :fromDate AND :toDate', {
        fromDate: filters.fromDate,
        toDate: filters.toDate,
      });
    }
    // If 'All Time' or 'All', no date filter is added

    if (filters.companyId) {
      qb.andWhere('product.companyId = :companyId', {
        companyId: filters.companyId,
      });
    }
    if (filters.routeId) {
      qb.andWhere('order.routeId = :routeId', { routeId: filters.routeId });
    }
    if (filters.shopId) {
      qb.andWhere('order.shopId = :shopId', { shopId: filters.shopId });
    }
    if (filters.deliveryManId) {
      qb.andWhere('order.assignedDeliveryManId = :deliveryManId', {
        deliveryManId: filters.deliveryManId,
      });
    }
    if (filters.productId) {
      qb.andWhere('item.productId = :productId', {
        productId: filters.productId,
      });
    }
    if (filters.orderStatus) {
      qb.andWhere('order.status = :orderStatus', {
        orderStatus: filters.orderStatus,
      });
    }

    qb.orderBy('order.orderDate', 'DESC')
      .addOrderBy('order.id', 'DESC');

    const items = await qb.getMany();

    // Summary Calculations
    const safeNum = (val: any) => (isNaN(Number(val)) ? 0 : Number(val));
    const totalFreeQty = items.reduce(
      (sum, i) => sum + Math.max(0, safeNum(i.freeQuantity) - safeNum(i.returnedFreeQuantity)),
      0,
    );
    const todayFreeQty = items
      .filter((i) => i.order && isTodayBDDate(i.order.orderDate))
      .reduce((sum, i) => sum + Math.max(0, safeNum(i.freeQuantity) - safeNum(i.returnedFreeQuantity)), 0);
    const itemSalePrice = (i: OrderItem) =>
      safeNum(i.unitPrice) > 0
        ? safeNum(i.unitPrice)
        : safeNum(i.product?.salePrice);
    const totalFreeValue = items.reduce(
      (sum, i) => sum + Math.max(0, safeNum(i.freeQuantity) - safeNum(i.returnedFreeQuantity)) * itemSalePrice(i),
      0,
    );
    const totalOrders = new Set(items.map((i) => i.orderId).filter(Boolean))
      .size;
    const totalShops = new Set(
      items.map((i) => i.order?.shopId).filter(Boolean),
    ).size;

    // Grouping Helpers
    const groupBy = (arr: any[], keyGetter: (item: any) => any) => {
      const map = new Map();
      arr.forEach((item) => {
        const key = keyGetter(item);
        const collection = map.get(key);
        if (!collection) {
          map.set(key, [item]);
        } else {
          collection.push(item);
        }
      });
      return map;
    };

    const mapToSummary = (
      map: Map<any, any[]>,
      labelGetter: (items: any[]) => string,
    ) => {
      return Array.from(map.entries())
        .map(([key, groupItems]) => ({
          id: key,
          label: labelGetter(groupItems),
          totalQty: groupItems.reduce(
            (sum, i) => sum + Math.max(0, safeNum(i.freeQuantity) - safeNum(i.returnedFreeQuantity)),
            0,
          ),
          totalValue: groupItems.reduce(
            (sum, i) =>
              sum +
              Math.max(0, safeNum(i.freeQuantity) - safeNum(i.returnedFreeQuantity)) * itemSalePrice(i),
            0,
          ),
        }))
        .sort((a, b) => b.totalQty - a.totalQty);
    };

    const companySummary = mapToSummary(
      groupBy(items, (i) => i.product?.companyId),
      (items) => items[0]?.product?.company?.name || 'Unknown',
    );
    const routeSummary = mapToSummary(
      groupBy(items, (i) => i.order?.routeId),
      (items) => items[0]?.order?.route?.name || 'Unknown',
    );
    const productSummary = mapToSummary(
      groupBy(items, (i) => i.productId),
      (items) => items[0]?.product?.name || 'Unknown',
    );
    const shopSummary = mapToSummary(
      groupBy(items, (i) => i.order?.shopId),
      (items) => items[0]?.order?.shop?.name || 'Direct Order',
    );
    const deliveryManSummary = mapToSummary(
      groupBy(items, (i) => i.order?.assignedDeliveryManId),
      (items) => items[0]?.order?.assignedDeliveryMan?.name || 'Unassigned',
    );

    return {
      summary: {
        totalFreeQty,
        todayFreeQty,
        totalFreeValue,
        totalOrders,
        totalShops,
        topProduct: productSummary[0]?.label || 'N/A',
        topRoute: routeSummary[0]?.label || 'N/A',
        topCompany: companySummary[0]?.label || 'N/A',
      },
      detailRows: items.map((i) => ({
        id: i.id,
        date: i.order?.orderDate,
        orderId: i.orderId,
        company:
          i.product?.company?.name || i.order?.company?.name || 'Unknown',
        route: i.order?.route?.name,
        shop: i.order?.shop?.name || 'Direct Order',
        deliveryMan: i.order?.assignedDeliveryMan?.name || 'Unassigned',
        product: i.product?.name,
        orderedQty: i.quantity,
        freeQty: Math.max(0, Number(i.freeQuantity) - Number(i.returnedFreeQuantity)),
        unit: i.product?.unit,
        price: itemSalePrice(i),
        freeValue: Math.max(0, Number(i.freeQuantity) - Number(i.returnedFreeQuantity)) * itemSalePrice(i),
        status: i.order?.status || 'Unknown',
      })),
      companySummary,
      routeSummary,
      productSummary,
      shopSummary,
      deliveryManSummary,
    };
  }

  async getDamageReport(filters: any, user?: any) {
    const qb = this.damageRecordRepository
      .createQueryBuilder('damage')
      .leftJoinAndSelect('damage.product', 'product')
      .leftJoinAndSelect('product.company', 'productCompany')
      .leftJoinAndSelect('damage.order', 'order')
      .leftJoinAndSelect('order.company', 'company')
      .leftJoinAndSelect('order.route', 'route')
      .leftJoinAndSelect('order.shop', 'shop')
      .leftJoinAndSelect('order.assignedDeliveryMan', 'assignedDeliveryMan')
      .leftJoinAndSelect('damage.batch', 'batch')
      .leftJoinAndSelect('damage.company', 'damageCompany')
      .leftJoinAndSelect('damage.route', 'damageRoute')
      .leftJoinAndSelect('damage.shop', 'damageShop')
      .leftJoinAndSelect('damage.assignedDeliveryMan', 'damageDeliveryMan');

    if (user && user.role === Role.SR) {
      qb.andWhere('(order.createdById = :userId OR damage.companyId IN (SELECT p.companyId FROM products p WHERE p.id = damage.productId))', {
        userId: user.id || user.sub,
      });
    }

    // Apply Date Filters
    if (filters.dateMode === 'Today') {
      const { startUtc, endUtc } = getBDDayRange();
      qb.andWhere('damage.createdAt BETWEEN :start AND :end', {
        start: startUtc,
        end: endUtc,
      });
    } else if (filters.dateMode === 'This Month') {
      const { startUtc, endUtc } = getBDMonthRange();
      qb.andWhere('damage.createdAt BETWEEN :start AND :end', {
        start: startUtc,
        end: endUtc,
      });
    } else if (filters.dateMode === 'Selected Date' && filters.date) {
      qb.andWhere('DATE(damage.createdAt) = :date', { date: filters.date });
    } else if (
      filters.dateMode === 'Date Range' &&
      filters.fromDate &&
      filters.toDate
    ) {
      qb.andWhere('DATE(damage.createdAt) BETWEEN :fromDate AND :toDate', {
        fromDate: filters.fromDate,
        toDate: filters.toDate,
      });
    }
    // If 'All Time' or 'All', no date filter is added

    if (filters.companyId) {
      qb.andWhere('(product.companyId = :companyId OR damage.companyId = :companyId)', {
        companyId: filters.companyId,
      });
    }
    if (filters.routeId) {
      qb.andWhere('(order.routeId = :routeId OR damage.routeId = :routeId)', { routeId: filters.routeId });
    }
    if (filters.shopId) {
      qb.andWhere('(order.shopId = :shopId OR damage.shopId = :shopId)', { shopId: filters.shopId });
    }
    if (filters.deliveryManId) {
      qb.andWhere('(order.assignedDeliveryManId = :deliveryManId OR damage.assignedDeliveryManId = :deliveryManId)', {
        deliveryManId: filters.deliveryManId,
      });
    }
    if (filters.productId) {
      qb.andWhere('damage.productId = :productId', {
        productId: filters.productId,
      });
    }

    const items = await qb.getMany();

    // Summary Calculations
    const safeNum = (val: any) => (isNaN(Number(val)) ? 0 : Number(val));
    const totalDamagedQty = items.reduce(
      (sum, i) => sum + safeNum(i.quantity),
      0,
    );
    const todayDamagedQty = items
      .filter((i) => isTodayBDDate(i.createdAt))
      .reduce((sum, i) => sum + safeNum(i.quantity), 0);
    const damageUnitPrice = (i: DamageRecord) =>
      safeNum(i.salePrice ?? i.product?.salePrice);
    const totalDamageValue = items.reduce(
      (sum, i) => sum + safeNum(i.quantity) * damageUnitPrice(i),
      0,
    );
    const totalOrders = new Set(items.map((i) => i.orderId).filter(Boolean))
      .size;
    const totalShops = new Set(
      items.map((i) => i.order?.shopId).filter(Boolean),
    ).size;

    // Grouping Helpers
    const groupBy = (arr: any[], keyGetter: (item: any) => any) => {
      const map = new Map();
      arr.forEach((item) => {
        const key = keyGetter(item);
        const collection = map.get(key);
        if (!collection) {
          map.set(key, [item]);
        } else {
          collection.push(item);
        }
      });
      return map;
    };

    const mapToSummary = (
      map: Map<any, any[]>,
      labelGetter: (items: any[]) => string,
    ) => {
      return Array.from(map.entries())
        .map(([key, groupItems]) => ({
          id: key,
          label: labelGetter(groupItems),
          totalQty: groupItems.reduce((sum, i) => sum + safeNum(i.quantity), 0),
          totalValue: groupItems.reduce(
            (sum, i) =>
              sum + safeNum(i.quantity) * damageUnitPrice(i),
            0,
          ),
        }))
        .sort((a, b) => b.totalQty - a.totalQty);
    };

    const companySummary = mapToSummary(
      groupBy(items, (i) => i.companyId || i.product?.companyId),
      (items) => items[0]?.company?.name || items[0]?.product?.company?.name || 'Unknown',
    );
    const routeSummary = mapToSummary(
      groupBy(items, (i) => i.routeId || i.order?.routeId),
      (items) => items[0]?.route?.name || items[0]?.order?.route?.name || 'Manual Entry',
    );
    const productSummary = mapToSummary(
      groupBy(items, (i) => i.productId),
      (items) => items[0]?.product?.name || 'Unknown',
    );
    const shopSummary = mapToSummary(
      groupBy(items, (i) => i.shopId || i.order?.shopId),
      (items) => items[0]?.shop?.name || items[0]?.order?.shop?.name || 'Direct Order',
    );
    const deliveryManSummary = mapToSummary(
      groupBy(items, (i) => i.assignedDeliveryManId || i.order?.assignedDeliveryManId),
      (items) => items[0]?.assignedDeliveryMan?.name || items[0]?.order?.assignedDeliveryMan?.name || 'Unassigned',
    );

    return {
      summary: {
        totalDamagedQty,
        todayDamagedQty,
        totalDamageValue,
        totalOrders,
        totalShops,
        topProduct: productSummary[0]?.label || 'N/A',
        topRoute: routeSummary[0]?.label || 'N/A',
        topCompany: companySummary[0]?.label || 'N/A',
      },
      detailRows: items.map((i) => ({
        id: i.id,
        date: i.createdAt,
        orderId: i.orderId,
        company:
          i.company?.name || i.product?.company?.name || i.order?.company?.name || 'Unknown',
        route: i.route?.name || i.order?.route?.name || 'Manual Entry',
        shop: i.shop?.name || i.order?.shop?.name || 'Direct Order',
        deliveryMan: i.assignedDeliveryMan?.name || i.order?.assignedDeliveryMan?.name || 'Unassigned',
        product: i.product?.name,
        damagedQty: i.quantity,
        unit: i.product?.unit,
        price: damageUnitPrice(i),
        damageValue: Number(i.quantity) * damageUnitPrice(i),
        reason: i.reason || 'N/A',
        batchNo: i.batch?.batchNo,
      })),
      companySummary,
      routeSummary,
      productSummary,
      shopSummary,
      deliveryManSummary,
    };
  }

  async createManualDamage(dto: {
    productId: number;
    quantity: number;
    reason?: string;
    note?: string;
    companyId?: number;
    routeId?: number;
    shopId?: number;
    assignedDeliveryManId?: string;
  }) {
    const product = await this.damageRecordRepository.manager.findOne(Product, {
      where: { id: dto.productId },
    });
    const record = this.damageRecordRepository.create({
      productId: dto.productId,
      quantity: dto.quantity,
      buyPrice:
        product && product.buyPrice !== undefined && product.buyPrice !== null
          ? Number(product.buyPrice)
          : null,
      salePrice:
        product && product.salePrice !== undefined && product.salePrice !== null
          ? Number(product.salePrice)
          : null,
      reason: dto.reason,
      note: dto.note,
      companyId: dto.companyId,
      routeId: dto.routeId,
      shopId: dto.shopId,
      assignedDeliveryManId: dto.assignedDeliveryManId,
    });
    return this.damageRecordRepository.save(record);
  }

  async deleteDamageRecord(id: number) {
    const record = await this.damageRecordRepository.findOne({ where: { id } });
    if (!record) {
      throw new NotFoundException(`Damage record #${id} not found`);
    }
    return this.damageRecordRepository.remove(record);
  }
}
