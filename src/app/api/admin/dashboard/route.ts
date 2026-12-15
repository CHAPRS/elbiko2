import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { ledgerDebt } from '@/lib/rentLedger';
import { reconcileFleetStatuses } from '@/lib/fleet';
import { maskPhone } from '@/lib/access';

export const dynamic = 'force-dynamic';

function startOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function endOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(23, 59, 59, 999);
  return d;
}

// Ключ дня по локальной дате сервера (не UTC) — иначе «сегодня» сдвигается на графике
function localDayKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const daysParam = searchParams.get('days');
    const fromParam = searchParams.get('from');
    const toParam = searchParams.get('to');

    const now = new Date();
    const today = startOfDay(now);

    let periodStart: Date;
    let periodEnd: Date;
    const fromDate = fromParam ? new Date(fromParam) : null;
    const toDate = toParam ? new Date(toParam) : null;

    if (
      fromDate && !isNaN(fromDate.getTime()) &&
      toDate && !isNaN(toDate.getTime())
    ) {
      // Произвольный период: inclusive, лимит 366 дней
      periodStart = startOfDay(fromDate);
      periodEnd = endOfDay(toDate);
      if (periodEnd < periodStart) {
        periodStart = startOfDay(toDate);
        periodEnd = endOfDay(fromDate);
      }
      const maxStart = new Date(periodEnd);
      maxStart.setDate(maxStart.getDate() - 365);
      if (periodStart < maxStart) periodStart = startOfDay(maxStart);
    } else {
      let days = daysParam && !isNaN(Number(daysParam)) ? Number(daysParam) : 7;
      days = Math.max(1, Math.min(days, 366));
      periodStart = new Date(today);
      periodStart.setDate(periodStart.getDate() - (days - 1));
      periodEnd = endOfDay(now);
    }

    const days = Math.max(
      1,
      Math.ceil((startOfDay(periodEnd).getTime() - periodStart.getTime()) / (1000 * 60 * 60 * 24)) + 1
    );
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const dayAfterTomorrow = new Date(tomorrow);
    dayAfterTomorrow.setDate(dayAfterTomorrow.getDate() + 1);

    const userSelect = {
      select: {
        id: true,
        name: true,
        phone: true,
        telegramChatId: true,
        maxChatId: true,
        preferredMessenger: true,
      },
    };

    const bikeSelect = {
      select: { id: true, name: true, status: true },
    };

    const [
      bikes,
      totalUsers,
      newLeads,
      activeAndOverdueRents,
      returningToday,
      returningTomorrow,
      completedRentsForAvg,
      rentTxPeriod,
      failedRefundedAgg,
      rentRevenueByBike,
      miscPeriodTx,
      recentMisc,
      repairDebts,
      buyoutPaidPeriod,
      activeBuyouts,
      pendingBuyoutAgg,
      archivedBuyouts,
      partsStock,
      batteries,
      activeAndOverdueBatteryRents,
      batteryTxPeriod,
    ] = await Promise.all([
      reconcileFleetStatuses().then(() => prisma.bike.findMany({
        orderBy: { name: 'asc' },
      })),
      prisma.user.count(),
      prisma.lead.findMany({
        where: { status: 'NEW' },
        orderBy: { createdAt: 'desc' },
        take: 20,
        include: {
          bike: {
            select: { id: true, name: true },
          },
          battery: {
            select: { id: true, name: true },
          },
        },
      }),
      prisma.rent.findMany({
        where: {
          status: { in: ['ACTIVE', 'OVERDUE'] },
        },
        include: {
          user: userSelect,
          bike: bikeSelect,
          payment: true,
          bundleBatteries: {
            select: { id: true, name: true, serialNumber: true, capacityAh: true },
          },
          rentTransactions: { select: { type: true, amount: true } },
        },
        orderBy: { endDate: 'asc' },
      }),
      prisma.rent.findMany({
        where: {
          status: { in: ['ACTIVE', 'OVERDUE'] },
          endDate: { gte: today, lt: tomorrow },
        },
        include: {
          user: userSelect,
          bike: bikeSelect,
        },
        orderBy: { endDate: 'asc' },
      }),
      prisma.rent.findMany({
        where: {
          status: { in: ['ACTIVE', 'OVERDUE'] },
          endDate: { gte: tomorrow, lt: dayAfterTomorrow },
        },
        include: {
          user: userSelect,
          bike: bikeSelect,
        },
        orderBy: { endDate: 'asc' },
      }),
      prisma.rent.aggregate({
        where: { status: 'COMPLETED' },
        _avg: { totalPrice: true },
      }),
      // Денежный журнал аренд за период: PAYMENT — поступления, REFUND — возвраты
      prisma.rentTransaction.findMany({
        where: {
          type: { in: ['PAYMENT', 'REFUND'] },
          createdAt: { gte: periodStart, lte: periodEnd },
        },
        select: {
          type: true,
          amount: true,
          createdAt: true,
          method: true,
          rent: { select: { user: { select: { name: true, phone: true } } } },
        },
      }),
      prisma.payment.aggregate({
        _sum: { amount: true },
        where: {
          status: { in: ['FAILED', 'REFUNDED'] },
          updatedAt: { gte: periodStart, lte: periodEnd },
        },
      }),
      prisma.rent.groupBy({
        by: ['bikeId'],
        where: { status: 'COMPLETED' },
        _sum: { totalPrice: true },
      }),
      prisma.miscTransaction.findMany({
        where: {
          createdAt: { gte: periodStart, lte: periodEnd },
        },
        select: {
          kind: true,
          amount: true,
          createdAt: true,
          method: true,
          category: true,
          isDebt: true,
          debtPaidAt: true,
        },
      }),
      prisma.miscTransaction.findMany({
        orderBy: { createdAt: 'desc' },
        take: 10,
        include: {
          bike: { select: { id: true, name: true, externalId: true } },
          worker: { select: { id: true, name: true } },
          user: { select: { id: true, name: true, phone: true } },
        },
      }),
      // Неоплаченные долги за ремонт (за всё время — дебиторка без периода)
      prisma.miscTransaction.findMany({
        where: { isDebt: true, debtPaidAt: null },
        include: {
          bike: { select: { id: true, name: true, externalId: true } },
          worker: { select: { id: true, name: true } },
          user: { select: { id: true, name: true, phone: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.buyoutPayment.findMany({
        where: {
          status: 'PAID',
          paidAt: { gte: periodStart, lte: periodEnd },
        },
        select: {
          amount: true,
          paidAt: true,
          method: true,
        },
      }),
      prisma.buyout.findMany({
        where: { status: 'ACTIVE' },
        include: {
          payments: { orderBy: { dueDate: 'asc' } },
          bike: { select: { id: true, name: true, externalId: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.buyoutPayment.aggregate({
        _sum: { amount: true },
        where: {
          status: 'PENDING',
          buyout: { status: 'ACTIVE' },
        },
      }),
      prisma.buyout.findMany({
        where: { status: { in: ['COMPLETED', 'CANCELLED'] } },
        include: {
          payments: { orderBy: { dueDate: 'asc' } },
          bike: { select: { id: true, name: true, externalId: true } },
        },
        orderBy: { updatedAt: 'desc' },
        take: 30,
      }),
      prisma.part.findMany({
        select: { stockQty: true, lastPrice: true, minQty: true },
      }),
      prisma.battery.findMany({
        orderBy: { name: 'asc' },
      }),
      prisma.batteryRent.findMany({
        where: {
          status: { in: ['ACTIVE', 'OVERDUE'] },
        },
        include: {
          user: userSelect,
          battery: { select: { id: true, name: true, serialNumber: true, status: true } },
          transactions: { select: { type: true, amount: true } },
        },
        orderBy: { endDate: 'asc' },
      }),
      // Журнал платежей по АКБ за период — для сводки доходов и способов оплаты
      prisma.batteryRentTransaction.findMany({
        where: {
          type: { in: ['PAYMENT', 'REFUND'] },
          createdAt: { gte: periodStart, lte: periodEnd },
        },
        select: {
          type: true,
          amount: true,
          createdAt: true,
          method: true,
        },
      }),
    ]);

    // Оплачено/штрафы/долг по каждой аренде — из денежного журнала
    const activeRents = activeAndOverdueRents.map((r) => {
      const ledger = ledgerDebt(Number(r.totalPrice), r.rentTransactions);
      const { rentTransactions, ...rest } = r;
      return { ...rest, ...ledger };
    });
    // paidTotal/penaltiesTotal/debt по арендам АКБ — та же формула из журнала
    const batteryRents = activeAndOverdueBatteryRents.map((r) => {
      const ledger = ledgerDebt(Number(r.totalPrice), r.transactions);
      const { transactions, ...rest } = r;
      return { ...rest, ...ledger };
    });
    const freeBatteries = batteries.filter((b) => b.status === 'FREE');

    const rentedBikeIds = new Set(activeAndOverdueRents.map((r) => r.bikeId));
    const rentedBikes = rentedBikeIds.size;
    const freeBikes = bikes.filter(
      (b) => !rentedBikeIds.has(b.id) && b.status !== 'MAINTENANCE' && b.status !== 'BLOCKED'
    );
    const maintenanceBikes = bikes.filter((b) => b.status === 'MAINTENANCE');
    const blockedBikes = bikes.filter((b) => b.status === 'BLOCKED');
    const overdueRents = activeRents.filter((r) => new Date(r.endDate) < now);

    const availableForRent = freeBikes.length;
    const rentableFleet = bikes.length - maintenanceBikes.length - blockedBikes.length;
    const occupancyRate =
      bikes.length > 0
        ? Math.round((rentedBikes / bikes.length) * 1000) / 10
        : 0;

    const expectedRevenue =
      activeRents.reduce((sum, r) => sum + Number(r.totalPrice), 0) +
      batteryRents.reduce((sum, r) => sum + Number(r.totalPrice), 0);
    const overdueRevenue =
      overdueRents.reduce((sum, r) => sum + Number(r.totalPrice), 0) +
      batteryRents
        .filter((r) => new Date(r.endDate) < now)
        .reduce((sum, r) => sum + Number(r.totalPrice), 0);

    const revenueToday = rentTxPeriod.reduce(
      (sum, t) =>
        t.createdAt >= today && t.createdAt < tomorrow
          ? sum + (t.type === 'PAYMENT' ? Number(t.amount) : -Number(t.amount))
          : sum,
      0
    );
    const batteryRevenueToday = batteryTxPeriod.reduce(
      (sum, t) =>
        t.createdAt >= today && t.createdAt < tomorrow
          ? sum + (t.type === 'PAYMENT' ? Number(t.amount) : -Number(t.amount))
          : sum,
      0
    );
    // Долг по арендам = только реальный: была частичная оплата или назначен срок погашения.
    // Полностью неотмеченная оплата (PENDING) долгом не считается — как раньше.
    // Долг по АКБ показывается сразу (без порога «первая оплата») — см. BatterySection
    const rentDebt = activeRents.reduce(
      (sum, r) => sum + (r.paidTotal > 0 || r.debtDueDate ? r.debt : 0),
      0
    ) + batteryRents.reduce((sum, r) => sum + r.debt, 0);

    const byDay = new Map<string, { revenue: number; battery: number; misc: number; expense: number; buyout: number }>();
    for (let i = 0; i < days; i++) {
      const d = new Date(periodStart);
      d.setDate(d.getDate() + i);
      const key = localDayKey(d);
      byDay.set(key, { revenue: 0, battery: 0, misc: 0, expense: 0, buyout: 0 });
    }
    for (const t of rentTxPeriod) {
      const key = localDayKey(t.createdAt);
      const entry = byDay.get(key);
      if (entry) {
        entry.revenue += t.type === 'PAYMENT' ? Number(t.amount) : -Number(t.amount);
      }
    }
    for (const t of batteryTxPeriod) {
      const key = localDayKey(t.createdAt);
      const entry = byDay.get(key);
      if (entry) {
        entry.battery += t.type === 'PAYMENT' ? Number(t.amount) : -Number(t.amount);
      }
    }
    // Неоплаченная дебиторка (ремонт в долг) не считается доходом до оплаты
    const isUnpaidDebt = (tx: { isDebt: boolean; debtPaidAt: Date | null }) =>
      tx.isDebt && !tx.debtPaidAt;

    for (const tx of miscPeriodTx) {
      const key = localDayKey(tx.createdAt);
      const entry = byDay.get(key);
      if (entry) {
        if (tx.kind === 'INCOME' && !isUnpaidDebt(tx)) entry.misc += Number(tx.amount);
        else if (tx.kind === 'EXPENSE') entry.expense += Number(tx.amount);
      }
    }
    for (const bp of buyoutPaidPeriod) {
      if (!bp.paidAt) continue;
      const key = localDayKey(bp.paidAt);
      const entry = byDay.get(key);
      if (entry) {
        entry.buyout += Number(bp.amount);
      }
    }
    const revenueByDay = Array.from(byDay.entries())
      .map(([date, v]) => ({
        date,
        revenue: v.revenue,
        battery: v.battery,
        misc: v.misc,
        expense: v.expense,
        buyout: v.buyout,
        total: v.revenue + v.battery + v.misc + v.buyout,
      }))
      .sort((a, b) => a.date.localeCompare(b.date));

    const revenuePeriod = revenueByDay.reduce((sum, d) => sum + d.revenue, 0);
    const averageCheck = Number(completedRentsForAvg._avg.totalPrice ?? 0);
    const failedRefundedRevenue = Number(failedRefundedAgg._sum.amount ?? 0);

    let miscIncomePeriod = 0;
    let miscIncomeToday = 0;
    let expensesPeriod = 0;
    let expensesToday = 0;
    const expenseByCategory: Record<string, number> = {};
    for (const tx of miscPeriodTx) {
      const amount = Number(tx.amount);
      const isToday = tx.createdAt >= today && tx.createdAt < tomorrow;
      if (tx.kind === 'INCOME') {
        if (!isUnpaidDebt(tx)) {
          miscIncomePeriod += amount;
          if (isToday) miscIncomeToday += amount;
        }
      } else if (tx.kind === 'EXPENSE') {
        expensesPeriod += amount;
        if (isToday) expensesToday += amount;
        const cat = tx.category || 'NONE';
        expenseByCategory[cat] = (expenseByCategory[cat] || 0) + amount;
      }
    }
    let buyoutIncomePeriod = 0;
    let buyoutIncomeToday = 0;
    for (const bp of buyoutPaidPeriod) {
      const amount = Number(bp.amount);
      buyoutIncomePeriod += amount;
      if (bp.paidAt && bp.paidAt >= today && bp.paidAt < tomorrow) {
        buyoutIncomeToday += amount;
      }
    }

    const batteryIncomePeriod = batteryTxPeriod.reduce(
      (sum, t) => sum + (t.type === 'PAYMENT' ? Number(t.amount) : -Number(t.amount)),
      0
    );

    // АКБ идут отдельной строкой: revenuePeriod — только байки, batteryIncomePeriod — АКБ
    const netProfitPeriod = revenuePeriod + batteryIncomePeriod + miscIncomePeriod + buyoutIncomePeriod - expensesPeriod;
    const totalIncomeToday = revenueToday + batteryRevenueToday + miscIncomeToday + buyoutIncomeToday;
    const totalIncomePeriod = revenuePeriod + batteryIncomePeriod + miscIncomePeriod + buyoutIncomePeriod;
    const pendingBuyoutTotal = Number(pendingBuyoutAgg._sum.amount ?? 0);

    const partsPositions = partsStock.length;
    const partsValue = Math.round(
      partsStock.reduce((sum, p) => sum + Number(p.stockQty) * Number(p.lastPrice ?? 0), 0) * 100
    ) / 100;
    const partsLowStock = partsStock.filter(
      (p) => p.minQty != null && Number(p.stockQty) <= Number(p.minQty)
    ).length;

    const incomeByMethod: Record<string, number> = {};
    const addMethodSum = (method: string | null, amount: number) => {
      const key = method || 'NONE';
      incomeByMethod[key] = (incomeByMethod[key] || 0) + amount;
    };
    rentTxPeriod.forEach((t) =>
      addMethodSum(t.method, t.type === 'PAYMENT' ? Number(t.amount) : -Number(t.amount))
    );
    batteryTxPeriod.forEach((t) =>
      addMethodSum(t.method, t.type === 'PAYMENT' ? Number(t.amount) : -Number(t.amount))
    );
    miscPeriodTx
      .filter((tx) => tx.kind === 'INCOME' && !isUnpaidDebt(tx))
      .forEach((tx) => addMethodSum(tx.method, Number(tx.amount)));
    buyoutPaidPeriod.forEach((bp) => addMethodSum(bp.method, Number(bp.amount)));

    const bikeById = new Map(bikes.map((b) => [b.id, b]));
    const topBikes = rentRevenueByBike
      .map((r) => {
        const bike = bikeById.get(r.bikeId);
        return {
          id: r.bikeId,
          externalId: bike?.externalId ?? null,
          name: bike?.name || `Байк #${r.bikeId}`,
          revenue: Number(r._sum.totalPrice ?? 0),
        };
      })
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);

    const clientAgg = new Map<string, { name: string; phone: string | null; revenue: number; count: number }>();
    rentTxPeriod.forEach((t) => {
      const user = t.rent?.user;
      if (!user) return;
      const key = user.phone || user.name;
      const entry = clientAgg.get(key) || { name: user.name, phone: user.phone, revenue: 0, count: 0 };
      entry.revenue += t.type === 'PAYMENT' ? Number(t.amount) : -Number(t.amount);
      entry.count += 1;
      clientAgg.set(key, entry);
    });
    const topClients = Array.from(clientAgg.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);

    const timelineDays = 14;
    const timeline: {
      date: string;
      dayOfWeek: string;
      freeCount: number;
      returning: typeof activeRents;
      returningBatteries: typeof batteryRents;
    }[] = [];

    for (let i = 0; i < timelineDays; i++) {
      const day = new Date(today);
      day.setDate(day.getDate() + i);
      const nextDay = new Date(day);
      nextDay.setDate(nextDay.getDate() + 1);

      const returning = activeRents.filter((r) => {
        const end = startOfDay(new Date(r.endDate));
        return end.getTime() === day.getTime();
      });

      const returningBatteries = batteryRents.filter((r) => {
        const end = startOfDay(new Date(r.endDate));
        return end.getTime() === day.getTime();
      });

      const occupiedBikeIds = new Set<number>();
      activeRents.forEach((r) => {
        const start = startOfDay(new Date(r.startDate)).getTime();
        const end = endOfDay(new Date(r.endDate)).getTime();
        if (start <= day.getTime() && end > day.getTime()) {
          occupiedBikeIds.add(r.bikeId);
        }
      });
      const occupied = occupiedBikeIds.size;

      const freeCount = Math.max(0, rentableFleet - occupied);

      timeline.push({
        date: localDayKey(day),
        dayOfWeek: day.toLocaleDateString('ru-RU', { weekday: 'short' }),
        freeCount,
        returning,
        returningBatteries,
      });
    }

    const stats = {
      totalBikes: bikes.length,
      rentedBikes,
      freeBikes: freeBikes.length,
      maintenanceBikes: maintenanceBikes.length,
      availableForRent,
      occupancyRate,
      totalUsers,
      newLeads: newLeads.length,
      activeRents: activeRents.length,
      overdueRents: overdueRents.length,
      returningToday: returningToday.length,
      returningTomorrow: returningTomorrow.length,
      revenueToday,
      revenuePeriod,
      expectedRevenue,
      overdueRevenue,
      rentDebt,
      averageCheck,
      failedRefundedRevenue,
      miscIncomeToday,
      miscIncomePeriod,
      expensesToday,
      expensesPeriod,
      buyoutIncomeToday,
      buyoutIncomePeriod,
      netProfitPeriod,
      totalIncomeToday,
      totalIncomePeriod,
      pendingBuyoutTotal,
      partsPositions,
      partsValue,
      partsLowStock,
      totalBatteries: batteries.length,
      freeBatteries: freeBatteries.length,
      activeBatteryRents: batteryRents.length,
      batteryIncomeToday: batteryRevenueToday,
      batteryIncomePeriod,
      batteryDebt: batteryRents.reduce((sum, r) => sum + r.debt, 0),
      repairDebtTotal: repairDebts.reduce((s, t) => s + Number(t.amount), 0),
      incomeByMethod,
      expenseByCategory,
    };

    const role = request.headers.get('x-admin-role');

    // MASTER: операционный контур без денег владельца — только «сегодня»,
    // техника и склад. Аренды — только с возвратом не позднее сегодня
    // (для действий возврат/продление/оплата контакты и суммы нужны).
    if (role === 'MASTER') {
      const endOfToday = endOfDay(now);
      return NextResponse.json({
        period: { days, from: localDayKey(periodStart), to: localDayKey(periodEnd) },
        stats: {
          ...stats,
          // Денежные и агрегированные поля — занулены
          occupancyRate: 0,
          overdueRents: 0,
          returningTomorrow: 0,
          revenueToday: 0,
          revenuePeriod: 0,
          expectedRevenue: 0,
          overdueRevenue: 0,
          averageCheck: 0,
          failedRefundedRevenue: 0,
          miscIncomeToday: 0,
          miscIncomePeriod: 0,
          expensesToday: 0,
          expensesPeriod: 0,
          buyoutIncomeToday: 0,
          buyoutIncomePeriod: 0,
          batteryIncomeToday: 0,
          batteryIncomePeriod: 0,
          batteryDebt: 0,
          activeBatteryRents: 0,
          netProfitPeriod: 0,
          totalIncomeToday: 0,
          totalIncomePeriod: 0,
          pendingBuyoutTotal: 0,
          partsValue: 0,
          repairDebtTotal: 0,
          incomeByMethod: {},
          expenseByCategory: {},
        },
        newLeads: newLeads.map((l) => ({ ...l, phone: maskPhone(l.phone) })),
        activeRents: activeRents.filter((r) => new Date(r.endDate) <= endOfToday),
        overdueRents: [],
        returningToday,
        returningTomorrow: [],
        freeBikes,
        maintenanceBikes,
        revenueByDay: [],
        topBikes: [],
        topClients: [],
        timeline: [],
        bikes,
        batteries,
        batteryRents: [],
        recentMisc: [],
        repairDebts: [],
        buyouts: [],
        archivedBuyouts: [],
      });
    }

    return NextResponse.json({
      period: { days, from: localDayKey(periodStart), to: localDayKey(periodEnd) },
      stats,
      newLeads,
      activeRents,
      overdueRents,
      returningToday,
      returningTomorrow,
      freeBikes,
      maintenanceBikes,
      revenueByDay,
      topBikes,
      topClients,
      timeline,
      bikes,
      batteries,
      batteryRents,
      recentMisc,
      repairDebts,
      buyouts: activeBuyouts,
      archivedBuyouts,
    });
  } catch (error) {
    console.error('Ошибка API диспетчерской:', error);
    return NextResponse.json(
      { error: 'Внутренняя ошибка сервера' },
      { status: 500 }
    );
  }
}
