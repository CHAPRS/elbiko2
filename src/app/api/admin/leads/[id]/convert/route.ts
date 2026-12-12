import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { createRent } from '@/lib/rent';
import { createBatteryRent } from '@/lib/batteryRent';
import { upsertContactByPhone } from '@/lib/contact';

// POST - Превращение заявки в аренду: создаёт курьера (если новый), аренду и закрывает заявку
export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const leadId = Number(params.id);
    const body = await request.json().catch(() => ({}));
    const bikeId = body.bikeId ? Number(body.bikeId) : null;
    const batteryId = body.batteryId ? Number(body.batteryId) : null;

    const lead = await prisma.lead.findUnique({ where: { id: leadId } });

    if (!lead) {
      return NextResponse.json({ error: 'Заявка не найдена' }, { status: 404 });
    }

    if (lead.rentId || lead.batteryRentId) {
      return NextResponse.json(
        { error: 'По этой заявке уже оформлена аренда' },
        { status: 409 }
      );
    }

    const isBattery = lead.itemType === 'BATTERY' || batteryId !== null;

    const startDate = body.startDate ? new Date(body.startDate) : (lead.startDate ? new Date(lead.startDate) : undefined);
    const endDate = body.endDate ? new Date(body.endDate) : (lead.endDate ? new Date(lead.endDate) : undefined);

    const rentDays =
      body.days !== undefined && body.days !== null && body.days !== ''
        ? Number(body.days)
        : lead.rentDays && lead.rentDays > 0
        ? Number(lead.rentDays)
        : undefined;

    const totalPrice =
      body.totalPrice !== undefined && body.totalPrice !== null && body.totalPrice !== ''
        ? Number(body.totalPrice)
        : lead.totalPrice !== null && lead.totalPrice !== undefined
        ? Number(lead.totalPrice)
        : undefined;

    if (isBattery) {
      const targetBatteryId = batteryId ?? lead.batteryId;

      if (!targetBatteryId) {
        return NextResponse.json(
          { error: 'Выберите аккумулятор для оформления аренды' },
          { status: 400 }
        );
      }

      const user = await prisma.user.upsert({
        where: { phone: lead.phone },
        update: { name: lead.name },
        create: { phone: lead.phone, name: lead.name },
      });

      const batteryRent = await createBatteryRent({
        userId: user.id,
        batteryId: targetBatteryId,
        startDate,
        endDate,
        days: rentDays,
        totalPrice,
      });

      await upsertContactByPhone({
        fullName: lead.name,
        phone: lead.phone,
        status: 'CUSTOMER',
        source: 'ADMIN',
      });

      const updatedLead = await prisma.lead.update({
        where: { id: leadId },
        data: {
          status: 'CONFIRMED',
          processedAt: new Date(),
          batteryRentId: batteryRent.id,
          batteryId: targetBatteryId,
        },
        include: { battery: true },
      });

      return NextResponse.json({ lead: updatedLead, batteryRentId: batteryRent.id }, { status: 201 });
    }

    const targetBikeId = bikeId ?? lead.bikeId;

    if (!targetBikeId) {
      return NextResponse.json(
        { error: 'Выберите велосипед для оформления аренды' },
        { status: 400 }
      );
    }

    const user = await prisma.user.upsert({
      where: { phone: lead.phone },
      update: { name: lead.name },
      create: { phone: lead.phone, name: lead.name },
    });

    // АКБ в комплекте: приоритет — body, иначе из заявки
    const bundleIds = Array.isArray(body.bundleBatteryIds)
      ? (body.bundleBatteryIds as unknown[]).map((n) => Number(n)).filter((n) => Number.isInteger(n) && n > 0).slice(0, 2)
      : Array.isArray(lead.bundleBatteryIds)
        ? (lead.bundleBatteryIds as unknown[]).map((n) => Number(n)).filter((n) => Number.isInteger(n) && n > 0).slice(0, 2)
        : [];

    const rent = await createRent({
      userId: user.id,
      bikeId: targetBikeId,
      startDate,
      endDate,
      days: rentDays,
      totalPrice,
      basePrice: lead.basePrice ? Number(lead.basePrice) : null,
      discountType: lead.discountType ?? null,
      discountValue: lead.discountValue ? Number(lead.discountValue) : null,
      bundleBatteryIds: bundleIds,
    });

    await upsertContactByPhone({
      fullName: lead.name,
      phone: lead.phone,
      status: 'CUSTOMER',
      source: 'ADMIN',
    });

    const updatedLead = await prisma.lead.update({
      where: { id: leadId },
      data: {
        status: 'CONFIRMED',
        processedAt: new Date(),
        rentId: rent.id,
        bikeId: targetBikeId,
      },
      include: { bike: true },
    });

    return NextResponse.json({ lead: updatedLead, rentId: rent.id }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Не удалось оформить аренду по заявке';
    console.error('Ошибка при конвертации заявки в аренду:', error);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
