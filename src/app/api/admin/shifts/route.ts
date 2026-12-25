import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

const toggleShiftSchema = z.object({
  workerId: z.number().int().positive(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

const updateShiftSchema = z.object({
  id: z.number().int().positive(),
  amount: z.number().finite().min(0).max(1000000).optional(),
  comment: z.string().max(1000).optional().nullable(),
});

// POST /api/admin/shifts — переключить галочку «день отработан» (только OWNER).
// Галочка ставится по текущей ставке работника и замораживается в amount.
export async function POST(request: Request) {
  try {
    if (request.headers.get('x-admin-role') === 'MASTER') {
      return NextResponse.json({ error: 'Недостаточно прав' }, { status: 403 });
    }
    const body = await request.json();
    const parsed = toggleShiftSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Некорректные данные', details: parsed.error.format() },
        { status: 400 }
      );
    }
    const { workerId, date } = parsed.data;
    // @db.Date хранит дату по UTC — парсим как UTC-полуночь, иначе день съезжает
    const day = new Date(`${date}T00:00:00.000Z`);

    const existing = await prisma.workShift.findUnique({
      where: { workerId_date: { workerId, date: day } },
    });
    if (existing) {
      await prisma.workShift.delete({ where: { id: existing.id } });
      return NextResponse.json({ removed: true });
    }

    const worker = await prisma.worker.findUnique({ where: { id: workerId } });
    if (!worker) {
      return NextResponse.json({ error: 'Работник не найден' }, { status: 404 });
    }
    const shift = await prisma.workShift.create({
      data: { workerId, date: day, amount: worker.shiftRate },
    });
    return NextResponse.json(shift, { status: 201 });
  } catch (error) {
    console.error('Ошибка POST /api/admin/shifts:', error);
    return NextResponse.json({ error: 'Не удалось переключить смену' }, { status: 500 });
  }
}

// PATCH /api/admin/shifts — правка суммы/комментария конкретного дня (только OWNER)
export async function PATCH(request: Request) {
  try {
    if (request.headers.get('x-admin-role') === 'MASTER') {
      return NextResponse.json({ error: 'Недостаточно прав' }, { status: 403 });
    }
    const body = await request.json();
    const parsed = updateShiftSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Некорректные данные', details: parsed.error.format() },
        { status: 400 }
      );
    }
    const { id, amount, comment } = parsed.data;
    const shift = await prisma.workShift.update({
      where: { id },
      data: {
        ...(amount !== undefined ? { amount } : {}),
        ...(comment !== undefined ? { comment } : {}),
      },
    });
    return NextResponse.json(shift);
  } catch (error) {
    console.error('Ошибка PATCH /api/admin/shifts:', error);
    return NextResponse.json({ error: 'Не удалось обновить смену' }, { status: 500 });
  }
}
