'use client';

import React, { useEffect, useState } from 'react';

interface BikeOption {
  id: number;
  name: string;
  externalId?: string | null;
  pricePerDay: number;
}

interface BatteryOption {
  id: number;
  name: string;
  serialNumber?: string | null;
  pricePerDay: number | string;
  capacityAh?: number | string | null;
}

interface LeadFormProps {
  bikes: BikeOption[];
  batteries?: BatteryOption[];
  onSuccess: () => void;
}

function toISODate(d: Date): string {
  return d.toISOString().split('T')[0];
}

function daysBetween(start: string, end: string): number {
  const ms = new Date(end).getTime() - new Date(start).getTime();
  return Math.max(1, Math.floor(ms / (1000 * 60 * 60 * 24)) + 1);
}

// Недельные пресеты «байк + 1 АКБ» по ёмкости, ₽
const BUNDLE_PRESETS: Record<number, number> = { 30: 3200, 45: 3500, 65: 4300 };

function bundlePreset(capacityAh: number | string | null | undefined): number | null {
  if (capacityAh === null || capacityAh === undefined) return null;
  const ah = Math.round(Number(capacityAh));
  return BUNDLE_PRESETS[ah] ?? null;
}

function applyDiscount(base: number, type: string, value: number): number {
  if (!type || !value || value <= 0) return Math.round(base);
  const result = type === 'PERCENT' ? base * (1 - value / 100) : base - value;
  return Math.max(0, Math.round(result));
}

interface Contact {
  id: number;
  firstName: string | null;
  lastName: string | null;
  phone: string;
}

const inputCls =
  'w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-white text-sm focus:outline-none focus:border-amber-500';
const labelCls = 'block text-xs font-medium text-slate-400 mb-1';

export function LeadForm({ bikes, batteries = [], onSuccess }: LeadFormProps) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [contactSearch, setContactSearch] = useState('');
  const [contactResults, setContactResults] = useState<Contact[]>([]);
  const [itemType, setItemType] = useState<'BIKE' | 'BATTERY'>('BIKE');
  const [bikeId, setBikeId] = useState('');
  const [batteryId, setBatteryId] = useState('');
  const [startDate, setStartDate] = useState(toISODate(new Date()));
  const [endDate, setEndDate] = useState(toISODate(new Date()));
  const [rentDays, setRentDays] = useState('1');
  const [bundleEnabled, setBundleEnabled] = useState(false);
  const [bundleBattery1, setBundleBattery1] = useState('');
  const [bundleBattery2, setBundleBattery2] = useState('');
  const [basePrice, setBasePrice] = useState('');
  const [discType, setDiscType] = useState<'' | 'PERCENT' | 'AMOUNT'>('');
  const [discValue, setDiscValue] = useState('');
  const [totalPrice, setTotalPrice] = useState('');
  const [priceManual, setPriceManual] = useState(false);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (bikes.length > 0 && !bikeId) {
      setBikeId(String(bikes[0].id));
    }
  }, [bikes, bikeId]);

  useEffect(() => {
    if (batteries.length > 0 && !batteryId) {
      setBatteryId(String(batteries[0].id));
    }
  }, [batteries, batteryId]);

  useEffect(() => {
    const days = daysBetween(startDate, endDate);
    setRentDays(String(days));
  }, [startDate, endDate]);

  // АКБ в комплекте: один аккумулятор с известной ёмкостью подставляет недельный пресет
  useEffect(() => {
    if (!bundleEnabled || itemType === 'BATTERY') return;
    const ids = [bundleBattery1, bundleBattery2].filter(Boolean);
    if (ids.length === 1) {
      const battery = batteries.find((b) => String(b.id) === ids[0]);
      const preset = battery ? bundlePreset(battery.capacityAh) : null;
      if (preset !== null) {
        setBasePrice(String(preset));
        setPriceManual(false);
      }
    }
  }, [bundleEnabled, bundleBattery1, bundleBattery2, batteries, itemType]);

  // Итог = базовая ставка − скидка; ручная правка итога отключает автоподсчёт
  useEffect(() => {
    if (itemType === 'BATTERY') {
      const days = daysBetween(startDate, endDate);
      const battery = batteries.find((b) => b.id === Number(batteryId));
      if (battery && days > 0 && !priceManual) {
        setTotalPrice(String(Math.round(Number(battery.pricePerDay) * days)));
      }
      return;
    }
    if (priceManual) return;
    const base = Number(basePrice);
    if (!Number.isFinite(base) || base <= 0) {
      setTotalPrice('');
      return;
    }
    const disc = Number(discValue) || 0;
    setTotalPrice(String(applyDiscount(base, discType, disc)));
  }, [itemType, basePrice, discType, discValue, priceManual, batteryId, batteries, startDate, endDate]);

  // Автозаполнение ФИО по телефону из базы контактов
  useEffect(() => {
    const digits = phone.replace(/\D/g, '');
    if (digits.length < 10 || name) return;

    fetch(`/api/admin/contacts?phone=${encodeURIComponent(phone)}`)
      .then((res) => (res.ok ? res.json() : []))
      .then((contacts) => {
        const contact = contacts[0];
        if (contact) {
          const fullName = [contact.firstName, contact.lastName].filter(Boolean).join(' ');
          if (fullName) setName(fullName);
        }
      })
      .catch(() => {});
  }, [phone, name]);

  // Поиск контакта по имени или телефону
  useEffect(() => {
    const q = contactSearch.trim();
    if (q.length < 3) {
      setContactResults([]);
      return;
    }

    const timeout = setTimeout(() => {
      fetch(`/api/admin/contacts?q=${encodeURIComponent(q)}`)
        .then((res) => (res.ok ? res.json() : []))
        .then((contacts) => {
          setContactResults(Array.isArray(contacts) ? contacts.slice(0, 8) : []);
        })
        .catch(() => setContactResults([]));
    }, 300);

    return () => clearTimeout(timeout);
  }, [contactSearch]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const days = Number(rentDays);
    const price = Number(totalPrice);
    const isBattery = itemType === 'BATTERY';

    if (!name || !phone || (isBattery ? !batteryId : !bikeId) || days <= 0 || price < 0) {
      setFormError(`Заполните имя, телефон, ${isBattery ? 'АКБ' : 'байк'}, срок и сумму`);
      return;
    }

    if (new Date(endDate) < new Date(startDate)) {
      setFormError('Дата окончания не может быть раньше даты начала');
      return;
    }

    const bundleIds = bundleEnabled && !isBattery
      ? [bundleBattery1, bundleBattery2].filter(Boolean).map(Number)
      : [];
    if (bundleEnabled && !isBattery && bundleIds.length === 0) {
      setFormError('Выберите комплектный аккумулятор или снимите галочку');
      return;
    }
    const bundleLabel = bundleIds
      .map((id) => {
        const b = batteries.find((x) => x.id === id);
        return b ? `${b.name}${b.serialNumber ? ` (SN: ${b.serialNumber})` : ''}` : null;
      })
      .filter(Boolean)
      .join(' + ');

    setSaving(true);

    try {
      const res = await fetch('/api/admin/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          phone,
          itemType,
          bikeId: isBattery ? null : Number(bikeId),
          batteryId: isBattery ? Number(batteryId) : null,
          rentDays: days,
          totalPrice: price,
          basePrice: Number(basePrice) > 0 ? Number(basePrice) : null,
          discountType: discType || null,
          discountValue: discType ? Number(discValue) || 0 : null,
          bundleBatteryIds: bundleIds,
          bundleLabel: bundleLabel || null,
          message: message.trim() || null,
          startDate,
          endDate,
        }),
      });

      const json = await res.json();

      if (!res.ok) {
        setFormError(json.error || 'Не удалось создать заявку');
        return;
      }

      setName('');
      setPhone('');
      setItemType('BIKE');
      setBikeId(bikes.length > 0 ? String(bikes[0].id) : '');
      setBatteryId(batteries.length > 0 ? String(batteries[0].id) : '');
      setStartDate(toISODate(new Date()));
      setEndDate(toISODate(new Date()));
      setRentDays('1');
      setBundleEnabled(false);
      setBundleBattery1('');
      setBundleBattery2('');
      setBasePrice('');
      setDiscType('');
      setDiscValue('');
      setTotalPrice('');
      setPriceManual(false);
      setMessage('');
      onSuccess();
    } catch {
      setFormError('Нет связи с сервером');
    } finally {
      setSaving(false);
    }
  };

  const bundleSelected = [bundleBattery1, bundleBattery2].filter(Boolean);
  const singleBundleBattery =
    bundleSelected.length === 1 ? batteries.find((b) => String(b.id) === bundleSelected[0]) : undefined;
  const presetNote =
    bundleEnabled && singleBundleBattery
      ? bundlePreset(singleBundleBattery.capacityAh) !== null
        ? `пресет недели: ${bundlePreset(singleBundleBattery.capacityAh)} ₽`
        : 'ёмкость вне пресетов — сумма вручную'
      : null;

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      {formError && (
        <div className="px-3 py-2 rounded-lg bg-rose-950/60 border border-rose-800 text-rose-300 text-sm">
          {formError}
        </div>
      )}

      <div className="relative">
        <input
          type="text"
          value={contactSearch}
          onChange={(e) => setContactSearch(e.target.value)}
          className={inputCls}
          placeholder="Найти контакт: имя или телефон"
        />
        {contactResults.length > 0 && contactSearch.trim().length >= 3 && (
          <ul className="absolute z-10 w-full bg-slate-900 border border-slate-800 rounded-lg mt-1 max-h-48 overflow-auto">
            {contactResults.map((c) => (
              <li
                key={c.id}
                onMouseDown={(e) => {
                  e.preventDefault();
                  const fullName = [c.firstName, c.lastName].filter(Boolean).join(' ');
                  setName(fullName);
                  setPhone(c.phone);
                  setContactSearch('');
                  setContactResults([]);
                }}
                className="px-3 py-2 hover:bg-slate-800 cursor-pointer text-sm text-slate-200"
              >
                {[c.firstName, c.lastName].filter(Boolean).join(' ')} — {c.phone}
              </li>
            ))}
          </ul>
        )}
      </div>

      {batteries.length > 0 && (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setItemType('BIKE')}
            className={`flex-1 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
              itemType === 'BIKE'
                ? 'bg-amber-600 text-white'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            Байк
          </button>
          <button
            type="button"
            onClick={() => setItemType('BATTERY')}
            className={`flex-1 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
              itemType === 'BATTERY'
                ? 'bg-amber-600 text-white'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            Аккумулятор
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div>
          <label className={labelCls}>Имя курьера</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            className={inputCls}
            placeholder="Иван"
          />
        </div>

        <div>
          <label className={labelCls}>Телефон</label>
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
            className={inputCls}
            placeholder="+7 (999) 123-45-67"
          />
        </div>

        <div>
          <label className={labelCls}>
            {itemType === 'BATTERY' ? 'Аккумулятор' : 'Байк'}
          </label>
          {itemType === 'BATTERY' ? (
            <select
              value={batteryId}
              onChange={(e) => setBatteryId(e.target.value)}
              required
              className={inputCls}
            >
              {batteries.length === 0 && <option value="">Нет свободных АКБ</option>}
              {batteries.map((battery) => (
                <option key={battery.id} value={battery.id}>
                  {battery.name}{battery.serialNumber ? ` / SN: ${battery.serialNumber}` : ''} — {Number(battery.pricePerDay)} ₽/сут
                </option>
              ))}
            </select>
          ) : (
            <select
              value={bikeId}
              onChange={(e) => setBikeId(e.target.value)}
              required
              className={inputCls}
            >
              {bikes.length === 0 && <option value="">Нет свободных байков</option>}
              {bikes.map((bike) => {
                const externalLabel = bike.externalId ? ` / ID: ${bike.externalId}` : '';
                return (
                  <option key={bike.id} value={bike.id}>
                    {bike.name}{externalLabel}
                  </option>
                );
              })}
            </select>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 md:col-span-2">
          <div>
            <label className={labelCls}>Начало</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              required
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Окончание</label>
            <input
              type="date"
              value={endDate}
              min={startDate}
              onChange={(e) => setEndDate(e.target.value)}
              required
              className={inputCls}
            />
          </div>
        </div>

        <div>
          <label className={labelCls}>Срок, дней</label>
          <input
            type="number"
            min="1"
            value={rentDays}
            readOnly
            className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-slate-400 text-sm focus:outline-none"
          />
        </div>
      </div>

      {itemType !== 'BATTERY' && batteries.length > 0 && (
        <div className="border border-slate-800 rounded-lg p-3 bg-slate-950/40 space-y-2">
          <label className="flex items-center gap-2 text-sm text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={bundleEnabled}
              onChange={(e) => {
                setBundleEnabled(e.target.checked);
                if (!e.target.checked) {
                  setBundleBattery1('');
                  setBundleBattery2('');
                }
              }}
              className="accent-amber-500"
            />
            АКБ в комплекте
            <span className="text-[10px] text-slate-500">(до 2 шт., неделя: 30Ah — 3200 ₽ · 45Ah — 3500 ₽ · 65Ah — 4300 ₽)</span>
          </label>
          {bundleEnabled && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              <select
                value={bundleBattery1}
                onChange={(e) => setBundleBattery1(e.target.value)}
                className={inputCls}
              >
                <option value="">— АКБ №1 —</option>
                {batteries
                  .filter((b) => String(b.id) !== bundleBattery2)
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}{b.serialNumber ? ` / SN: ${b.serialNumber}` : ''}{b.capacityAh ? ` · ${Number(b.capacityAh)}Ah` : ''}
                    </option>
                  ))}
              </select>
              <select
                value={bundleBattery2}
                onChange={(e) => setBundleBattery2(e.target.value)}
                className={inputCls}
              >
                <option value="">— АКБ №2 (необязательно) —</option>
                {batteries
                  .filter((b) => String(b.id) !== bundleBattery1)
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}{b.serialNumber ? ` / SN: ${b.serialNumber}` : ''}{b.capacityAh ? ` · ${Number(b.capacityAh)}Ah` : ''}
                    </option>
                  ))}
              </select>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {itemType !== 'BATTERY' && (
          <div>
            <label className={labelCls}>
              Базовая ставка, ₽{presetNote ? ` · ${presetNote}` : ''}
            </label>
            <input
              type="number"
              min="0"
              value={basePrice}
              onChange={(e) => {
                setBasePrice(e.target.value);
                setPriceManual(false);
              }}
              className={inputCls}
              placeholder="Вручную"
            />
          </div>
        )}
        {itemType !== 'BATTERY' && (
          <div>
            <label className={labelCls}>Скидка</label>
            <div className="flex gap-1.5">
              <select
                value={discType}
                onChange={(e) => {
                  setDiscType(e.target.value as '' | 'PERCENT' | 'AMOUNT');
                  setPriceManual(false);
                }}
                className={`${inputCls} w-20 px-2`}
              >
                <option value="">—</option>
                <option value="PERCENT">%</option>
                <option value="AMOUNT">₽</option>
              </select>
              <input
                type="number"
                min="0"
                value={discValue}
                onChange={(e) => {
                  setDiscValue(e.target.value);
                  setPriceManual(false);
                }}
                disabled={!discType}
                className={`${inputCls} disabled:opacity-40`}
                placeholder="0"
              />
            </div>
          </div>
        )}
        <div>
          <label className={labelCls}>Итоговая сумма, ₽</label>
          <input
            type="number"
            min="0"
            value={totalPrice}
            onChange={(e) => {
              setTotalPrice(e.target.value);
              setPriceManual(true);
            }}
            required
            className={inputCls}
          />
        </div>
        <div>
          <label className={labelCls}>Комментарий</label>
          <input
            type="text"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className={inputCls}
            placeholder="Доп. информация"
          />
        </div>
      </div>

      <button
        type="submit"
        disabled={saving || (itemType === 'BATTERY' ? batteries.length === 0 : bikes.length === 0)}
        className="w-full md:w-auto px-4 py-2 bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white rounded-lg text-sm font-medium transition-colors"
      >
        {saving ? 'Сохраняем...' : 'Создать заявку'}
      </button>
    </form>
  );
}
