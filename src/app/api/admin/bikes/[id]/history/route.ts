import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

const SERVICE_CATEGORIES = ['REPAIR', 'SERVICE', 'PARTS', 'TOOLS'];

// GET /api/admin/bikes/[id]/history — история байка:
// аренды (по bikeId), ремонт/ТО (MiscTransaction), установленные запчасти (PartTransaction OUT)
export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const bikeId = Number(params.id);
    if (!Number.isInteger(bikeId) || bikeId <= 0) {
      return NextResponse.json({ error: 'Некорректный id' }, { status: 400 });
    }

    const bike = await prisma.bike.findUnique({
      where: { id: bikeId },
      select: {
        id: true,
        name: true,
        mileage: true,
        lastServiceMileage: true,
        serviceIntervalKm: true,
      },
    });
    if (!bike) {
      return NextResponse.json({ error: 'Велосипед не найден' }, { status: 404 });
    }

    const [rents, service, parts, mileageLogs] = await Promise.all([
      prisma.rent.findMany({
        where: { bikeId },
        include: {
          user: { select: { id: true, name: true, phone: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.miscTransaction.findMany({
        where: { bikeId, category: { in: SERVICE_CATEGORIES } },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.partTransaction.findMany({
        where: { bikeId, kind: 'OUT' },
        include: { part: { select: { id: true, name: true, unit: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.mileageLog.findMany({
        where: { bikeId, note: { not: null } },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const serviceTotal = service.reduce(
      (s, t) => s + (t.kind === 'EXPENSE' ? Number(t.amount) : 0),
      0
    );

    return NextResponse.json({ bike, rents, service, parts, mileageLogs, serviceTotal });
  } catch (error) {
    console.error('Ошибка GET /api/admin/bikes/[id]/history:', error);
    return NextResponse.json(
      { error: 'Не удалось загрузить историю байка' },
      { status: 500 }
    );
  }
}
