import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { MASTER_FINANCE_CATEGORIES } from '@/lib/access';

export const dynamic = 'force-dynamic';

const createWorkerSchema = z.object({
  name: z.string().min(1).max(100),
  shiftRate: z.number().finite().min(0).max(1000000).optional(),
  commissionPct: z.number().finite().min(0).max(100).optional(),
  note: z.string().max(1000).optional().nullable(),
});

// GET /api/admin/workers — работники со сменами, ремонтами и агрегатами.
// ?month=YYYY-MM — смены за конкретный месяц (по умолчанию текущий).
// OWNER: полные агрегаты (начислено/выплачено/к выплате).
// MASTER: только id/имя/ставки и смены — агрегаты по деньгам не отдаём.
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const month = searchParams.get('month'); // YYYY-MM
    const isMaster = request.headers.get('x-admin-role') === 'MASTER';

    let monthStart: Date | null = null;
    let monthEnd: Date | null = null;
    if (month && /^\d{4}-\d{2}$/.test(month)) {
      monthStart = new Date(`${month}-01T00:00:00`);
      monthEnd = new Date(monthStart);
      monthEnd.setMonth(monthEnd.getMonth() + 1);
    }

    const workers = await prisma.worker.findMany({
      orderBy: { id: 'asc' },
      include: {
        shifts: monthStart
          ? { where: { date: { gte: monthStart, lt: monthEnd! } }, orderBy: { date: 'asc' } }
          : { orderBy: { date: 'desc' }, take: 90 },
        repairs: {
          where: {
            category: { in: [...MASTER_FINANCE_CATEGORIES] },
            commissionAmount: { not: null },
          },
          include: { bike: { select: { id: true, name: true, externalId: true } } },
          orderBy: { createdAt: 'desc' },
          take: 200,
        },
        payouts: { orderBy: { createdAt: 'desc' }, take: 50 },
      },
    });

    const result = workers.map((w) => {
      const base = {
        id: w.id,
        name: w.name,
        active: w.active,
        shiftRate: Number(w.shiftRate),
        commissionPct: Number(w.commissionPct),
        note: w.note,
        shifts: w.shifts.map((s) => ({
          id: s.id,
          date: s.date,
          amount: Number(s.amount),
          paid: s.paid,
          comment: s.comment,
        })),
        repairs: w.repairs.map((r) => ({
          id: r.id,
          title: r.title,
          kind: r.kind,
          amount: Number(r.amount),
          commissionPct: r.commissionPct != null ? Number(r.commissionPct) : null,
          commissionAmount: r.commissionAmount != null ? Number(r.commissionAmount) : null,
          commissionPaid: r.commissionPaid,
          category: r.category,
          bike: r.bike,
          createdAt: r.createdAt,
        })),
      };
      if (isMaster) return base;

      const shiftsTotal = w.shifts.reduce((s, x) => s + Number(x.amount), 0);
      const shiftsUnpaid = w.shifts.filter((s) => !s.paid).reduce((s, x) => s + Number(x.amount), 0);
      const commissionTotal = w.repairs.reduce((s, r) => s + Number(r.commissionAmount ?? 0), 0);
      const commissionUnpaid = w.repairs
        .filter((r) => !r.commissionPaid)
        .reduce((s, r) => s + Number(r.commissionAmount ?? 0), 0);
      return {
        ...base,
        payouts: w.payouts.map((p) => ({
          id: p.id,
          amount: Number(p.amount),
          method: p.method,
          comment: p.comment,
          createdAt: p.createdAt,
        })),
        totals: {
          shiftsTotal,
          shiftsUnpaid,
          commissionTotal,
          commissionUnpaid,
          toPay: shiftsUnpaid + commissionUnpaid,
        },
      };
    });

    return NextResponse.json({ workers: result });
  } catch (error) {
    console.error('Ошибка GET /api/admin/workers:', error);
    return NextResponse.json({ error: 'Не удалось загрузить работников' }, { status: 500 });
  }
}

// POST /api/admin/workers — создать работника (только OWNER)
export async function POST(request: Request) {
  try {
    if (request.headers.get('x-admin-role') === 'MASTER') {
      return NextResponse.json({ error: 'Недостаточно прав' }, { status: 403 });
    }
    const body = await request.json();
    const parsed = createWorkerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Некорректные данные', details: parsed.error.format() },
        { status: 400 }
      );
    }
    const { name, shiftRate, commissionPct, note } = parsed.data;
    const worker = await prisma.worker.create({
      data: {
        name: name.trim(),
        ...(shiftRate != null ? { shiftRate } : {}),
        ...(commissionPct != null ? { commissionPct } : {}),
        note: note ?? null,
      },
    });
    return NextResponse.json(worker, { status: 201 });
  } catch (error) {
    console.error('Ошибка POST /api/admin/workers:', error);
    return NextResponse.json({ error: 'Не удалось создать работника' }, { status: 500 });
  }
}
