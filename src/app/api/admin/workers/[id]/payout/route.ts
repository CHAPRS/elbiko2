import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { MASTER_FINANCE_CATEGORIES } from '@/lib/access';

const payoutSchema = z.object({
  amount: z.number().finite().positive().max(10000000).optional(),
  method: z.enum(['CASH', 'SBP', 'CARD', 'TRANSFER']).optional().nullable(),
  comment: z.string().max(1000).optional().nullable(),
});

// POST /api/admin/workers/[id]/payout — выплата работнику (только OWNER).
// Без amount — сумма = все невыплаченные смены + невыплаченные комиссии.
// Создаёт расход SALARY и закрывает покрытые позиции флагом paid.
export async function POST(request: Request, { params }: { params: { id: string } }) {
  try {
    if (request.headers.get('x-admin-role') === 'MASTER') {
      return NextResponse.json({ error: 'Недостаточно прав' }, { status: 403 });
    }
    const workerId = Number(params.id);
    if (!Number.isInteger(workerId) || workerId <= 0) {
      return NextResponse.json({ error: 'Некорректный ID' }, { status: 400 });
    }
    const body = await request.json();
    const parsed = payoutSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Некорректные данные', details: parsed.error.format() },
        { status: 400 }
      );
    }

    const worker = await prisma.worker.findUnique({ where: { id: workerId } });
    if (!worker) {
      return NextResponse.json({ error: 'Работник не найден' }, { status: 404 });
    }

    const [unpaidShifts, unpaidCommissions] = await Promise.all([
      prisma.workShift.findMany({ where: { workerId, paid: false } }),
      prisma.miscTransaction.findMany({
        where: {
          workerId,
          commissionAmount: { not: null },
          commissionPaid: false,
          category: { in: [...MASTER_FINANCE_CATEGORIES] },
        },
      }),
    ]);

    const autoAmount =
      unpaidShifts.reduce((s, x) => s + Number(x.amount), 0) +
      unpaidCommissions.reduce((s, x) => s + Number(x.commissionAmount ?? 0), 0);

    const amount = parsed.data.amount ?? autoAmount;
    if (amount <= 0) {
      return NextResponse.json({ error: 'Нет невыплаченных начислений' }, { status: 400 });
    }

    const fullCover = amount >= autoAmount;
    const { method, comment } = parsed.data;

    const result = await prisma.$transaction(async (tx) => {
      const misc = await tx.miscTransaction.create({
        data: {
          kind: 'EXPENSE',
          title: `Выплата работнику: ${worker.name}`,
          amount,
          method: method || null,
          category: 'SALARY',
          comment: comment?.trim() || null,
        },
      });
      const payout = await tx.workerPayout.create({
        data: {
          workerId,
          amount,
          method: method || null,
          comment: comment?.trim() || null,
          miscTransactionId: misc.id,
        },
      });
      // Если выплата покрывает все начисления — закрываем позиции флагом paid
      if (fullCover) {
        const now = new Date();
        await tx.workShift.updateMany({
          where: { id: { in: unpaidShifts.map((s) => s.id) } },
          data: { paid: true, paidAt: now },
        });
        await tx.miscTransaction.updateMany({
          where: { id: { in: unpaidCommissions.map((c) => c.id) } },
          data: { commissionPaid: true, commissionPaidAt: now },
        });
      }
      return { misc, payout, covered: fullCover };
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    console.error('Ошибка POST /api/admin/workers/[id]/payout:', error);
    return NextResponse.json({ error: 'Не удалось провести выплату' }, { status: 500 });
  }
}
