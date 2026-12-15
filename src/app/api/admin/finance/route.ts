import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { createMiscTransactionSchema } from '@/lib/validation';
import { MASTER_FINANCE_CATEGORIES, maskPhone } from '@/lib/access';

export const dynamic = 'force-dynamic';

// GET - Список прочих операций (доходы/расходы вне аренды)
// Параметры: kind=INCOME|EXPENSE, from, to (ISO-даты), bikeId, category, take
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const kind = searchParams.get('kind');
    const from = searchParams.get('from');
    const to = searchParams.get('to');
    const bikeId = searchParams.get('bikeId');
    const category = searchParams.get('category');
    const takeParam = Number(searchParams.get('take'));
    const take = Number.isFinite(takeParam) && takeParam > 0
      ? Math.min(Math.floor(takeParam), 500)
      : 100;

    const where: any = {};
    if (kind === 'INCOME' || kind === 'EXPENSE') {
      where.kind = kind;
    }
    if (from || to) {
      where.createdAt = {};
      if (from) {
        const fromDate = new Date(from);
        if (isNaN(fromDate.getTime())) {
          return NextResponse.json({ error: 'Некорректная дата "from"' }, { status: 400 });
        }
        where.createdAt.gte = fromDate;
      }
      if (to) {
        const toDate = new Date(to);
        if (isNaN(toDate.getTime())) {
          return NextResponse.json({ error: 'Некорректная дата "to"' }, { status: 400 });
        }
        where.createdAt.lte = toDate;
      }
    }
    if (bikeId) {
      const id = Number(bikeId);
      if (!Number.isInteger(id) || id <= 0) {
        return NextResponse.json({ error: 'Некорректный bikeId' }, { status: 400 });
      }
      where.bikeId = id;
    }
    if (category === 'NONE') {
      where.category = null;
    } else if (category) {
      where.category = category;
    }

    // MASTER видит только ремонтные категории — чужие деньги недоступны
    if (request.headers.get('x-admin-role') === 'MASTER') {
      where.category = { in: [...MASTER_FINANCE_CATEGORIES] };
    }

    const items = await prisma.miscTransaction.findMany({
      where,
      include: {
        bike: { select: { id: true, name: true, externalId: true } },
        worker: { select: { id: true, name: true } },
        user: { select: { id: true, name: true, phone: true } },
      },
      orderBy: { createdAt: 'desc' },
      take,
    });

    // MASTER: телефон должника маскируем как в остальных роутах
    if (request.headers.get('x-admin-role') === 'MASTER') {
      return NextResponse.json(
        items.map((t) => ({
          ...t,
          user: t.user ? { ...t.user, phone: maskPhone(t.user.phone) } : t.user,
        }))
      );
    }
    return NextResponse.json(items);
  } catch (error) {
    console.error('Ошибка GET /api/admin/finance:', error);
    return NextResponse.json(
      { error: 'Не удалось загрузить операции' },
      { status: 500 }
    );
  }
}

// POST - Создание прочей операции
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = createMiscTransactionSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Некорректные данные', details: parsed.error.format() },
        { status: 400 }
      );
    }

    const { kind, title, amount, method, category, bikeId, comment, createdAt, workerId, commissionPct, commissionAmount, partsAmount, isDebt, userId } = parsed.data;
    const isMaster = request.headers.get('x-admin-role') === 'MASTER';

    // MASTER может создавать только ремонтные расходы
    if (
      isMaster &&
      (kind !== 'EXPENSE' || !category || !(MASTER_FINANCE_CATEGORIES as readonly string[]).includes(category))
    ) {
      return NextResponse.json(
        { error: 'Доступны только расходы категорий ремонта и запчастей' },
        { status: 403 }
      );
    }

    // Комиссия работника: для мастера — только по ставке работника,
    // произвольные % и сумму может задавать владелец.
    // База комиссии — сумма работы без запчастей (amount − partsAmount).
    const commissionBase = Math.max(0, amount - (partsAmount ?? 0));
    let finalCommissionPct: number | null = null;
    let finalCommissionAmount: number | null = null;
    if (workerId) {
      const worker = await prisma.worker.findUnique({ where: { id: workerId } });
      if (!worker) {
        return NextResponse.json({ error: 'Работник не найден' }, { status: 404 });
      }
      if (isMaster) {
        finalCommissionPct = Number(worker.commissionPct);
        finalCommissionAmount = Math.round(commissionBase * finalCommissionPct) / 100;
      } else {
        finalCommissionPct =
          commissionPct != null ? commissionPct : Number(worker.commissionPct);
        finalCommissionAmount =
          commissionAmount != null
            ? commissionAmount
            : Math.round(commissionBase * finalCommissionPct) / 100;
      }
    }

    if (userId) {
      const user = await prisma.user.findUnique({ where: { id: userId } });
      if (!user) {
        return NextResponse.json({ error: 'Клиент не найден' }, { status: 404 });
      }
    }

    if (bikeId) {
      const bike = await prisma.bike.findUnique({ where: { id: bikeId } });
      if (!bike) {
        return NextResponse.json(
          { error: 'Велосипед не найден' },
          { status: 404 }
        );
      }
    }

    const item = await prisma.miscTransaction.create({
      data: {
        kind,
        title: title.trim(),
        amount,
        method: method || null,
        category: category || null,
        bikeId: bikeId || null,
        workerId: workerId || null,
        commissionPct: finalCommissionPct,
        commissionAmount: finalCommissionAmount,
        partsAmount: partsAmount ?? null,
        isDebt: isDebt ?? false,
        userId: userId || null,
        comment: comment?.trim() || null,
        ...(createdAt ? { createdAt } : {}),
      },
      include: {
        bike: { select: { id: true, name: true, externalId: true } },
        worker: { select: { id: true, name: true } },
        user: { select: { id: true, name: true, phone: true } },
      },
    });

    return NextResponse.json(item, { status: 201 });
  } catch (error) {
    console.error('Ошибка POST /api/admin/finance:', error);
    return NextResponse.json(
      { error: 'Не удалось создать операцию' },
      { status: 500 }
    );
  }
}
