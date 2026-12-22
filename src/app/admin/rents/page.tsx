'use client';

import React, { useState, useEffect } from 'react';
import { MileagePrompt } from '@/components/admin/MileagePrompt';
import { TxJournal } from '@/components/admin/TxJournal';
import { ReminderModal } from '@/components/admin/ReminderModal';
import { useAdminRole } from '@/lib/useAdminRole';

interface Rent {
  id: number;
  startDate: string;
  endDate: string;
  actualReturnDate?: string | null;
  totalPrice: number;
  basePrice?: number | null;
  discountType?: string | null;
  discountValue?: number | null;
  bundleBatteries?: { id: number; name: string; serialNumber?: string | null; capacityAh?: number | null }[];
  isActive: boolean;
  status: string;
  comment?: string | null;
  paidTotal?: number;
  debt?: number;
  penaltiesTotal?: number;
  debtDueDate?: string | null;
  reminderAt?: string | null;
  reminderNote?: string | null;
  lastRemindedAt?: string | null;
  user: {
    id: number;
    name: string;
    phone: string;
  };
  bike: {
    id: number;
    name: string;
    externalId?: string | null;
    status: string;
  };
  payment?: {
    id: number;
    amount: number;
    status: string;
    paymentMethod?: string | null;
    paidAt?: string | null;
  };
}

interface Bike {
  id: number;
  name: string;
  externalId?: string | null;
  status: string;
  pricePerDay: number;
  mileage?: number | null;
}

export default function RentsPage() {
  const role = useAdminRole();
  const isMaster = role === 'MASTER';
  const [rents, setRents] = useState<Rent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filter, setFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [remRent, setRemRent] = useState<Rent | null>(null);
  const [menuRent, setMenuRent] = useState<{ rent: Rent; x: number; y: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [extendRentId, setExtendRentId] = useState<number | null>(null);
  const [extendDays, setExtendDays] = useState<string>('1');
  const [extendBikeId, setExtendBikeId] = useState<string>('');
  const [extendPrice, setExtendPrice] = useState<string>('');
  const [extendPriceManuallySet, setExtendPriceManuallySet] = useState(false);
  const [extendMileage, setExtendMileage] = useState('');
  const [extendPayMode, setExtendPayMode] = useState<'FULL' | 'PARTIAL' | 'LATER'>('LATER');
  const [extendPaidAmount, setExtendPaidAmount] = useState('');
  const [extendPaidMethod, setExtendPaidMethod] = useState('CASH');
  const [extendDebtDue, setExtendDebtDue] = useState('');
  const [isExtending, setIsExtending] = useState(false);
  const [payRent, setPayRent] = useState<Rent | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('CASH');
  const [payDue, setPayDue] = useState('');
  const [payBusy, setPayBusy] = useState(false);
  const [penRent, setPenRent] = useState<Rent | null>(null);
  const [penAmount, setPenAmount] = useState('');
  const [penComment, setPenComment] = useState('');
  const [penPaid, setPenPaid] = useState(false);
  const [penMethod, setPenMethod] = useState('CASH');
  const [penBusy, setPenBusy] = useState(false);
  const [pendingStatus, setPendingStatus] = useState<{ rent: Rent; status: string } | null>(null);
  const [statusSaving, setStatusSaving] = useState(false);
  const [paymentMethods, setPaymentMethods] = useState<Record<number, string>>({});

  const [editingRent, setEditingRent] = useState<Rent | null>(null);
  const [editStart, setEditStart] = useState('');
  const [editEnd, setEditEnd] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editBasePrice, setEditBasePrice] = useState('');
  const [editDiscType, setEditDiscType] = useState<'' | 'PERCENT' | 'AMOUNT'>('');
  const [editDiscValue, setEditDiscValue] = useState('');
  const [editPriceManual, setEditPriceManual] = useState(false);
  const [editComment, setEditComment] = useState('');
  const [editBikeId, setEditBikeId] = useState('');

  const [bikes, setBikes] = useState<Bike[]>([]);

  const toInputDate = (dateString: string) => {
    const d = new Date(dateString);
    const offset = d.getTimezoneOffset() * 60000;
    return new Date(d.getTime() - offset).toISOString().split('T')[0];
  };

  const fetchRents = async () => {
    try {
      const url = filter === 'ALL' 
        ? '/api/admin/rents' 
        : `/api/admin/rents?status=${filter}`;
      
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setRents(data);
      }
    } catch (err) {
      console.error('Ошибка загрузки аренд:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchRents();
  }, [filter]);

  useEffect(() => {
    fetch('/api/admin/bikes')
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => setBikes(Array.isArray(data) ? data : []))
      .catch((err) => console.error('Ошибка загрузки автопарка:', err));
  }, []);

  // Авторасчёт стоимости продления при смене дней или байка
  useEffect(() => {
    if (extendRentId !== null && !extendPriceManuallySet) {
      const selectedBike = bikes.find((b) => String(b.id) === extendBikeId);
      const days = Number(extendDays) || 0;
      if (selectedBike) {
        setExtendPrice(String(Number(selectedBike.pricePerDay) * days));
      }
    }
  }, [extendDays, extendBikeId, extendPriceManuallySet, extendRentId, bikes]);

  const applyStatus = async (id: number, newStatus: string, mileage?: number | null) => {
    try {
      const res = await fetch(`/api/admin/rents/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(mileage != null ? { status: newStatus, mileage } : { status: newStatus }),
      });

      if (res.ok) {
        fetchRents();
      }
    } catch (err) {
      console.error('Ошибка при обновлении статуса:', err);
    }
  };

  const handleStatusChange = async (id: number, newStatus: string) => {
    const rent = rents.find((r) => r.id === id);
    if (rent && (newStatus === 'COMPLETED' || newStatus === 'RETURNED')) {
      setPendingStatus({ rent, status: newStatus });
      return;
    }
    await applyStatus(id, newStatus);
  };

  const submitStatusMileage = async (mileage: number | null) => {
    if (!pendingStatus) return;
    setStatusSaving(true);
    try {
      await applyStatus(pendingStatus.rent.id, pendingStatus.status, mileage);
      setPendingStatus(null);
    } finally {
      setStatusSaving(false);
    }
  };

  const openExtend = (rent: Rent) => {
    const selectedBike = bikes.find((b) => b.id === rent.bike.id);
    const days = 1;
    setExtendRentId(rent.id);
    setExtendDays(String(days));
    setExtendBikeId(String(rent.bike.id));
    setExtendPriceManuallySet(false);
    setExtendPayMode('LATER');
    setExtendPaidAmount('');
    setExtendPaidMethod('CASH');
    setExtendDebtDue('');
    setError(null);
    setNotice(null);

    if (selectedBike) {
      setExtendPrice(String(Number(selectedBike.pricePerDay) * days));
    }
  };

  const closeExtendModal = () => {
    setExtendRentId(null);
    setExtendDays('1');
    setExtendBikeId('');
    setExtendPrice('');
    setExtendPriceManuallySet(false);
    setExtendMileage('');
    setExtendPayMode('LATER');
    setExtendPaidAmount('');
    setExtendPaidMethod('CASH');
    setExtendDebtDue('');
    setError(null);
  };

  const handleExtend = async () => {
    if (!extendRentId) return;
    const days = Number(extendDays);
    if (!days || days <= 0) {
      setError('Укажите корректное количество дней продления');
      return;
    }
    const priceVal = extendPrice.trim() === '' ? undefined : Number(extendPrice);
    const bikeForPrice = bikes.find((b) => String(b.id) === extendBikeId);
    const effectivePrice = priceVal ?? (bikeForPrice ? Number(bikeForPrice.pricePerDay) * days : 0);

    let paidAmountVal: number | undefined;
    let debtDueDateVal: string | undefined;
    if (extendPayMode === 'FULL') {
      paidAmountVal = effectivePrice;
    } else if (extendPayMode === 'PARTIAL') {
      const amount = Number(extendPaidAmount);
      if (!amount || amount <= 0) {
        setError('Укажите внесённую сумму');
        return;
      }
      if (amount < effectivePrice && !extendDebtDue) {
        setError('Укажите планируемую дату погашения остатка');
        return;
      }
      paidAmountVal = amount;
      debtDueDateVal = extendDebtDue || undefined;
    } else {
      debtDueDateVal = extendDebtDue || undefined;
    }

    setIsExtending(true);
    setError(null);
    setNotice(null);

    try {
      const res = await fetch(`/api/admin/rents/${extendRentId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          extendDays: days,
          extendBikeId: extendBikeId ? Number(extendBikeId) : undefined,
          extendPrice: priceVal,
          mileage: extendMileage.trim() !== '' ? Number(extendMileage) : undefined,
          paidAmount: paidAmountVal,
          paidMethod: paidAmountVal !== undefined ? extendPaidMethod : undefined,
          debtDueDate: debtDueDateVal,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || 'Не удалось продлить аренду');
        return;
      }

      let msg = `Аренда №${extendRentId} продлена на ${days} дн.`;
      if (data.debt > 0) {
        msg += `, остаток к оплате ${Number(data.debt).toLocaleString('ru-RU')} ₽`;
      }
      if (data.overpaid) msg += ' (сумма превышала долг)';
      setNotice(msg);
      closeExtendModal();
      fetchRents();
    } catch (err) {
      console.error('Ошибка продления аренды:', err);
      setError('Нет связи с сервером');
    } finally {
      setIsExtending(false);
    }
  };

  const openPay = (rent: Rent) => {
    setPayRent(rent);
    setPayAmount(String(rent.debt ?? ''));
    setPayMethod('CASH');
    setPayDue(rent.debtDueDate ? toInputDate(rent.debtDueDate) : '');
    setError(null);
    setNotice(null);
  };

  const submitPay = async () => {
    if (!payRent) return;
    const amount = Number(payAmount);
    if (!amount || amount <= 0) {
      setError('Укажите корректную сумму оплаты');
      return;
    }
    setPayBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/rents/${payRent.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paidAmount: amount,
          paidMethod: payMethod,
          debtDueDate: payDue || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Не удалось внести оплату');
        return;
      }
      let msg = `Оплата ${amount.toLocaleString('ru-RU')} ₽ внесена по аренде #${payRent.id}`;
      if (data.debt > 0) msg += `, остаток долга ${Number(data.debt).toLocaleString('ru-RU')} ₽`;
      if (data.overpaid) msg += ' (сумма превышала долг)';
      setNotice(msg);
      setPayRent(null);
      fetchRents();
    } catch {
      setError('Нет связи с сервером');
    } finally {
      setPayBusy(false);
    }
  };

  const openPenalty = (rent: Rent) => {
    setPenRent(rent);
    setPenAmount('');
    setPenComment('');
    setPenPaid(false);
    setPenMethod('CASH');
    setError(null);
    setNotice(null);
  };

  const submitPenalty = async () => {
    if (!penRent) return;
    const amount = Number(penAmount);
    if (!amount || amount <= 0) {
      setError('Укажите корректную сумму штрафа');
      return;
    }
    setPenBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/rents/${penRent.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          penaltyAmount: amount,
          penaltyComment: penComment || undefined,
          penaltyPaid: penPaid,
          penaltyMethod: penPaid ? penMethod : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Не удалось начислить штраф');
        return;
      }
      let msg = `Штраф ${amount.toLocaleString('ru-RU')} ₽ начислен по аренде #${penRent.id}`;
      if (penPaid) msg += ' (оплачен сразу)';
      else if (data.debt > 0) msg += `, долг ${Number(data.debt).toLocaleString('ru-RU')} ₽`;
      setNotice(msg);
      setPenRent(null);
      fetchRents();
    } catch {
      setError('Нет связи с сервером');
    } finally {
      setPenBusy(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Удалить аренду?')) return;

    try {
      const res = await fetch(`/api/admin/rents/${id}`, {
        method: 'DELETE',
      });

      if (res.ok) {
        fetchRents();
      }
    } catch (err) {
      console.error('Ошибка при удалении аренды:', err);
    }
  };

  const handleReturn = (rent: Rent) => {
    setPendingStatus({ rent, status: 'RETURNED' });
  };

  const handleEdit = (rent: Rent) => {
    setEditingRent(rent);
    setEditStart(toInputDate(rent.startDate));
    setEditEnd(toInputDate(rent.endDate));
    setEditPrice(String(rent.totalPrice));
    setEditBasePrice(String(rent.basePrice ?? rent.totalPrice));
    setEditDiscType((rent.discountType as '' | 'PERCENT' | 'AMOUNT') || '');
    setEditDiscValue(rent.discountValue != null ? String(rent.discountValue) : '');
    setEditPriceManual(false);
    setEditComment(rent.comment || '');
    setEditBikeId(String(rent.bike.id));
  };

  const recalcEditPrice = (base: string, type: '' | 'PERCENT' | 'AMOUNT', value: string) => {
    const b = Number(base);
    if (!Number.isFinite(b) || b < 0) return;
    const v = Number(value) || 0;
    const total = !type || v <= 0 ? b : type === 'PERCENT' ? b * (1 - v / 100) : b - v;
    setEditPrice(String(Math.round(Math.max(0, total) * 100) / 100));
  };

  const handleSaveEdit = async () => {
    if (!editingRent) return;

    try {
      const res = await fetch(`/api/admin/rents/${editingRent.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bikeId: editBikeId ? Number(editBikeId) : undefined,
          startDate: editStart,
          endDate: editEnd,
          totalPrice: Number(editPrice),
          basePrice: editBasePrice !== '' ? Number(editBasePrice) : undefined,
          discountType: editDiscType || null,
          discountValue: editDiscType ? Number(editDiscValue) || 0 : null,
          comment: editComment,
        }),
      });

      if (res.ok) {
        setEditingRent(null);
        fetchRents();
      } else {
        const data = await res.json();
        console.error('Ошибка сохранения аренды:', data.error);
      }
    } catch (err) {
      console.error('Ошибка связи при сохранении аренды:', err);
    }
  };

  const handlePayment = async (id: number, method: string) => {
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/rents/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentStatus: 'COMPLETED', paymentMethod: method }),
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || 'Не удалось обновить платёж');
        return;
      }

      setNotice('Платёж отмечен');
      fetchRents();
    } catch (err) {
      console.error('Ошибка при обновлении платежа:', err);
      setError('Нет связи с сервером');
    }
  };

  const getStatusBadge = (status: string) => {
    const badges: Record<string, string> = {
      ACTIVE: 'bg-emerald-950 text-emerald-400 border border-emerald-800',
      RETURNED: 'bg-amber-950 text-amber-400 border border-amber-800',
      COMPLETED: 'bg-blue-950 text-blue-400 border border-blue-800',
      CANCELLED: 'bg-slate-950 text-slate-400 border border-slate-800',
      OVERDUE: 'bg-rose-950 text-rose-400 border border-rose-800',
    };
    return badges[status] || 'bg-slate-950 text-slate-400 border border-slate-800';
  };

  const getStatusLabel = (status: string) => {
    const labels: Record<string, string> = {
      ACTIVE: 'Активна',
      RETURNED: 'Возвращена',
      COMPLETED: 'Завершена',
      CANCELLED: 'Отменена',
      OVERDUE: 'Просрочена',
    };
    return labels[status] || status;
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  };

  const isOverdue = (endDate: string, status: string) => {
    if (status !== 'ACTIVE') return false;
    return new Date(endDate) < new Date();
  };

  // Поиск по имени/телефону/байку — подстрокой, регистр не важен
  const searchTerms = search.toLowerCase().split(/\s+/).filter(Boolean);
  const visibleRents = searchTerms.length
    ? rents.filter((r) =>
        searchTerms.every((t) =>
          [r.user.name, r.user.phone, r.bike.name, r.bike.externalId ?? '']
            .some((v) => v.toLowerCase().includes(t))
        )
      )
    : rents;

  const daysOverdueCount = (rent: Rent) =>
    Math.max(0, Math.floor((Date.now() - new Date(rent.endDate).getTime()) / (24 * 60 * 60 * 1000)));

  // Генерация строк таблицы
  const rentRows: React.ReactElement[] = [];

  if (isLoading) {
    rentRows.push(
      <tr key="loading" className="border-b border-slate-800">
        <td colSpan={10} className="p-4 text-center text-slate-400">Загрузка данных...</td>
      </tr>
    );
  } else if (visibleRents.length === 0) {
    rentRows.push(
      <tr key="empty" className="border-b border-slate-800">
        <td colSpan={10} className="p-4 text-center text-slate-400">Аренды не найдены</td>
      </tr>
    );
  } else {
    visibleRents.forEach((rent) => {
      const overdue = isOverdue(rent.endDate, rent.status);
      const daysOverdue = daysOverdueCount(rent);
      
      rentRows.push(
        <tr key={rent.id} className={`border-b border-slate-800 hover:bg-slate-900/50 transition-colors ${overdue ? 'bg-rose-950/20' : ''}`}>
          <td className="p-4 font-medium text-white">{rent.id}</td>
          <td className="p-4 text-white">
            <a href={`/admin/clients/${rent.user.id}`} className="hover:text-cyan-400 transition-colors">
              {rent.user.name}
            </a>
          </td>
          <td className="p-4 text-slate-300">{rent.user.phone}</td>
          <td className="p-4 text-slate-300 whitespace-nowrap">
            {rent.bike.name}{rent.bike.externalId ? ` (ID: ${rent.bike.externalId})` : ''}
            {(rent.bundleBatteries?.length ?? 0) > 0 && (
              <span
                className="ml-1.5 px-1.5 py-0.5 rounded text-[11px] text-amber-400 bg-amber-950/50 border border-amber-800/60 align-middle"
                title={rent.bundleBatteries!.map((b) => `АКБ: ${b.name}`).join(', ')}
              >
                🔋×{rent.bundleBatteries!.length}
              </span>
            )}
          </td>
          <td className="p-4 text-slate-300">{formatDate(rent.startDate)}</td>
          <td className="p-4 text-slate-300">{formatDate(rent.endDate)}</td>
          <td className="p-4 text-center">
            {rent.status === 'OVERDUE' || overdue ? (
              <span className="text-xl font-bold text-rose-400">+{daysOverdue} дн.</span>
            ) : ['ACTIVE'].includes(rent.status) ? (
              <span className="text-sm text-slate-500">—</span>
            ) : (
              <span className="text-sm text-slate-600">·</span>
            )}
          </td>
          <td className="p-4">
            <span className="text-emerald-400 font-medium">{rent.totalPrice.toLocaleString()} ₽</span>
            {(rent.penaltiesTotal ?? 0) > 0 && (
              <span className="block text-xs text-orange-400">
                штрафы {Number(rent.penaltiesTotal).toLocaleString('ru-RU')} ₽
              </span>
            )}
            {(rent.debt ?? 0) > 0 && ((rent.paidTotal ?? 0) > 0 || Boolean(rent.debtDueDate) || (rent.penaltiesTotal ?? 0) > 0) ? (
              <span className="block text-xs text-rose-400">
                долг {Number(rent.debt).toLocaleString('ru-RU')} ₽
                {rent.debtDueDate ? ` до ${formatDate(rent.debtDueDate)}` : ''}
              </span>
            ) : (rent.paidTotal ?? 0) > 0 ? (
              <span className="block text-xs text-slate-500">оплачено</span>
            ) : null}
          </td>
          <td className="p-4 text-sm">
            <span className={`px-2 py-1 rounded text-xs ${getStatusBadge(rent.status)}`}>
              {getStatusLabel(rent.status)}
            </span>
            {overdue && <span className="ml-2 text-xs text-rose-400">(Просрочена)</span>}
            {rent.reminderAt && (
              <span className={`block mt-1 text-xs ${new Date(rent.reminderAt).getTime() < Date.now() ? 'text-rose-400' : 'text-amber-400'}`}>
                ⏰ {formatDate(rent.reminderAt)}{rent.reminderNote ? ` · ${rent.reminderNote}` : ''}
              </span>
            )}
            {rent.lastRemindedAt && (
              <span className="block mt-0.5 text-xs text-slate-600">
                напоминалось {formatDate(rent.lastRemindedAt)}
              </span>
            )}
          </td>
          <td className="p-4 text-right">
            <div className="flex items-center justify-end gap-1 whitespace-nowrap">
              <button
                onClick={() => setRemRent(rent)}
                className="px-1.5 py-1 bg-amber-700 hover:bg-amber-600 text-white rounded text-[11px] transition-colors"
                title="Напоминание / задача"
              >
                ⏰
              </button>
              {!isMaster && ['ACTIVE', 'OVERDUE'].includes(rent.status) && (
                <>
                  <button
                    onClick={() => openExtend(rent)}
                    className="px-2 py-1 bg-cyan-600 hover:bg-cyan-500 text-white rounded text-[11px] transition-colors"
                  >
                    Продлить
                  </button>
                  <button
                    onClick={() => handleReturn(rent)}
                    className="px-2 py-1 bg-emerald-700 hover:bg-emerald-600 text-white rounded text-[11px] transition-colors"
                  >
                    Вернуть
                  </button>
                </>
              )}
              {!isMaster && (rent.debt ?? 0) > 0 && ((rent.paidTotal ?? 0) > 0 || Boolean(rent.debtDueDate) || (rent.penaltiesTotal ?? 0) > 0) && (
                <button
                  onClick={() => openPay(rent)}
                  className="px-2 py-1 bg-violet-600 hover:bg-violet-500 text-white rounded text-[11px] transition-colors"
                >
                  Оплата
                </button>
              )}
              <a
                href={`/admin/documents?rentId=${rent.id}`}
                className="px-1.5 py-1 bg-slate-700 hover:bg-slate-600 text-white rounded text-[11px] transition-colors"
                title="Документы"
              >
                Док.
              </a>
              {!isMaster && (
                <button
                  onClick={(e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    setMenuRent(menuRent?.rent.id === rent.id ? null : { rent, x: r.right, y: r.bottom });
                  }}
                  className={`px-2 py-1 rounded text-[11px] transition-colors ${
                    menuRent?.rent.id === rent.id
                      ? 'bg-amber-600 text-white'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                  }`}
                  title="Ещё действия"
                >
                  ⋯
                </button>
              )}
            </div>
          </td>
        </tr>
      );
    });
  }

  const extendRent = extendRentId ? rents.find((r) => r.id === extendRentId) : undefined;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6 font-sans">
      <div className="max-w-7xl mx-auto">
        <h1 className="text-3xl font-bold bg-gradient-to-r from-cyan-500 to-blue-500 bg-clip-text text-transparent mb-8">
          Управление арендами
        </h1>

        {error && (
          <div className="mb-6 px-4 py-3 rounded-lg bg-rose-950/60 border border-rose-800 text-rose-300 text-sm">
            {error}
          </div>
        )}
        {notice && (
          <div className="mb-6 px-4 py-3 rounded-lg bg-emerald-950/60 border border-emerald-800 text-emerald-300 text-sm">
            {notice}
          </div>
        )}

        {/* Фильтры */}
        <div className="mb-4">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Поиск: имя, телефон, байк, ID байка..."
            className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-lg px-4 py-2.5 text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
          />
        </div>
        <div className="mb-6 flex flex-wrap items-center gap-4">
          <button
            onClick={() => setFilter('ALL')}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              filter === 'ALL'
                ? 'bg-cyan-500 text-slate-950'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            Все
          </button>
          <button
            onClick={() => setFilter('ACTIVE')}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              filter === 'ACTIVE'
                ? 'bg-emerald-500 text-slate-950'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            Активные
          </button>
          <button
            onClick={() => setFilter('COMPLETED')}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              filter === 'COMPLETED'
                ? 'bg-blue-500 text-slate-950'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            Завершенные
          </button>
          <button
            onClick={() => setFilter('OVERDUE')}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              filter === 'OVERDUE'
                ? 'bg-rose-500 text-slate-950'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            Просроченные
          </button>
          <a
            href="/api/admin/rents/export"
            className="ml-auto px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-sm font-medium transition-colors"
          >
            Выгрузка CSV
          </a>
        </div>

        {/* Таблица аренд */}
        <div className="bg-slate-900/50 border border-slate-800 backdrop-blur-md rounded-xl overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-900/80">
                <th className="p-4 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider">ID</th>
                <th className="p-4 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider">Клиент</th>
                <th className="p-4 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider">Телефон</th>
                <th className="p-4 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider">Велосипед</th>
                <th className="p-4 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider">Начало</th>
                <th className="p-4 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider">Окончание</th>
                <th className="p-4 text-center text-xs font-semibold text-slate-400 uppercase tracking-wider">Просрочка</th>
                <th className="p-4 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider">Стоимость</th>
                <th className="p-4 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider">Статус</th>
                <th className="p-4 text-right text-xs font-semibold text-slate-400 uppercase tracking-wider">Действия</th>
              </tr>
            </thead>
            <tbody>
              {rentRows}
            </tbody>
          </table>
        </div>

        {/* Модал редактирования аренды */}
        {editingRent && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
              <h2 className="mb-4 text-lg font-semibold text-slate-100">
                Редактирование аренды #{editingRent.id}
              </h2>
              <p className="mb-4 text-sm text-slate-400">
                {editingRent.user.name} · {editingRent.user.phone}
                <br />
                {editingRent.bike.name}{editingRent.bike.externalId ? ` (ID: ${editingRent.bike.externalId})` : ''}
              </p>

              <div className="mb-4">
                <label className="mb-1 block text-xs font-medium text-slate-400">Велосипед</label>
                <select
                  value={editBikeId}
                  onChange={(e) => setEditBikeId(e.target.value)}
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-white focus:outline-none focus:border-cyan-500"
                >
                  {bikes
                    .filter((bike) => bike.status === 'FREE' || bike.id === editingRent.bike.id)
                    .map((bike) => (
                      <option key={bike.id} value={bike.id}>
                        {bike.name}{bike.externalId ? ` (ID: ${bike.externalId})` : ''} — {bike.status === 'FREE' ? 'Свободен' : 'Выдан'}
                      </option>
                    ))}
                </select>
              </div>

              <div className="mb-4 grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-400">Начало</label>
                  <input
                    type="date"
                    value={editStart}
                    onChange={(e) => setEditStart(e.target.value)}
                    className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-400">Окончание</label>
                  <input
                    type="date"
                    value={editEnd}
                    onChange={(e) => setEditEnd(e.target.value)}
                    className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              {(editingRent.bundleBatteries?.length ?? 0) > 0 && (
                <p className="mb-4 text-sm text-slate-400">
                  АКБ в комплекте: {editingRent.bundleBatteries!.map((b) => `${b.name}${b.capacityAh ? ` · ${Number(b.capacityAh)}Ah` : ''}`).join(' + ')}
                </p>
              )}

              <div className="mb-4 grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-400">Базовая ставка, ₽</label>
                  <input
                    type="number"
                    min="0"
                    value={editBasePrice}
                    onChange={(e) => {
                      setEditBasePrice(e.target.value);
                      if (!editPriceManual) recalcEditPrice(e.target.value, editDiscType, editDiscValue);
                    }}
                    className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-400">Скидка</label>
                  <div className="flex gap-1.5">
                    <select
                      value={editDiscType}
                      onChange={(e) => {
                        const t = e.target.value as '' | 'PERCENT' | 'AMOUNT';
                        setEditDiscType(t);
                        if (!editPriceManual) recalcEditPrice(editBasePrice, t, editDiscValue);
                      }}
                      className="w-16 rounded-lg border border-slate-800 bg-slate-950 px-2 py-2 text-white focus:outline-none focus:border-cyan-500"
                    >
                      <option value="">—</option>
                      <option value="PERCENT">%</option>
                      <option value="AMOUNT">₽</option>
                    </select>
                    <input
                      type="number"
                      min="0"
                      value={editDiscValue}
                      onChange={(e) => {
                        setEditDiscValue(e.target.value);
                        if (!editPriceManual) recalcEditPrice(editBasePrice, editDiscType, e.target.value);
                      }}
                      disabled={!editDiscType}
                      className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-white focus:outline-none focus:border-cyan-500 disabled:opacity-40"
                      placeholder="0"
                    />
                  </div>
                </div>
              </div>

              <div className="mb-4">
                <label className="mb-1 block text-xs font-medium text-slate-400">Стоимость, ₽</label>
                <input
                  type="number"
                  min="0"
                  value={editPrice}
                  onChange={(e) => {
                    setEditPrice(e.target.value);
                    setEditPriceManual(true);
                  }}
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-white focus:outline-none focus:border-cyan-500"
                />
                {editDiscType && !editPriceManual && (
                  <p className="mt-1 text-xs text-slate-500">
                    {editBasePrice || '0'} ₽ − скидка {editDiscValue || '0'}{editDiscType === 'PERCENT' ? '%' : ' ₽'}
                  </p>
                )}
              </div>

              <div className="mb-4">
                <label className="mb-1 block text-xs font-medium text-slate-400">Комментарий</label>
                <textarea
                  value={editComment}
                  onChange={(e) => setEditComment(e.target.value)}
                  rows={3}
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <details className="mb-4">
                <summary className="mb-2 cursor-pointer select-none text-xs font-medium text-slate-400 hover:text-slate-300">
                  Журнал операций
                </summary>
                <TxJournal
                  listUrl={`/api/admin/rent-transactions?rentId=${editingRent.id}`}
                  itemUrl={(id) => `/api/admin/rent-transactions/${id}`}
                  onChanged={fetchRents}
                  onTotals={(t) => setEditPrice(String(t.totalPrice))}
                />
              </details>

              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setEditingRent(null)}
                  className="rounded-lg bg-slate-800 px-4 py-2 text-sm text-slate-300 hover:bg-slate-700 transition-colors"
                >
                  Отмена
                </button>
                <button
                  onClick={handleSaveEdit}
                  className="rounded-lg bg-cyan-600 px-4 py-2 text-sm text-white hover:bg-cyan-500 transition-colors"
                >
                  Сохранить
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Модал продления аренды */}
        {extendRentId && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
              <h2 className="mb-4 text-lg font-semibold text-slate-100">
                Продление аренды #{extendRentId}
              </h2>
              {extendRent && (
                <p className="mb-4 text-sm text-slate-400">
                  {extendRent.user.name} · {extendRent.user.phone}
                  <br />
                  {extendRent.bike.name}
                  {extendRent.bike.externalId ? ` (ID: ${extendRent.bike.externalId})` : ''}
                </p>
              )}

              <div className="mb-4">
                <label className="mb-1 block text-xs font-medium text-slate-400">
                  Количество дней
                </label>
                <input
                  type="number"
                  min="1"
                  value={extendDays}
                  onChange={(e) => setExtendDays(e.target.value)}
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="mb-4">
                <label className="mb-1 block text-xs font-medium text-slate-400">
                  Заменить на байк
                </label>
                <select
                  value={extendBikeId}
                  onChange={(e) => setExtendBikeId(e.target.value)}
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-white focus:outline-none focus:border-cyan-500"
                >
                  {bikes
                    .filter(
                      (bike) =>
                        bike.status === 'FREE' || (extendRent && bike.id === extendRent.bike.id)
                    )
                    .map((bike) => (
                      <option key={bike.id} value={bike.id}>
                        {bike.name}
                        {bike.externalId ? ` (ID: ${bike.externalId})` : ''} —{' '}
                        {bike.status === 'FREE' ? 'Свободен' : 'Выдан'}
                      </option>
                    ))}
                </select>
              </div>

              <div className="mb-4">
                <label className="mb-1 block text-xs font-medium text-slate-400">
                  Стоимость продления, ₽
                </label>
                <input
                  type="number"
                  min="0"
                  value={extendPrice}
                  onChange={(e) => {
                    setExtendPrice(e.target.value);
                    setExtendPriceManuallySet(true);
                  }}
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-white focus:outline-none focus:border-cyan-500"
                />
                <p className="mt-1 text-xs text-slate-500">
                  Если оставить пустым — рассчитается автоматически по тарифу байка.
                </p>
              </div>

              {/* Оплата продления */}
              <div className="mb-4 rounded-lg border border-slate-800 bg-slate-950/50 p-3">
                <label className="mb-2 block text-xs font-medium text-slate-400">
                  Оплата продления
                </label>
                <div className="mb-3 flex flex-wrap gap-2">
                  {([
                    { value: 'LATER', label: 'Оплатит позже' },
                    { value: 'FULL', label: 'Полностью' },
                    { value: 'PARTIAL', label: 'Частично' },
                  ] as const).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setExtendPayMode(opt.value)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                        extendPayMode === opt.value
                          ? 'bg-violet-600 text-white'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {extendPayMode !== 'LATER' && (
                  <div className="grid grid-cols-2 gap-3 mb-3">
                    <div>
                      <label className="mb-1 block text-xs text-slate-500">Внесено, ₽</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={extendPayMode === 'FULL' ? (extendPrice || '') : extendPaidAmount}
                        onChange={(e) => setExtendPaidAmount(e.target.value)}
                        disabled={extendPayMode === 'FULL'}
                        className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-white focus:outline-none focus:border-cyan-500 disabled:opacity-60"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs text-slate-500">Способ оплаты</label>
                      <select
                        value={extendPaidMethod}
                        onChange={(e) => setExtendPaidMethod(e.target.value)}
                        className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-white focus:outline-none focus:border-cyan-500"
                      >
                        <option value="CASH">Наличные</option>
                        <option value="SBP">СБП</option>
                        <option value="CARD">Карта</option>
                        <option value="TRANSFER">Перевод</option>
                      </select>
                    </div>
                  </div>
                )}

                {extendPayMode === 'PARTIAL' &&
                  Number(extendPaidAmount) > 0 &&
                  Number(extendPaidAmount) < (Number(extendPrice) || 0) && (
                    <p className="mb-3 text-xs text-violet-400">
                      Останется долг: {((Number(extendPrice) || 0) - Number(extendPaidAmount)).toLocaleString('ru-RU')} ₽
                    </p>
                  )}

                {(extendPayMode === 'PARTIAL' || extendPayMode === 'LATER') && (
                  <div>
                    <label className="mb-1 block text-xs text-slate-500">
                      Планируемая дата погашения{extendPayMode === 'PARTIAL' ? ' *' : ' (необязательно)'}
                    </label>
                    <input
                      type="date"
                      value={extendDebtDue}
                      onChange={(e) => setExtendDebtDue(e.target.value)}
                      className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-white focus:outline-none focus:border-cyan-500 [color-scheme:dark]"
                    />
                  </div>
                )}
              </div>

              <div className="mb-4">
                <label className="mb-1 block text-xs font-medium text-slate-400">
                  Пробег, км (необязательно)
                  {(() => {
                    const current = bikes.find((b) => String(b.id) === extendBikeId)?.mileage;
                    return current != null ? (
                      <span className="text-slate-500"> — было {current.toLocaleString('ru-RU')} км</span>
                    ) : null;
                  })()}
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={extendMileage}
                  onChange={(e) => setExtendMileage(e.target.value)}
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-white focus:outline-none focus:border-cyan-500"
                  placeholder="Оставьте пустым, чтобы не записывать"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  onClick={closeExtendModal}
                  className="rounded-lg bg-slate-800 px-4 py-2 text-sm text-slate-300 hover:bg-slate-700 transition-colors"
                >
                  Отмена
                </button>
                <button
                  onClick={handleExtend}
                  disabled={isExtending}
                  className="rounded-lg bg-cyan-600 px-4 py-2 text-sm text-white hover:bg-cyan-500 disabled:opacity-50 transition-colors"
                >
                  {isExtending ? 'Сохранение...' : 'Продлить'}
                </button>
              </div>
            </div>
          </div>
        )}

        {payRent && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
              <h2 className="mb-4 text-lg font-semibold text-slate-100">
                Внесение оплаты — аренда #{payRent.id}
              </h2>
              <p className="mb-4 text-sm text-slate-400">
                {payRent.user.name} · {payRent.user.phone}
                <br />
                {payRent.bike.name}{payRent.bike.externalId ? ` (ID: ${payRent.bike.externalId})` : ''}
              </p>
              <p className="mb-4 text-sm">
                <span className="text-slate-400">
                  Внесено {Number(payRent.paidTotal ?? 0).toLocaleString('ru-RU')} ₽ из {Number(payRent.totalPrice).toLocaleString('ru-RU')} ₽ ·{' '}
                </span>
                <span className="text-rose-400 font-medium">
                  долг {Number(payRent.debt ?? 0).toLocaleString('ru-RU')} ₽
                </span>
              </p>

              <div className="mb-4">
                <label className="mb-1 block text-xs font-medium text-slate-400">Сумма, ₽</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-white focus:outline-none focus:border-cyan-500"
                />
                {Number(payAmount) > 0 && Number(payAmount) < Number(payRent.debt ?? 0) && (
                  <p className="mt-1 text-xs text-violet-400">
                    Останется долг: {(Number(payRent.debt ?? 0) - Number(payAmount)).toLocaleString('ru-RU')} ₽
                  </p>
                )}
              </div>

              <div className="mb-4 grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-400">Способ оплаты</label>
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value)}
                    className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-white focus:outline-none focus:border-cyan-500"
                  >
                    <option value="CASH">Наличные</option>
                    <option value="SBP">СБП</option>
                    <option value="CARD">Карта</option>
                    <option value="TRANSFER">Перевод</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-400">
                    Погасить до (если останется долг)
                  </label>
                  <input
                    type="date"
                    value={payDue}
                    onChange={(e) => setPayDue(e.target.value)}
                    className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-white focus:outline-none focus:border-cyan-500 [color-scheme:dark]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  onClick={() => !payBusy && setPayRent(null)}
                  disabled={payBusy}
                  className="rounded-lg bg-slate-800 px-4 py-2 text-sm text-slate-300 hover:bg-slate-700 disabled:opacity-50 transition-colors"
                >
                  Отмена
                </button>
                <button
                  onClick={submitPay}
                  disabled={payBusy}
                  className="rounded-lg bg-violet-600 px-4 py-2 text-sm text-white hover:bg-violet-500 disabled:opacity-50 transition-colors"
                >
                  {payBusy ? 'Сохранение...' : 'Внести'}
                </button>
              </div>
            </div>
          </div>
        )}

        {penRent && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
              <h2 className="mb-4 text-lg font-semibold text-slate-100">
                Штраф / ущерб — аренда #{penRent.id}
              </h2>
              <p className="mb-4 text-sm text-slate-400">
                {penRent.user.name} · {penRent.user.phone}
                <br />
                {penRent.bike.name}{penRent.bike.externalId ? ` (ID: ${penRent.bike.externalId})` : ''}
                {' '}· {penRent.status === 'ACTIVE' ? 'активна' : 'закрыта'}
              </p>

              <div className="mb-4">
                <label className="mb-1 block text-xs font-medium text-slate-400">Сумма штрафа, ₽</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={penAmount}
                  onChange={(e) => setPenAmount(e.target.value)}
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="mb-4">
                <label className="mb-1 block text-xs font-medium text-slate-400">Причина</label>
                <input
                  type="text"
                  value={penComment}
                  onChange={(e) => setPenComment(e.target.value)}
                  placeholder="Например: ущерб — разбита фара"
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="mb-4">
                <label className="flex items-center gap-2 text-sm text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={penPaid}
                    onChange={(e) => setPenPaid(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-600 bg-slate-900 accent-cyan-500"
                  />
                  Оплачен сразу
                </label>
                <p className="mt-1 text-xs text-slate-500">
                  {penPaid
                    ? 'Штраф будет оприходован как оплата — долг не вырастет'
                    : 'Сумма добавится к долгу по аренде'}
                </p>
              </div>

              {penPaid && (
                <div className="mb-4">
                  <label className="mb-1 block text-xs font-medium text-slate-400">Способ оплаты</label>
                  <select
                    value={penMethod}
                    onChange={(e) => setPenMethod(e.target.value)}
                    className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-white focus:outline-none focus:border-cyan-500"
                  >
                    <option value="CASH">Наличные</option>
                    <option value="SBP">СБП</option>
                    <option value="CARD">Карта</option>
                    <option value="TRANSFER">Перевод</option>
                  </select>
                </div>
              )}

              <div className="flex justify-end gap-2">
                <button
                  onClick={() => !penBusy && setPenRent(null)}
                  disabled={penBusy}
                  className="rounded-lg bg-slate-800 px-4 py-2 text-sm text-slate-300 hover:bg-slate-700 disabled:opacity-50 transition-colors"
                >
                  Отмена
                </button>
                <button
                  onClick={submitPenalty}
                  disabled={penBusy}
                  className="rounded-lg bg-orange-600 px-4 py-2 text-sm text-white hover:bg-orange-500 disabled:opacity-50 transition-colors"
                >
                  {penBusy ? 'Сохранение...' : 'Начислить'}
                </button>
              </div>
            </div>
          </div>
        )}

        {pendingStatus && (
          <MileagePrompt
            title={
              pendingStatus.status === 'RETURNED'
                ? `Возврат по аренде #${pendingStatus.rent.id}`
                : `Завершение аренды #${pendingStatus.rent.id}`
            }
            subtitle={`${pendingStatus.rent.user.name} · ${pendingStatus.rent.bike.name}${pendingStatus.rent.bike.externalId ? ` (ID: ${pendingStatus.rent.bike.externalId})` : ''}`}
            currentMileage={
              bikes.find((b) => b.id === pendingStatus.rent.bike.id)?.mileage ?? null
            }
            busy={statusSaving}
            onSubmit={submitStatusMileage}
            onCancel={() => !statusSaving && setPendingStatus(null)}
          />
        )}

        {remRent && (
          <ReminderModal
            rent={remRent}
            patchUrl={(id) => `/api/admin/rents/${id}`}
            onDone={fetchRents}
            onClose={() => setRemRent(null)}
          />
        )}

        {/* Меню «⋯» вторичных действий по аренде — fixed, чтобы не резало overflow таблицы */}
        {menuRent && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setMenuRent(null)} />
            <div
              className="fixed z-40 w-60 rounded-lg border border-slate-700 bg-slate-900 p-2 shadow-2xl space-y-1"
              style={{ top: menuRent.y + 4, right: `calc(100vw - ${menuRent.x}px)` }}
            >
              <button
                onClick={() => { const r = menuRent.rent; setMenuRent(null); handleEdit(r); }}
                className="w-full px-2 py-1.5 rounded text-left text-xs text-slate-200 hover:bg-slate-800 transition-colors"
              >
                ✎ Редактировать
              </button>
              <div className="flex items-center gap-2 px-2 py-1">
                <span className="text-[10px] text-slate-500 shrink-0">Статус:</span>
                <select
                  value={menuRent.rent.status}
                  onChange={(e) => { const r = menuRent.rent; setMenuRent(null); handleStatusChange(r.id, e.target.value); }}
                  className="flex-1 bg-slate-800 border border-slate-700 rounded px-1.5 py-1 text-[11px] text-white"
                >
                  <option value="ACTIVE">Активна</option>
                  <option value="RETURNED">Возвращена</option>
                  <option value="COMPLETED">Завершена</option>
                  <option value="CANCELLED">Отменена</option>
                  <option value="OVERDUE">Просрочена</option>
                </select>
              </div>
              <button
                onClick={() => { const r = menuRent.rent; setMenuRent(null); openPenalty(r); }}
                className="w-full px-2 py-1.5 rounded text-left text-xs text-orange-300 hover:bg-slate-800 transition-colors"
              >
                ⚠ Штраф
              </button>
              {(!menuRent.rent.payment || menuRent.rent.payment.status !== 'COMPLETED') && (
                <div className="flex items-center gap-1 px-1 py-1">
                  <select
                    value={paymentMethods[menuRent.rent.id] || 'CASH'}
                    onChange={(e) => setPaymentMethods({ ...paymentMethods, [menuRent.rent.id]: e.target.value })}
                    className="flex-1 bg-slate-800 border border-slate-700 rounded px-1.5 py-1 text-[11px] text-white"
                  >
                    <option value="CASH">Наличные</option>
                    <option value="SBP">СБП</option>
                    <option value="CARD">Карта</option>
                    <option value="TRANSFER">Перевод</option>
                  </select>
                  <button
                    onClick={() => { const r = menuRent.rent; setMenuRent(null); handlePayment(r.id, paymentMethods[r.id] || 'CASH'); }}
                    className="px-2 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-[11px] transition-colors"
                  >
                    Оплатить
                  </button>
                </div>
              )}
              <button
                onClick={() => { const r = menuRent.rent; setMenuRent(null); handleDelete(r.id); }}
                className="w-full px-2 py-1.5 rounded text-left text-xs text-rose-300 hover:bg-slate-800 transition-colors"
              >
                ✕ Удалить
              </button>
            </div>
          </>
        )}

        {/* Статистика */}
        <div className="mt-6 grid grid-cols-4 gap-4">
          <div className="bg-slate-900/50 border border-slate-800 p-4 rounded-xl">
            <div className="text-2xl font-bold text-emerald-400">{rents.filter(r => r.status === 'ACTIVE').length}</div>
            <div className="text-xs text-slate-400">Активных</div>
          </div>
          <div className="bg-slate-900/50 border border-slate-800 p-4 rounded-xl">
            <div className="text-2xl font-bold text-blue-400">{rents.filter(r => r.status === 'COMPLETED').length}</div>
            <div className="text-xs text-slate-400">Завершено</div>
          </div>
          <div className="bg-slate-900/50 border border-slate-800 p-4 rounded-xl">
            <div className="text-2xl font-bold text-rose-400">{rents.filter(r => r.status === 'OVERDUE').length}</div>
            <div className="text-xs text-slate-400">Просрочено</div>
          </div>
          <div className="bg-slate-900/50 border border-slate-800 p-4 rounded-xl">
            <div className="text-2xl font-bold text-slate-400">{rents.length}</div>
            <div className="text-xs text-slate-400">Всего</div>
          </div>
        </div>
      </div>
    </div>
  );
}