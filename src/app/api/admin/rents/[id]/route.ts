import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';

// Итог после скидки: PERCENT — процент от ставки, AMOUNT — фиксированная сумма
function applyDiscount(base: number, type: string | null, value: number | null): number {
  if (!type || !value || value <= 0) return Math.round(base * 100) / 100;
  const discounted = type === 'PERCENT' ? base * (1 - value / 100) : base - value;
  return Math.round(Math.max(0, discounted) * 100) / 100;
}

// Освобождает комплектные АКБ, у которых нет собственной активной аренды АКБ
async function releaseBundleBatteries(tx: Prisma.TransactionClient, batteryIds: number[]) {
  if (batteryIds.length === 0) return;
  const busy = await tx.batteryRent.findMany({
    where: { batteryId: { in: batteryIds }, status: { in: ['ACTIVE', 'OVERDUE'] } },
    select: { batteryId: true },
  });
  const busyIds = new Set(busy.map((r) => r.batteryId));
  const freeIds = batteryIds.filter((id) => !busyIds.has(id));
  if (freeIds.length > 0) {
    await tx.battery.updateMany({ where: { id: { in: freeIds } }, data: { status: 'FREE' } });
  }
}

// PATCH - Обновление аренды (завершение, продление, изменение статуса, оплата)
export async function PATCH(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const id = Number(params.id);
    const body = await request.json();
    const {
      status,
      bikeId,
      startDate,
      endDate,
      totalPrice,
      comment,
      extendDays,
      extendBikeId,
      extendPrice,
      paymentStatus,
      paymentMethod,
      mileage,
      mileageNote,
      paidAmount,
      paidMethod,
      debtDueDate,
      penaltyAmount,
      penaltyComment,
      penaltyPaid,
      penaltyMethod,
      basePrice,
      discountType,
      discountValue,
      bundleBatteryIds,
      reminderAt,
      reminderNote,
      reminded,
      remindNote,
    } = body;

    const rent = await prisma.rent.findUnique({
      where: { id },
      include: { bike: true, payment: true, bundleBatteries: { select: { id: true } } },
    });

    if (!rent) {
      return NextResponse.json(
        { error: 'Аренда не найдена' },
        { status: 404 }
      );
    }

    // Опциональный пробег: фиксируется при завершении/продлении аренды
    let mileageValue: number | null = null;
    if (mileage !== undefined && mileage !== null && mileage !== '') {
      const parsed = Number(mileage);
      if (!Number.isFinite(parsed) || parsed < 0 || !Number.isInteger(parsed)) {
        return NextResponse.json(
          { error: 'Некорректное значение пробега' },
          { status: 400 }
        );
      }
      mileageValue = parsed;
    }
    const previousMileage = rent.bike?.mileage ?? null;
    const mileageWarning =
      mileageValue !== null && previousMileage !== null && mileageValue < previousMileage;

    // «Получено сейчас»: полная или частичная оплата (при продлении или отдельно)
    let cashReceived: number | null = null;
    if (paidAmount !== undefined && paidAmount !== null && paidAmount !== '') {
      const parsed = Number(paidAmount);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        return NextResponse.json(
          { error: 'Некорректная сумма оплаты' },
          { status: 400 }
        );
      }
      cashReceived = Math.round(parsed * 100) / 100;
    }

    // Штраф/ущерб: начисление увеличивает долг аренды
    let penaltyCharge: number | null = null;
    if (penaltyAmount !== undefined && penaltyAmount !== null && penaltyAmount !== '') {
      const parsed = Number(penaltyAmount);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        return NextResponse.json(
          { error: 'Некорректная сумма штрафа' },
          { status: 400 }
        );
      }
      penaltyCharge = Math.round(parsed * 100) / 100;
    }

    // Планируемая дата погашения долга (null/'' — снять)
    let debtDueDateProvided = false;
    let parsedDebtDueDate: Date | null = null;
    if (debtDueDate !== undefined) {
      debtDueDateProvided = true;
      if (debtDueDate === null || debtDueDate === '') {
        parsedDebtDueDate = null;
      } else {
        const d = new Date(debtDueDate);
        if (isNaN(d.getTime())) {
          return NextResponse.json(
            { error: 'Некорректная дата погашения долга' },
            { status: 400 }
          );
        }
        parsedDebtDueDate = d;
      }
    }

    let overpaid = false;
    let paidTotalOut = 0;
    let debtOut = 0;
    let penaltiesOut = 0;

    const updatedRentId = await prisma.$transaction(
      async (tx) => {
      let updateData: any = {};
      let extensionCharge = 0;

      // Обновление статуса
      if (status) {
        updateData.status = status;

        const currentBike =
          rent.bike ?? (rent.bikeId ? await tx.bike.findUnique({ where: { id: rent.bikeId } }) : null);

        if (status === 'RETURNED') {
          updateData.isActive = false;
          updateData.actualReturnDate = new Date();
          if (currentBike && currentBike.status !== 'FREE') {
            await tx.bike.update({
              where: { id: currentBike.id },
              data: { status: 'FREE' },
            });
          }
          await releaseBundleBatteries(tx, rent.bundleBatteries.map((b) => b.id));
        }

        if (status === 'COMPLETED' || status === 'CANCELLED') {
          updateData.isActive = false;
          if (currentBike && currentBike.status !== 'FREE') {
            await tx.bike.update({
              where: { id: currentBike.id },
              data: { status: 'FREE' },
            });
          }
          await releaseBundleBatteries(tx, rent.bundleBatteries.map((b) => b.id));
        }

        if (status === 'OVERDUE') {
          updateData.isActive = false;
        }

        // Реактивация/возврат в ACTIVE или OVERDUE — байк снова занят
        if ((status === 'ACTIVE' || status === 'OVERDUE') && currentBike && currentBike.status !== 'RENTED') {
          await tx.bike.update({
            where: { id: currentBike.id },
            data: { status: 'RENTED' },
          });
        }
      }

      // Продление аренды с возможностью замены байка и ручной стоимости
      if (extendDays && extendDays > 0) {
        if (['COMPLETED', 'CANCELLED', 'RETURNED'].includes(rent.status)) {
          throw new Error('Нельзя продлить завершённую или отменённую аренду');
        }

        const extensionDays = Number(extendDays);
        const targetBikeId = extendBikeId ? Number(extendBikeId) : rent.bikeId;
        const targetBike = await tx.bike.findUnique({ where: { id: targetBikeId } });

        if (!targetBike) {
          throw new Error('Выбранный велосипед не найден');
        }

        if (targetBikeId !== rent.bikeId && targetBike.status !== 'FREE') {
          throw new Error('Новый велосипед недоступен для замены');
        }

        let additionalPrice = 0;
        if (extendPrice !== undefined && extendPrice !== null && extendPrice !== '') {
          additionalPrice = Number(extendPrice);
        } else {
          additionalPrice = Number(targetBike.pricePerDay ?? 0) * extensionDays;
        }

        if (!Number.isFinite(additionalPrice) || additionalPrice < 0) {
          throw new Error('Стоимость продления не может быть отрицательной или некорректной');
        }
        extensionCharge = additionalPrice;

        const currentEndDate = new Date(rent.endDate);
        const newEndDate = new Date(currentEndDate);
        newEndDate.setDate(newEndDate.getDate() + extensionDays);

        const newTotalPrice = Number(rent.totalPrice ?? 0) + additionalPrice;
        if (!Number.isFinite(newTotalPrice) || newTotalPrice < 0) {
          throw new Error('Итоговая стоимость аренды некорректна');
        }

        updateData.endDate = newEndDate;
        updateData.totalPrice = newTotalPrice;

        // Замена велосипеда при продлении
        if (targetBikeId !== rent.bikeId) {
          await tx.bike.updateMany({ where: { id: rent.bikeId }, data: { status: 'FREE' } });
          await tx.bike.update({ where: { id: targetBikeId }, data: { status: 'RENTED' } });
          updateData.bikeId = targetBikeId;
        }

        // Если аренда была просрочена, а теперь endDate в будущем — возвращаем ACTIVE
        if (rent.status === 'OVERDUE' && newEndDate > new Date()) {
          updateData.status = 'ACTIVE';
          updateData.isActive = true;
        }

        await tx.rentTransaction.create({
          data: {
            rentId: id,
            type: 'EXTEND',
            amount: additionalPrice,
            comment: `Продление на ${extensionDays} дн.${
              targetBikeId !== rent.bikeId ? ` (замена на ${targetBike.name})` : ''
            }`,
          },
        });
      }

      // Ручная корректировка срока, стоимости и комментария
      if (startDate) {
        updateData.startDate = new Date(startDate);
      }
      if (endDate) {
        updateData.endDate = new Date(endDate);
      }
      if (totalPrice !== undefined && totalPrice !== null && totalPrice !== '') {
        const manualTotal = Number(totalPrice);
        if (!Number.isFinite(manualTotal) || manualTotal < 0) {
          throw new Error('Некорректная стоимость аренды');
        }
        updateData.totalPrice = manualTotal;
      }
      if (comment !== undefined) {
        updateData.comment = comment.trim() || null;
      }

      // Скидка от базовой ставки: basePrice + тип/значение → пересчёт totalPrice
      if (basePrice !== undefined || discountType !== undefined || discountValue !== undefined) {
        const newBase =
          basePrice !== undefined && basePrice !== null && basePrice !== ''
            ? Number(basePrice)
            : Number(rent.basePrice ?? rent.totalPrice ?? 0);
        if (!Number.isFinite(newBase) || newBase < 0) {
          throw new Error('Некорректная базовая ставка');
        }
        const newType =
          discountType !== undefined
            ? (discountType || null)
            : rent.discountType;
        if (newType !== null && newType !== 'PERCENT' && newType !== 'AMOUNT') {
          throw new Error('Некорректный тип скидки');
        }
        const newValue =
          discountValue !== undefined && discountValue !== null && discountValue !== ''
            ? Number(discountValue)
            : Number(rent.discountValue ?? 0);
        if (!Number.isFinite(newValue) || newValue < 0) {
          throw new Error('Некорректное значение скидки');
        }
        updateData.basePrice = newBase;
        updateData.discountType = newType;
        updateData.discountValue = newType ? newValue : null;
        // Явно переданная totalPrice (ручная правка) важнее пересчёта по скидке
        if (totalPrice === undefined) {
          updateData.totalPrice = applyDiscount(newBase, newType, newValue);
        }
      }

      // Комплект АКБ: синхронизация связи и статусов батарей
      if (bundleBatteryIds !== undefined) {
        const ids = Array.isArray(bundleBatteryIds)
          ? bundleBatteryIds.map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 2)
          : [];
        const currentIds = rent.bundleBatteries.map((b) => b.id);
        const added = ids.filter((i) => !currentIds.includes(i));
        const removed = currentIds.filter((i) => !ids.includes(i));

        if (added.length > 0) {
          const addedBatteries = await tx.battery.findMany({
            where: { id: { in: added } },
            select: { id: true, status: true },
          });
          if (addedBatteries.length !== added.length) {
            throw new Error('Один из комплектных аккумуляторов не найден');
          }
          if (addedBatteries.some((b) => b.status !== 'FREE')) {
            throw new Error('Комплектный аккумулятор недоступен: уже в аренде или на сервисе');
          }
          await tx.battery.updateMany({
            where: { id: { in: added } },
            data: { status: 'RENTED' },
          });
        }
        await releaseBundleBatteries(tx, removed);
        updateData.bundleBatteries = { set: ids.map((i) => ({ id: i })) };
      }

      // Замена велосипеда во время аренды
      const newBikeId = bikeId ? Number(bikeId) : null;
      if (newBikeId && newBikeId !== rent.bikeId) {
        const newBike = await tx.bike.findUnique({ where: { id: newBikeId } });
        if (!newBike) {
          throw new Error('Новый велосипед не найден');
        }
        if (newBike.status !== 'FREE') {
          throw new Error('Новый велосипед недоступен для замены');
        }

        await tx.bike.updateMany({ where: { id: rent.bikeId }, data: { status: 'FREE' } });
        await tx.bike.update({ where: { id: newBikeId }, data: { status: 'RENTED' } });

        updateData.bikeId = newBikeId;
      }

      // Итоговая стоимость аренды после всех правок этого запроса
      const effectiveTotal =
        updateData.totalPrice !== undefined && updateData.totalPrice !== null && updateData.totalPrice !== ''
          ? Number(updateData.totalPrice)
          : Number(rent.totalPrice ?? 0);

      // Сколько уже внесено и начислено штрафами — денежный журнал
      const [paidAgg, refundAgg, penaltyAgg] = await Promise.all([
        tx.rentTransaction.aggregate({
          where: { rentId: id, type: 'PAYMENT' },
          _sum: { amount: true },
        }),
        tx.rentTransaction.aggregate({
          where: { rentId: id, type: 'REFUND' },
          _sum: { amount: true },
        }),
        tx.rentTransaction.aggregate({
          where: { rentId: id, type: 'PENALTY' },
          _sum: { amount: true },
        }),
      ]);
      let paidSoFar =
        Number(paidAgg._sum.amount ?? 0) - Number(refundAgg._sum.amount ?? 0);
      let penaltiesTotal = Number(penaltyAgg._sum.amount ?? 0);

      // Начисление штрафа/ущерба — увеличивает начисленное по аренде
      if (penaltyCharge !== null) {
        await tx.rentTransaction.create({
          data: {
            rentId: id,
            type: 'PENALTY',
            amount: penaltyCharge,
            comment:
              typeof penaltyComment === 'string' && penaltyComment.trim()
                ? penaltyComment.trim()
                : 'Штраф/ущерб',
          },
        });
        penaltiesTotal += penaltyCharge;

        // «Оплачен сразу» — сразу проводим оплату тем же способом
        if (penaltyPaid) {
          await tx.rentTransaction.create({
            data: {
              rentId: id,
              type: 'PAYMENT',
              amount: penaltyCharge,
              method: penaltyMethod ?? null,
              comment: 'Оплата штрафа',
            },
          });
          paidSoFar += penaltyCharge;
        }
      }

      // Начислено по аренде: цена аренды + штрафы
      const effectiveCharge = effectiveTotal + penaltiesTotal;

      // Полученные сейчас деньги: полная/частичная оплата или погашение долга
      if (cashReceived !== null) {
        const due = Math.max(0, effectiveCharge - paidSoFar);
        if (cashReceived > due + 0.001) overpaid = true;

        await tx.rentTransaction.create({
          data: {
            rentId: id,
            type: 'PAYMENT',
            amount: cashReceived,
            method: paidMethod ?? null,
            comment: extensionCharge > 0
              ? `Оплата при продлении${cashReceived < extensionCharge ? ' (частичная)' : ''}`
              : 'Внесение оплаты',
          },
        });
        paidSoFar += cashReceived;
      }

      // Обновляем/создаём платёж по аренде
      if (paymentStatus) {
        const allowedPaymentStatuses = ['PENDING', 'COMPLETED', 'FAILED', 'REFUNDED'];
        if (!allowedPaymentStatuses.includes(paymentStatus)) {
          throw new Error('Некорректный статус платежа');
        }

        const paidAt = paymentStatus === 'COMPLETED' ? new Date() : null;

        const finalPaymentAmountSource =
          updateData.totalPrice !== undefined && updateData.totalPrice !== null && updateData.totalPrice !== ''
            ? Number(updateData.totalPrice)
            : rent.payment
            ? Number(rent.payment.amount)
            : Number(rent.totalPrice ?? 0);
        const finalPaymentAmount = Math.round(finalPaymentAmountSource * 100) / 100;

        if (!Number.isFinite(finalPaymentAmount) || finalPaymentAmount < 0) {
          throw new Error('Некорректная сумма платежа');
        }

        if (rent.payment) {
          await tx.payment.update({
            where: { id: rent.payment.id },
            data: {
              amount: finalPaymentAmount,
              status: paymentStatus,
              paymentMethod,
              paidAt,
            },
          });
        } else {
          await tx.payment.create({
            data: {
              rentId: id,
              amount: finalPaymentAmount,
              status: paymentStatus,
              paymentMethod,
              paidAt,
            },
          });
        }

        if (paymentStatus === 'COMPLETED') {
          // Фиксируем только неоплаченный остаток (включая штрафы) — иначе двойной счёт
          const remainder = Math.round(Math.max(0, effectiveCharge - paidSoFar) * 100) / 100;
          if (remainder > 0) {
            await tx.rentTransaction.create({
              data: {
                rentId: id,
                type: 'PAYMENT',
                amount: remainder,
                method: paymentMethod,
                comment: paymentMethod ? `Оплата: ${paymentMethod}` : null,
              },
            });
            paidSoFar += remainder;
          }
        } else if (paymentStatus === 'REFUNDED') {
          await tx.rentTransaction.create({
            data: {
              rentId: id,
              type: 'REFUND',
              amount: finalPaymentAmount,
              method: paymentMethod,
              comment: paymentMethod ? `Возврат: ${paymentMethod}` : null,
            },
          });
          paidSoFar -= finalPaymentAmount;
        }
      }

      // Если частичными взносами аренда покрыта полностью — закрываем ожидающий платёж
      if (
        !paymentStatus &&
        rent.payment &&
        rent.payment.status === 'PENDING' &&
        effectiveCharge > 0 &&
        paidSoFar >= effectiveCharge - 0.001
      ) {
        await tx.payment.update({
          where: { id: rent.payment.id },
          data: {
            status: 'COMPLETED',
            paymentMethod: paidMethod ?? rent.payment.paymentMethod,
            paidAt: new Date(),
          },
        });
      }

      // Долг = начислено (цена + штрафы) − внесено; дата погашения сбрасывается при нулевом долге
      const newDebt = Math.round(Math.max(0, effectiveCharge - paidSoFar) * 100) / 100;
      if (debtDueDateProvided) {
        updateData.debtDueDate = newDebt > 0 ? parsedDebtDueDate : null;
      } else if (newDebt <= 0) {
        updateData.debtDueDate = null;
      }
      paidTotalOut = Math.max(0, Math.round(paidSoFar * 100) / 100);
      debtOut = newDebt;
      penaltiesOut = penaltiesTotal;

      // Задача-напоминание: reminderAt + текст; null/'' — снять задачу
      if (reminderAt !== undefined) {
        if (reminderAt === null || reminderAt === '') {
          updateData.reminderAt = null;
          updateData.reminderNote = null;
        } else {
          const d = new Date(reminderAt);
          if (isNaN(d.getTime())) {
            throw new Error('Некорректная дата напоминания');
          }
          updateData.reminderAt = d;
          updateData.reminderNote =
            typeof reminderNote === 'string' && reminderNote.trim()
              ? reminderNote.trim()
              : null;
        }
      }

      // «Напомнил»: событие в журнал аренды (NOTE, не влияет на долг) + снятие задачи
      if (reminded) {
        updateData.lastRemindedAt = new Date();
        updateData.reminderAt = null;
        updateData.reminderNote = null;
        await tx.rentTransaction.create({
          data: {
            rentId: id,
            type: 'NOTE',
            amount: 0,
            comment:
              typeof remindNote === 'string' && remindNote.trim()
                ? remindNote.trim()
                : 'Напоминание клиенту',
          },
        });
      }

      const updated = await tx.rent.update({
        where: { id },
        data: updateData,
      });

      // Фиксируем пробег на байке, который был в этой аренде
      if (mileageValue !== null) {
        await tx.mileageLog.create({
          data: {
            bikeId: rent.bikeId,
            rentId: id,
            mileage: mileageValue,
            note: typeof mileageNote === 'string' && mileageNote.trim() ? mileageNote.trim() : null,
          },
        });
        await tx.bike.update({
          where: { id: rent.bikeId },
          data: { mileage: mileageValue },
        });
      }

      return updated.id;
    },
    { maxWait: 10000, timeout: 60000 }
    );

    const updatedRent = await prisma.rent.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            phone: true,
          },
        },
        bike: {
          select: {
            id: true,
            name: true,
            externalId: true,
            status: true,
          },
        },
        bundleBatteries: {
          select: { id: true, name: true, serialNumber: true, capacityAh: true },
        },
        payment: true,
      },
    });

    return NextResponse.json({
      ...updatedRent,
      mileageWarning,
      overpaid,
      paidTotal: paidTotalOut,
      debt: debtOut,
      penaltiesTotal: penaltiesOut,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Ошибка при обновлении аренды';
    console.error('Ошибка при обновлении аренды:', error);
    return NextResponse.json(
      { error: message },
      { status: 500 }
    );
  }
}

// DELETE - Удаление аренды (с освобождением велосипеда)
export async function DELETE(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const id = Number(params.id);

    const rent = await prisma.rent.findUnique({
      where: { id },
      include: { bundleBatteries: { select: { id: true } } },
    });

    if (rent) {
      // Освобождаем велосипед
      await prisma.bike.updateMany({
        where: { id: rent.bikeId },
        data: { status: 'FREE' },
      });
      const bundleIds = rent.bundleBatteries.map((b) => b.id);
      if (bundleIds.length > 0) {
        const busy = await prisma.batteryRent.findMany({
          where: { batteryId: { in: bundleIds }, status: { in: ['ACTIVE', 'OVERDUE'] } },
          select: { batteryId: true },
        });
        const busyIds = new Set(busy.map((r) => r.batteryId));
        const freeIds = bundleIds.filter((i) => !busyIds.has(i));
        if (freeIds.length > 0) {
          await prisma.battery.updateMany({ where: { id: { in: freeIds } }, data: { status: 'FREE' } });
        }
      }
    }

    await prisma.rent.delete({
      where: { id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Ошибка при удалении аренды:', error);
    return NextResponse.json(
      { error: 'Ошибка при удалении аренды' },
      { status: 500 }
    );
  }
}
