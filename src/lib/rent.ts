import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { upsertContactByPhone } from './contact';

interface CreateRentInput {
  userId: number;
  bikeId: number;
  days?: number;
  startDate?: Date;
  endDate?: Date;
  totalPrice?: number;
  basePrice?: number | null;
  discountType?: string | null;
  discountValue?: number | null;
  bundleBatteryIds?: number[];
}

// Оформление аренды: бронь байка, запись аренды и ожидающий платёж создаются атомарно
export async function createRent({ userId, bikeId, days, startDate, endDate, totalPrice: explicitTotalPrice, basePrice, discountType, discountValue, bundleBatteryIds }: CreateRentInput) {
  return prisma.$transaction(
    async (tx: Prisma.TransactionClient) => {
    const bike = await tx.bike.findUnique({ where: { id: bikeId } });

    if (!bike) {
      throw new Error('Велосипед не найден');
    }

    if (bike.status !== 'FREE') {
      throw new Error('Велосипед недоступен: он уже в аренде или на сервисе');
    }

    const start = startDate ? new Date(startDate) : new Date();
    const finalEndDate = endDate ? new Date(endDate) : new Date(start);
    let rentDays = days && days > 0 ? days : 1;

    if (!endDate && days && days > 0) {
      finalEndDate.setDate(finalEndDate.getDate() + days);
    } else if (endDate && (!days || days <= 0)) {
      const diffMs = finalEndDate.getTime() - start.getTime();
      rentDays = Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
    } else if (!endDate && (!days || days <= 0)) {
      finalEndDate.setDate(finalEndDate.getDate() + 1);
    }

    const totalPrice = explicitTotalPrice ?? Number(bike.pricePerDay) * rentDays;

    // АКБ в комплекте: до 2 шт., должны быть свободны — занимаем вместе с байком
    const bundleIds = (bundleBatteryIds ?? []).filter((id) => Number.isInteger(id) && id > 0).slice(0, 2);
    let bundleBatteries: { id: number; status: string }[] = [];
    if (bundleIds.length > 0) {
      bundleBatteries = await tx.battery.findMany({
        where: { id: { in: bundleIds } },
        select: { id: true, status: true },
      });
      if (bundleBatteries.length !== bundleIds.length) {
        throw new Error('Один из комплектных аккумуляторов не найден');
      }
      const busy = bundleBatteries.filter((b) => b.status !== 'FREE');
      if (busy.length > 0) {
        throw new Error('Комплектный аккумулятор недоступен: уже в аренде или на сервисе');
      }
      await tx.battery.updateMany({
        where: { id: { in: bundleIds } },
        data: { status: 'RENTED' },
      });
    }

    await tx.bike.update({
      where: { id: bike.id },
      data: { status: 'RENTED' },
    });

    const rent = await tx.rent.create({
      data: {
        userId,
        bikeId: bike.id,
        startDate: start,
        endDate: finalEndDate,
        totalPrice,
        basePrice: basePrice ?? null,
        discountType: discountType ?? null,
        discountValue: discountValue ?? null,
        isActive: true,
        status: 'ACTIVE',
        ...(bundleIds.length > 0
          ? { bundleBatteries: { connect: bundleIds.map((id) => ({ id })) } }
          : {}),
      },
    });

    await tx.payment.create({
      data: {
        rentId: rent.id,
        amount: totalPrice,
        status: 'PENDING',
      },
    });

    return rent;
  },
  { maxWait: 10000, timeout: 60000 }
  );
}

export async function createRentAndMarkContact(input: CreateRentInput & { fullName: string; phone: string }) {
  const rent = await createRent(input);

  await upsertContactByPhone({
    fullName: input.fullName,
    phone: input.phone,
    status: 'CUSTOMER',
    source: 'RENT',
  });

  return rent;
}
