'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { BIKE_STATUSES, BIKE_STATUS_LABELS, BikeStatus } from '@/lib/bikeStatus';
import { useAdminRole } from '@/lib/useAdminRole';

interface Bike {
  id: number;
  name: string;
  status: BikeStatus;
  speed: string;
  range: string;
  motor: string;
  isWaterproof: boolean;
  pricePerDay: string | number;
  externalId: string | null;
  imageUrl: string | null;
  purchasePrice?: string | number | null;
  purchaseDate?: string | null;
  mileage?: number | null;
  serviceIntervalKm?: number | null;
  lastServiceMileage?: number | null;
  _count?: { rents: number };
}

interface BikeForm {
  name: string;
  speed: string;
  range: string;
  motor: string;
  pricePerDay: string;
  externalId: string;
  imageUrl: string;
  isWaterproof: boolean;
  purchasePrice: string;
  purchaseDate: string;
  mileage: string;
  serviceIntervalKm: string;
}

interface HistoryRent {
  id: number;
  status: string;
  startDate: string;
  endDate: string;
  actualReturnDate: string | null;
  totalPrice: string | number;
  createdAt: string;
  user: { id: number; name: string; phone: string };
}

interface HistoryService {
  id: number;
  kind: string;
  title: string;
  amount: string | number;
  method: string | null;
  category: string | null;
  comment: string | null;
  createdAt: string;
}

interface HistoryPart {
  id: number;
  qty: string | number;
  price: string | number | null;
  comment: string | null;
  createdAt: string;
  part: { id: number; name: string; unit: string };
}

interface HistoryMileageLog {
  id: number;
  mileage: number;
  note: string | null;
  createdAt: string;
}

interface BikeHistory {
  bike: {
    id: number;
    name: string;
    mileage: number | null;
    lastServiceMileage: number | null;
    serviceIntervalKm: number | null;
  };
  rents: HistoryRent[];
  service: HistoryService[];
  parts: HistoryPart[];
  mileageLogs: HistoryMileageLog[];
  serviceTotal: number;
}

interface ServiceForm {
  works: string;
  date: string;
  cost: string;
  category: 'REPAIR' | 'SERVICE';
}

const EMPTY_FORM: BikeForm = {
  name: '',
  speed: '',
  range: '',
  motor: '',
  pricePerDay: '500',
  externalId: '',
  imageUrl: '',
  isWaterproof: false,
  purchasePrice: '',
  purchaseDate: '',
  mileage: '',
  serviceIntervalKm: '',
};

const STATUS_BADGE: Record<BikeStatus, string> = {
  FREE: 'bg-emerald-950 text-emerald-400 border-emerald-800',
  RENTED: 'bg-amber-950 text-amber-400 border-amber-800',
  MAINTENANCE: 'bg-rose-950 text-rose-400 border-rose-800',
};

const RENT_STATUS_BADGE: Record<string, string> = {
  ACTIVE: 'bg-emerald-950 text-emerald-400 border border-emerald-800',
  RETURNED: 'bg-amber-950 text-amber-400 border border-amber-800',
  COMPLETED: 'bg-blue-950 text-blue-400 border border-blue-800',
  CANCELLED: 'bg-slate-950 text-slate-400 border border-slate-800',
  OVERDUE: 'bg-rose-950 text-rose-400 border border-rose-800',
};

const RENT_STATUS_LABELS: Record<string, string> = {
  ACTIVE: 'Активна',
  RETURNED: 'Возвращена',
  COMPLETED: 'Завершена',
  CANCELLED: 'Отменена',
  OVERDUE: 'Просрочена',
};

const SERVICE_CATEGORY_LABELS: Record<string, string> = {
  REPAIR: 'Ремонт',
  SERVICE: 'ТО',
  PARTS: 'Запчасти',
  TOOLS: 'Оборудование/инструменты',
};

const SERVICE_CATEGORY_BADGE: Record<string, string> = {
  REPAIR: 'bg-rose-950 text-rose-400 border border-rose-800',
  SERVICE: 'bg-sky-950 text-sky-400 border border-sky-800',
  PARTS: 'bg-violet-950 text-violet-400 border border-violet-800',
  TOOLS: 'bg-slate-800 text-slate-300 border border-slate-700',
};

function formatDate(date: string): string {
  return new Date(date).toLocaleDateString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

type HistoryTab = 'rents' | 'service' | 'parts';

export default function AdminPage() {
  const role = useAdminRole();
  const isMaster = role === 'MASTER';
  const [bikes, setBikes] = useState<Bike[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<BikeForm>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isReconciling, setIsReconciling] = useState(false);
  const [historyBike, setHistoryBike] = useState<Bike | null>(null);
  const [history, setHistory] = useState<BikeHistory | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyTab, setHistoryTab] = useState<HistoryTab>('rents');
  const [svcFormOpen, setSvcFormOpen] = useState(false);
  const [svcSaving, setSvcSaving] = useState(false);
  const [svcForm, setSvcForm] = useState<ServiceForm>({
    works: '',
    date: '',
    cost: '',
    category: 'REPAIR',
  });

  const fetchBikes = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/bikes');
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || 'Не удалось загрузить автопарк');
        return;
      }

      setBikes(data);
      setError(null);
    } catch (err) {
      console.error('Ошибка загрузки данных:', err);
      setError('Нет связи с сервером');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchBikes();
  }, [fetchBikes]);

  const closeForm = () => {
    setFormOpen(false);
    setForm(EMPTY_FORM);
    setEditingId(null);
  };

  const handleReconcile = async () => {
    setIsReconciling(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/bikes/reconcile', { method: 'POST' });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || 'Не удалось сверить статусы');
        return;
      }

      await fetchBikes();
      setError(
        data.fixed > 0
          ? `Сверка выполнена: обновлено ${data.fixed} байков. В аренде ${data.rentedBikeCount}.`
          : `Сверка выполнена: расхождений не найдено. В аренде ${data.rentedBikeCount}.`
      );
    } catch (err) {
      console.error('Ошибка сверки статусов:', err);
      setError('Нет связи с сервером');
    } finally {
      setIsReconciling(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!form.name || !form.speed || !form.range || !form.motor) {
      setError('Заполните название, скорость, запас хода и мотор');
      return;
    }

    setIsSaving(true);

    const payload = {
      ...form,
      pricePerDay: Number(form.pricePerDay),
      imageUrl: form.imageUrl || null,
      purchasePrice: form.purchasePrice.trim() !== '' ? Number(form.purchasePrice) : null,
      purchaseDate: form.purchaseDate || null,
      mileage: form.mileage.trim() !== '' ? Number(form.mileage) : null,
      serviceIntervalKm: form.serviceIntervalKm.trim() !== '' ? Number(form.serviceIntervalKm) : null,
      ...(editingId ? { id: editingId } : {}),
    };

    try {
      const res = await fetch('/api/admin/bikes', {
        method: editingId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || 'Не удалось сохранить велосипед');
        return;
      }

      closeForm();
      setError(null);
      fetchBikes();
    } catch (err) {
      console.error('Ошибка при сохранении:', err);
      setError('Нет связи с сервером');
    } finally {
      setIsSaving(false);
    }
  };

  const handleEdit = (bike: Bike) => {
    setEditingId(bike.id);
    setForm({
      name: bike.name,
      speed: bike.speed,
      range: bike.range,
      motor: bike.motor,
      pricePerDay: String(bike.pricePerDay),
      externalId: bike.externalId || '',
      imageUrl: bike.imageUrl || '',
      isWaterproof: bike.isWaterproof,
      purchasePrice: bike.purchasePrice != null ? String(bike.purchasePrice) : '',
      purchaseDate: bike.purchaseDate ? bike.purchaseDate.split('T')[0] : '',
      mileage: bike.mileage != null ? String(bike.mileage) : '',
      serviceIntervalKm: bike.serviceIntervalKm != null ? String(bike.serviceIntervalKm) : '',
    });
    setFormOpen(true);
  };

  const handleUpdateStatus = async (id: number, status: BikeStatus) => {
    try {
      const res = await fetch('/api/admin/bikes', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status }),
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || 'Не удалось обновить статус');
        return;
      }

      setError(null);
      fetchBikes();
    } catch (err) {
      console.error('Ошибка при обновлении статуса:', err);
      setError('Нет связи с сервером');
    }
  };

  const handleDeleteBike = async (id: number) => {
    if (!confirm('Удалить велосипед?')) return;

    try {
      const res = await fetch(`/api/admin/bikes?id=${id}`, { method: 'DELETE' });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || 'Не удалось удалить велосипед');
        return;
      }

      if (editingId === id) closeForm();
      if (historyBike?.id === id) setHistoryBike(null);
      setError(null);
      fetchBikes();
    } catch (err) {
      console.error('Ошибка при удалении:', err);
      setError('Нет связи с сервером');
    }
  };

  const loadHistory = async (bike: Bike) => {
    setHistoryLoading(true);
    try {
      const res = await fetch(`/api/admin/bikes/${bike.id}/history`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Не удалось загрузить историю');
        return;
      }
      setHistory(data);
    } catch (err) {
      console.error('Ошибка загрузки истории:', err);
      setError('Нет связи с сервером');
    } finally {
      setHistoryLoading(false);
    }
  };

  const openHistory = (bike: Bike) => {
    setHistoryBike(bike);
    setHistory(null);
    setHistoryTab('rents');
    setSvcFormOpen(false);
    setSvcForm({
      works: '',
      date: new Date().toISOString().slice(0, 10),
      cost: '',
      category: 'REPAIR',
    });
    loadHistory(bike);
  };

  // Ручная запись о ремонте/ТО: со стоимостью — расход в «Прочих операциях»,
  // без стоимости — запись в журнал пробега байка.
  const submitServiceRecord = async () => {
    const bike = historyBike;
    if (!bike) return;
    const works = svcForm.works.trim();
    if (!works) {
      setError('Укажите, какие работы проведены');
      return;
    }
    if (!svcForm.date) {
      setError('Укажите дату');
      return;
    }
    const cost = Number(svcForm.cost);
    const isoDate = new Date(`${svcForm.date}T12:00:00`).toISOString();
    setSvcSaving(true);
    try {
      if (Number.isFinite(cost) && cost > 0) {
        const res = await fetch('/api/admin/finance', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: 'EXPENSE',
            title: works,
            amount: cost,
            category: svcForm.category,
            bikeId: bike.id,
            createdAt: isoDate,
          }),
        });
        const json = await res.json();
        if (!res.ok) {
          setError(json.error || 'Не удалось сохранить запись');
          return;
        }
      } else {
        if (bike.mileage == null) {
          setError('Без стоимости запись идёт в журнал пробега — укажите стоимость или сначала задайте пробег байка');
          return;
        }
        const res = await fetch(`/api/admin/bikes/${bike.id}/mileage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mileage: bike.mileage,
            note: `${svcForm.category === 'SERVICE' ? 'ТО' : 'Ремонт'}: ${works}`,
            createdAt: isoDate,
          }),
        });
        const json = await res.json();
        if (!res.ok) {
          setError(json.error || 'Не удалось сохранить запись');
          return;
        }
      }
      setSvcForm({
        works: '',
        date: new Date().toISOString().slice(0, 10),
        cost: '',
        category: 'REPAIR',
      });
      setSvcFormOpen(false);
      setError(null);
      await loadHistory(bike);
    } catch {
      setError('Нет связи с сервером');
    } finally {
      setSvcSaving(false);
    }
  };

  const stats = BIKE_STATUSES.map((status) => ({
    status,
    count: bikes.filter((bike) => bike.status === status).length,
  }));

  // Лента «Ремонт и ТО»: финансовые операции + записи журнала пробега, по дате
  const serviceItems: Array<
    | { key: string; date: string; kind: 'tx'; tx: HistoryService }
    | { key: string; date: string; kind: 'log'; log: HistoryMileageLog }
  > = history
    ? [
        ...history.service.map((tx) => ({ key: `tx-${tx.id}`, date: tx.createdAt, kind: 'tx' as const, tx })),
        ...history.mileageLogs.map((log) => ({ key: `log-${log.id}`, date: log.createdAt, kind: 'log' as const, log })),
      ].sort((a, b) => +new Date(b.date) - +new Date(a.date))
    : [];

  const bikeRows: React.ReactElement[] = [];

  if (isLoading) {
    bikeRows.push(
      <tr key="loading" className="border-b border-slate-800">
        <td colSpan={7} className="p-4 text-center text-slate-400">Загрузка данных...</td>
      </tr>
    );
  } else if (bikes.length === 0) {
    bikeRows.push(
      <tr key="empty" className="border-b border-slate-800">
        <td colSpan={7} className="p-4 text-center text-slate-400">Велосипеды не найдены</td>
      </tr>
    );
  } else {
    bikes.forEach((bike) => {
      const badgeClass = `px-2 py-1 rounded text-xs border ${STATUS_BADGE[bike.status] ?? 'bg-slate-800 text-slate-300 border-slate-700'}`;

      bikeRows.push(
        <tr key={bike.id} className="border-b border-slate-800 hover:bg-slate-900/50 transition-colors align-top">
          <td className="p-4 font-medium text-white">{bike.name}</td>
          <td className="p-4 text-slate-400 text-sm whitespace-nowrap">
            {bike.externalId || <span className="text-slate-600">—</span>}
          </td>
          <td className="p-4 text-slate-300 text-sm">
            <div>{bike.speed} · {bike.range} · {bike.motor}</div>
            {bike.isWaterproof && <div className="text-xs text-sky-400">☔ аквазащита</div>}
          </td>
          <td className="p-4 text-slate-200 text-sm whitespace-nowrap">{Number(bike.pricePerDay)} ₽/сут</td>
          <td className="p-4 text-slate-300 text-sm whitespace-nowrap">
            {bike.mileage != null ? `${Number(bike.mileage).toLocaleString('ru-RU')} км` : <span className="text-slate-600">—</span>}
            {bike.purchasePrice != null && (
              <div className="text-xs text-slate-500">закупка {Number(bike.purchasePrice).toLocaleString('ru-RU')} ₽</div>
            )}
            {bike.serviceIntervalKm != null && bike.serviceIntervalKm > 0 && bike.mileage != null && (() => {
              const remaining = bike.serviceIntervalKm - (bike.mileage - (bike.lastServiceMileage ?? 0));
              return remaining <= 0
                ? <div className="text-xs text-rose-400 font-medium">ТО просрочено на {Math.abs(remaining).toLocaleString('ru-RU')} км</div>
                : <div className="text-xs text-slate-500">до ТО {remaining.toLocaleString('ru-RU')} км</div>;
            })()}
          </td>
          <td className="p-4 text-sm font-semibold whitespace-nowrap">
            <span className={badgeClass}>{BIKE_STATUS_LABELS[bike.status] ?? bike.status}</span>
          </td>
          <td className="p-4 text-right space-x-2 space-y-1 whitespace-nowrap">
            <button
              onClick={() => openHistory(bike)}
              className="px-2 py-1 bg-sky-800 hover:bg-sky-700 text-white rounded text-xs transition-colors"
            >
              История
            </button>
            <button
              onClick={() => handleEdit(bike)}
              className="px-2 py-1 bg-slate-700 hover:bg-slate-600 text-white rounded text-xs transition-colors"
            >
              Изменить
            </button>
            {bike.status !== 'FREE' && (
              <button
                onClick={() => handleUpdateStatus(bike.id, 'FREE')}
                className="px-2 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-xs transition-colors"
              >
                Освободить
              </button>
            )}
            {bike.status !== 'MAINTENANCE' && (
              <button
                onClick={() => handleUpdateStatus(bike.id, 'MAINTENANCE')}
                className="px-2 py-1 bg-rose-600 hover:bg-rose-500 text-white rounded text-xs transition-colors"
              >
                Сервис
              </button>
            )}
            {!isMaster && (
              <button
                onClick={() => handleDeleteBike(bike.id)}
                className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-rose-400 border border-rose-900 rounded text-xs transition-colors"
              >
                Удалить
              </button>
            )}
          </td>
        </tr>
      );
    });
  }

  const inputClass = 'w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-amber-500';
  const labelClass = 'block text-xs font-medium text-slate-400 mb-1';

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6 font-sans">
      <div className="max-w-6xl mx-auto">
        <div className="flex items-start justify-between mb-8 gap-3">
          <h1 className="text-3xl font-bold bg-gradient-to-r from-amber-500 to-orange-500 bg-clip-text text-transparent">
            Панель администратора Elbiko
          </h1>
          <div className="flex gap-2 shrink-0">
            <button
              onClick={() => { setForm(EMPTY_FORM); setEditingId(null); setFormOpen(true); }}
              className="px-3 py-2 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-slate-950 font-bold rounded-lg text-sm transition-all"
            >
              + Добавить байк
            </button>
            <button
              onClick={handleReconcile}
              disabled={isReconciling}
              className="px-3 py-2 bg-slate-800 hover:bg-slate-700 disabled:bg-slate-700 text-white rounded-lg text-sm transition-colors"
            >
              {isReconciling ? 'Сверка...' : 'Сверить статусы'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <div className="bg-slate-900/50 border border-slate-800 rounded-xl p-4">
            <div className="text-xs text-slate-400">Всего в парке</div>
            <div className="text-2xl font-bold text-white">{bikes.length}</div>
          </div>
          {stats.map(({ status, count }) => (
            <div key={status} className="bg-slate-900/50 border border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-400">{BIKE_STATUS_LABELS[status]}</div>
              <div className="text-2xl font-bold text-white">{count}</div>
            </div>
          ))}
        </div>

        {error && (
          <div className="mb-6 px-4 py-3 rounded-lg bg-rose-950/60 border border-rose-800 text-rose-300 text-sm">
            {error}
          </div>
        )}

        <div className="bg-slate-900/50 border border-slate-800 backdrop-blur-md p-6 rounded-xl overflow-x-auto">
          <h2 className="text-xl font-semibold text-amber-500 mb-4">Управление автопарком</h2>
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 text-xs uppercase tracking-wider">
                <th className="p-4">Модель</th>
                <th className="p-4">ID байка</th>
                <th className="p-4">Характеристики</th>
                <th className="p-4">Тариф</th>
                <th className="p-4">Пробег</th>
                <th className="p-4">Статус</th>
                <th className="p-4 text-right">Действия</th>
              </tr>
            </thead>
            <tbody>
              {bikeRows}
            </tbody>
          </table>
        </div>
      </div>

      {/* Модал: добавление / редактирование байка */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={closeForm}
        >
          <div
            className="w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-xl p-6 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-semibold text-amber-500">
                {editingId ? `Редактирование #${editingId}` : 'Добавить электровелосипед'}
              </h2>
              <button
                onClick={closeForm}
                className="text-slate-400 hover:text-white text-xl leading-none px-2"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelClass}>Название модели</label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className={inputClass}
                  placeholder="Например, Monster Long Range"
                />
              </div>

              <div>
                <label className={labelClass}>ID байка (внешний/серийный)</label>
                <input
                  type="text"
                  value={form.externalId}
                  onChange={(e) => setForm({ ...form, externalId: e.target.value })}
                  className={inputClass}
                  placeholder="Например, SN-2024-001"
                />
              </div>

              <div>
                <label className={labelClass}>Максимальная скорость</label>
                <input
                  type="text"
                  value={form.speed}
                  onChange={(e) => setForm({ ...form, speed: e.target.value })}
                  className={inputClass}
                  placeholder="Например, до 50 км/ч"
                />
              </div>

              <div>
                <label className={labelClass}>Запас хода</label>
                <input
                  type="text"
                  value={form.range}
                  onChange={(e) => setForm({ ...form, range: e.target.value })}
                  className={inputClass}
                  placeholder="Например, до 80 км"
                />
              </div>

              <div>
                <label className={labelClass}>Мощность мотора</label>
                <input
                  type="text"
                  value={form.motor}
                  onChange={(e) => setForm({ ...form, motor: e.target.value })}
                  className={inputClass}
                  placeholder="Например, 500W"
                />
              </div>

              <div>
                <label className={labelClass}>Цена аренды, ₽/сутки</label>
                <input
                  type="number"
                  min="1"
                  value={form.pricePerDay}
                  onChange={(e) => setForm({ ...form, pricePerDay: e.target.value })}
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>Цена покупки, ₽ (необязательно)</label>
                <input
                  type="number"
                  min="0"
                  value={form.purchasePrice}
                  onChange={(e) => setForm({ ...form, purchasePrice: e.target.value })}
                  className={inputClass}
                  placeholder="За сколько купили"
                />
              </div>

              <div>
                <label className={labelClass}>Дата покупки (необязательно)</label>
                <input
                  type="date"
                  value={form.purchaseDate}
                  onChange={(e) => setForm({ ...form, purchaseDate: e.target.value })}
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>Пробег, км (необязательно)</label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={form.mileage}
                  onChange={(e) => setForm({ ...form, mileage: e.target.value })}
                  className={inputClass}
                  placeholder="Текущий пробег"
                />
              </div>

              <div>
                <label className={labelClass}>Интервал ТО, км (необязательно)</label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={form.serviceIntervalKm}
                  onChange={(e) => setForm({ ...form, serviceIntervalKm: e.target.value })}
                  className={inputClass}
                  placeholder="Например, 2000"
                />
              </div>

              <div className="sm:col-span-2">
                <label className={labelClass}>Ссылка на фото (необязательно)</label>
                <input
                  type="url"
                  value={form.imageUrl}
                  onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                  className={inputClass}
                  placeholder="https://..."
                />
              </div>

              <div className="sm:col-span-2 flex items-center space-x-3">
                <input
                  type="checkbox"
                  id="waterproof"
                  checked={form.isWaterproof}
                  onChange={(e) => setForm({ ...form, isWaterproof: e.target.checked })}
                  className="w-4 h-4 rounded bg-slate-950 border-slate-800 text-amber-500 focus:ring-amber-500"
                />
                <label htmlFor="waterproof" className="text-sm font-medium text-slate-300 cursor-pointer">
                  Полная гидроизоляция (Аквазащита)
                </label>
              </div>

              <div className="sm:col-span-2 flex gap-3 pt-2">
                <button
                  type="submit"
                  disabled={isSaving}
                  className="flex-1 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 disabled:opacity-50 text-slate-950 font-bold py-2.5 px-4 rounded-lg transition-all"
                >
                  {editingId ? 'Сохранить изменения' : 'Создать и сохранить'}
                </button>
                <button
                  type="button"
                  onClick={closeForm}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium py-2 px-6 rounded-lg transition-colors"
                >
                  Отмена
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Модал: история байка */}
      {historyBike && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setHistoryBike(null)}
        >
          <div
            className="w-full max-w-3xl bg-slate-900 border border-slate-800 rounded-xl p-6 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-semibold text-amber-500">
                История: {historyBike.name}
                {historyBike.externalId && (
                  <span className="text-sm text-slate-400 font-normal ml-2">#{historyBike.externalId}</span>
                )}
              </h2>
              <button
                onClick={() => setHistoryBike(null)}
                className="text-slate-400 hover:text-white text-xl leading-none px-2"
              >
                ✕
              </button>
            </div>

            <div className="flex gap-2 mb-4 border-b border-slate-800 pb-3">
              {(
                [
                  { key: 'rents', label: `Аренды${history ? ` (${history.rents.length})` : ''}` },
                  { key: 'service', label: `Ремонт и ТО${history ? ` (${history.service.length})` : ''}` },
                  { key: 'parts', label: `Запчасти${history ? ` (${history.parts.length})` : ''}` },
                ] as { key: HistoryTab; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => setHistoryTab(tab.key)}
                  className={`px-3 py-1.5 rounded-lg text-sm transition-colors ${
                    historyTab === tab.key
                      ? 'bg-amber-600 text-white'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {historyLoading && (
              <div className="py-8 text-center text-slate-400">Загрузка истории...</div>
            )}

            {!historyLoading && history && historyTab === 'rents' && (
              <div className="space-y-2">
                {history.rents.length === 0 && (
                  <div className="py-6 text-center text-slate-500">Аренд пока не было</div>
                )}
                {history.rents.map((rent) => (
                  <div
                    key={rent.id}
                    className="flex items-center justify-between gap-3 bg-slate-950/50 border border-slate-800 rounded-lg px-4 py-3"
                  >
                    <div className="min-w-0">
                      <a
                        href={`/admin/clients/${rent.user.id}`}
                        className="text-white font-medium hover:text-cyan-400 transition-colors"
                      >
                        {rent.user.name}
                      </a>
                      <div className="text-xs text-slate-500">{rent.user.phone}</div>
                    </div>
                    <div className="text-sm text-slate-300 whitespace-nowrap">
                      {formatDate(rent.startDate)} — {formatDate(rent.actualReturnDate ?? rent.endDate)}
                    </div>
                    <div className="text-sm text-slate-200 whitespace-nowrap">
                      {Number(rent.totalPrice).toLocaleString('ru-RU')} ₽
                    </div>
                    <span className={`px-2 py-1 rounded text-xs whitespace-nowrap ${RENT_STATUS_BADGE[rent.status] ?? 'bg-slate-800 text-slate-300 border border-slate-700'}`}>
                      {RENT_STATUS_LABELS[rent.status] ?? rent.status}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {!historyLoading && history && historyTab === 'service' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3 mb-1">
                  {history.service.length > 0 ? (
                    <div className="flex-1 flex justify-between items-center px-4 py-2 rounded-lg bg-slate-800/60 text-sm">
                      <span className="text-slate-300">Всего расходов на ремонт и ТО</span>
                      <span className="text-rose-400 font-semibold">
                        {history.serviceTotal.toLocaleString('ru-RU')} ₽
                      </span>
                    </div>
                  ) : (
                    <span />
                  )}
                  <button
                    onClick={() => setSvcFormOpen((v) => !v)}
                    className="px-3 py-2 bg-emerald-700 hover:bg-emerald-600 text-white rounded-lg text-xs font-medium transition-colors shrink-0"
                  >
                    {svcFormOpen ? 'Скрыть форму' : '＋ Добавить запись'}
                  </button>
                </div>

                {svcFormOpen && (
                  <div className="bg-slate-950/70 border border-slate-700 rounded-lg p-4 space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-400 mb-1">
                        Какие работы проведены
                      </label>
                      <input
                        type="text"
                        value={svcForm.works}
                        onChange={(e) => setSvcForm({ ...svcForm, works: e.target.value })}
                        placeholder="Например: замена колодок, регулировка тормозов"
                        className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-amber-500"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-400 mb-1">Дата</label>
                        <input
                          type="date"
                          value={svcForm.date}
                          onChange={(e) => setSvcForm({ ...svcForm, date: e.target.value })}
                          className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-amber-500"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-400 mb-1">Категория</label>
                        <select
                          value={svcForm.category}
                          onChange={(e) => setSvcForm({ ...svcForm, category: e.target.value as 'REPAIR' | 'SERVICE' })}
                          className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-amber-500"
                        >
                          <option value="REPAIR">Ремонт</option>
                          <option value="SERVICE">ТО</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-400 mb-1">
                          Стоимость, ₽ (необязательно)
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={svcForm.cost}
                          onChange={(e) => setSvcForm({ ...svcForm, cost: e.target.value })}
                          placeholder="0"
                          className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-amber-500"
                        />
                      </div>
                    </div>
                    <p className="text-xs text-slate-500">
                      Со стоимостью — расход в «Прочих операциях» и истории. Без стоимости — запись
                      в журнале работ байка (нужен указанный пробег).
                    </p>
                    <button
                      onClick={submitServiceRecord}
                      disabled={svcSaving}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-lg text-sm font-medium transition-colors"
                    >
                      {svcSaving ? 'Сохранение...' : 'Сохранить запись'}
                    </button>
                  </div>
                )}

                {serviceItems.length === 0 && (
                  <div className="py-6 text-center text-slate-500">
                    Записей нет — добавьте вручную или через «Прочие операции» с привязкой к байку
                  </div>
                )}
                {serviceItems.map((item) =>
                  item.kind === 'tx' ? (
                    <div
                      key={item.key}
                      className="bg-slate-950/50 border border-slate-800 rounded-lg px-4 py-3"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`px-2 py-0.5 rounded text-xs whitespace-nowrap ${SERVICE_CATEGORY_BADGE[item.tx.category ?? ''] ?? 'bg-slate-800 text-slate-300 border border-slate-700'}`}>
                            {SERVICE_CATEGORY_LABELS[item.tx.category ?? ''] ?? 'Прочее'}
                          </span>
                          <span className="text-white font-medium truncate">{item.tx.title}</span>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="text-xs text-slate-500">{formatDate(item.tx.createdAt)}</span>
                          <span className="text-rose-400 font-medium whitespace-nowrap">
                            −{Number(item.tx.amount).toLocaleString('ru-RU')} ₽
                          </span>
                        </div>
                      </div>
                      {item.tx.comment && (
                        <div className="text-xs text-slate-400 mt-1">{item.tx.comment}</div>
                      )}
                    </div>
                  ) : (
                    <div
                      key={item.key}
                      className="bg-slate-950/50 border border-slate-800 rounded-lg px-4 py-3"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="px-2 py-0.5 rounded text-xs whitespace-nowrap bg-slate-800 text-slate-300 border border-slate-700">
                            Запись
                          </span>
                          <span className="text-white font-medium truncate">{item.log.note}</span>
                        </div>
                        <span className="text-xs text-slate-500 shrink-0">{formatDate(item.log.createdAt)}</span>
                      </div>
                      <div className="text-xs text-slate-500 mt-1">
                        пробег {item.log.mileage.toLocaleString('ru-RU')} км
                      </div>
                    </div>
                  )
                )}
              </div>
            )}

            {!historyLoading && history && historyTab === 'parts' && (
              <div className="space-y-2">
                {history.parts.length === 0 && (
                  <div className="py-6 text-center text-slate-500">Установленных запчастей нет</div>
                )}
                {history.parts.map((mov) => (
                  <div
                    key={mov.id}
                    className="flex items-center justify-between gap-3 bg-slate-950/50 border border-slate-800 rounded-lg px-4 py-3"
                  >
                    <div className="min-w-0">
                      <span className="text-white font-medium">{mov.part.name}</span>
                      <span className="text-sm text-slate-400 ml-2">
                        × {Number(mov.qty)} {mov.part.unit}
                      </span>
                      {mov.comment && (
                        <div className="text-xs text-slate-500 mt-0.5">{mov.comment}</div>
                      )}
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-xs text-slate-500">{formatDate(mov.createdAt)}</span>
                      {mov.price != null && (
                        <span className="text-sm text-slate-300 whitespace-nowrap">
                          {Number(mov.price).toLocaleString('ru-RU')} ₽/{mov.part.unit}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {!historyLoading && !history && (
              <div className="py-8 text-center text-slate-400">Не удалось загрузить историю</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
