import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';

const updateWorkerSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  active: z.boolean().optional(),
  shiftRate: z.number().finite().min(0).max(1000000).optional(),
  commissionPct: z.number().finite().min(0).max(100).optional(),
  note: z.string().max(1000).optional().nullable(),
});

// PATCH /api/admin/workers/[id] — правка работника (только OWNER)
export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    if (request.headers.get('x-admin-role') === 'MASTER') {
      return NextResponse.json({ error: 'Недостаточно прав' }, { status: 403 });
    }
    const id = Number(params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: 'Некорректный ID' }, { status: 400 });
    }
    const body = await request.json();
    const parsed = updateWorkerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Некорректные данные', details: parsed.error.format() },
        { status: 400 }
      );
    }
    const { name, ...rest } = parsed.data;
    const worker = await prisma.worker.update({
      where: { id },
      data: { ...(name !== undefined ? { name: name.trim() } : {}), ...rest },
    });
    return NextResponse.json(worker);
  } catch (error) {
    console.error('Ошибка PATCH /api/admin/workers/[id]:', error);
    return NextResponse.json({ error: 'Не удалось обновить работника' }, { status: 500 });
  }
}
