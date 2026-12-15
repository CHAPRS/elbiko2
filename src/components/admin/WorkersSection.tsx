'use client';

import React, { useCallback, useEffect, useState } from 'react';
import CollapsibleSection from '@/components/admin/CollapsibleSection';

interface Shift {
  id: number;
  date: string;
  amount: number;
  paid: boolean;
  comment?: string | null;
}

interface RepairItem {
  id: number;
  title: string;
  kind?: string;
  amount: number;
  commissionPct: number | null;
  commissionAmount: number | null;
  commissionPaid: boolean;
  category: string | null;
  bike: { id: number; name: string; externalId?: string | null } | null;
  createdAt: string;
}

interface Payout {
  id: number;
  amount: number;
  method: string | null;
  comment?: string | null;
  createdAt: string;
}

export interface Worker {
  id: number;
  name: string;
  active: boolean;
  shiftRate: number;
  commissionPct: number;
  note?: string | null;
  shifts: Shift[];
  repairs: RepairItem[];
  payouts?: Payout[];
  totals?: {
    shiftsTotal: number;
    shiftsUnpaid: number;
    commissionTotal: number;
    commissionUnpaid: number;
    toPay: number;
  };
}

const METHOD_LABELS: Record<string, string> = {
  CASH: 'нал',
  SBP: 'СБП',
  CARD: 'карта',
  TRANSFER: 'перевод',
};

const fmtMoney = (n: number) =>
  `${Number(n).toLocaleString('ru-RU', { maximumFractionDigits: 2 })} ₽`;

const fmtDay = (iso: string) =>
  new Date(iso).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' });

export function WorkersSection({
  isMaster,
  onError,
  onNotice,
}: {
  isMaster: boolean;
  onError: (msg: string | null) => void;
  onNotice: (msg: string | null) => void;
}) {
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [loading, setLoading] = useState(true);
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [newName, setNewName] = useState('');
  const [newRate, setNewRate] = useState('1500');
  const [newPct, setNewPct] = useState('40');
  const [editCell, setEditCell] = useState<{ shiftId: number; amount: string } | null>(null);
  const [payWorker, setPayWorker] = useState<Worker | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('CASH');
  const [payComment, setPayComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [openWorkerId, setOpenWorkerId] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/workers?month=${month}`);
      const json = await res.json();
      if (res.ok) setWorkers(json.workers ?? []);
      else onError(json.error || 'Не удалось загрузить работников');
    } catch {
      onError('Нет связи с сервером');
    } finally {
      setLoading(false);
    }
  }, [month, onError]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  const shiftMonth = (delta: number) => {
    const d = new Date(`${month}-01T00:00:00`);
    d.setMonth(d.getMonth() + delta);
    setMonth(d.toISOString().slice(0, 7));
  };

  const daysInMonth = new Date(
    Number(month.slice(0, 4)),
    Number(month.slice(5, 7)),
    0
  ).getDate();
  const days = Array.from({ length: daysInMonth }, (_, i) => i + 1);

  const shiftMap = (w: Worker) => {
    const m = new Map<number, Shift>();
    for (const s of w.shifts) m.set(new Date(s.date).getUTCDate(), s);
    return m;
  };

  const toggleDay = async (workerId: number, day: number) => {
    if (isMaster) return;
    try {
      const res = await fetch('/api/admin/shifts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workerId, date: `${month}-${String(day).padStart(2, '0')}` }),
      });
      const json = await res.json();
      if (!res.ok) return onError(json.error || 'Не удалось переключить день');
      load();
    } catch {
      onError('Нет связи с сервером');
    }
  };

  const saveShiftAmount = async () => {
    if (!editCell) return;
    setBusy(true);
    try {
      const res = await fetch('/api/admin/shifts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: editCell.shiftId, amount: Number(editCell.amount) }),
      });
      const json = await res.json();
      if (!res.ok) return onError(json.error || 'Не удалось сохранить сумму');
      setEditCell(null);
      load();
    } catch {
      onError('Нет связи с сервером');
    } finally {
      setBusy(false);
    }
  };

  const addWorker = async () => {
    if (!newName.trim()) return;
    setBusy(true);
    try {
      const res = await fetch('/api/admin/workers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName.trim(),
          shiftRate: Number(newRate) || 1500,
          commissionPct: Number(newPct) || 40,
        }),
      });
      const json = await res.json();
      if (!res.ok) return onError(json.error || 'Не удалось добавить работника');
      setNewName('');
      load();
    } catch {
      onError('Нет связи с сервером');
    } finally {
      setBusy(false);
    }
  };

  const patchWorker = async (id: number, data: Record<string, unknown>) => {
    try {
      const res = await fetch(`/api/admin/workers/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      const json = await res.json();
      if (!res.ok) return onError(json.error || 'Не удалось обновить работника');
      load();
    } catch {
      onError('Нет связи с сервером');
    }
  };

  const submitPayout = async () => {
    if (!payWorker) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/workers/${payWorker.id}/payout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: Number(payAmount) || undefined,
          method: payMethod,
          comment: payComment || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) return onError(json.error || 'Не удалось провести выплату');
      onNotice(`Выплачено ${fmtMoney(Number(json.payout?.amount ?? payAmount))} — ${payWorker.name}`);
      setPayWorker(null);
      load();
    } catch {
      onError('Нет связи с сервером');
    } finally {
      setBusy(false);
    }
  };

  const monthLabel = new Date(`${month}-01T00:00:00`).toLocaleDateString('ru-RU', {
    month: 'long',
    year: 'numeric',
  });

  return (
    <CollapsibleSection
      id="sec-workers"
      storageKey="workers"
      title="Смены и комиссии"
      defaultOpen={true}
      className="bg-slate-900/50 border border-slate-800 rounded-xl p-6 mb-8 scroll-mt-4"
      summary={
        workers.length > 0 && !isMaster ? (
          <span className="text-xs font-semibold text-amber-400">
            к выплате {fmtMoney(workers.reduce((s, w) => s + (w.totals?.toPay ?? 0), 0))}
          </span>
        ) : undefined
      }
    >
      {loading ? (
        <p className="text-slate-400 text-sm">Загрузка...</p>
      ) : (
        <>
          {/* Управление работниками — только владелец */}
          {!isMaster && (
            <div className="flex flex-wrap items-end gap-2 mb-5 pb-4 border-b border-slate-800">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Имя работника"
                className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white text-sm w-44 focus:outline-none focus:border-amber-500"
              />
              <input
                type="number"
                value={newRate}
                onChange={(e) => setNewRate(e.target.value)}
                placeholder="₽/день"
                title="Фикс за отработанный день"
                className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white text-sm w-24 focus:outline-none focus:border-amber-500"
              />
              <input
                type="number"
                value={newPct}
                onChange={(e) => setNewPct(e.target.value)}
                placeholder="% за ремонт"
                title="% комиссии за ремонт"
                className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white text-sm w-24 focus:outline-none focus:border-amber-500"
              />
              <button
                type="button"
                onClick={addWorker}
                disabled={busy || !newName.trim()}
                className="px-3 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-lg text-sm font-medium transition-colors"
              >
                + Работник
              </button>
            </div>
          )}

          {workers.length === 0 ? (
            <p className="text-slate-400 text-sm">
              {isMaster ? 'Работники не добавлены' : 'Добавьте первого работника выше'}
            </p>
          ) : (
            <>
              {/* Навигация по месяцам */}
              <div className="flex items-center gap-3 mb-3">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded text-xs"
                >
                  ←
                </button>
                <span className="text-sm font-medium text-slate-200 capitalize min-w-32 text-center">
                  {monthLabel}
                </span>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded text-xs"
                >
                  →
                </button>
                {!isMaster && (
                  <span className="text-xs text-slate-500 ml-2">
                    клик по клетке — отметить день · клик по отмеченной — сумма/удалить
                  </span>
                )}
              </div>

              {/* Сетка смен */}
              <div className="overflow-x-auto mb-6">
                <table className="text-xs border-collapse">
                  <thead>
                    <tr>
                      <th className="sticky left-0 bg-slate-900/95 text-left text-slate-400 font-medium pr-3 py-1 min-w-32">
                        Работник
                      </th>
                      {days.map((d) => (
                        <th key={d} className="text-slate-500 font-normal text-center w-7 pb-1">
                          {d}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {workers.map((w) => {
                      const map = shiftMap(w);
                      return (
                        <tr key={w.id} className={w.active ? '' : 'opacity-40'}>
                          <td className="sticky left-0 bg-slate-900/95 pr-3 py-1">
                            <span className="text-slate-200 font-medium">{w.name}</span>
                            {!isMaster && (
                              <button
                                type="button"
                                onClick={() => patchWorker(w.id, { active: !w.active })}
                                className="ml-2 text-slate-600 hover:text-slate-400"
                                title={w.active ? 'В архив' : 'Вернуть'}
                              >
                                {w.active ? '⏸' : '▶'}
                              </button>
                            )}
                          </td>
                          {days.map((d) => {
                            const s = map.get(d);
                            return (
                              <td key={d} className="p-0.5 text-center">
                                <button
                                  type="button"
                                  disabled={isMaster}
                                  onClick={() =>
                                    s
                                      ? setEditCell({ shiftId: s.id, amount: String(s.amount) })
                                      : toggleDay(w.id, d)
                                  }
                                  title={s ? `${fmtMoney(s.amount)}${s.paid ? ' · выплачено' : ''}` : undefined}
                                  className={`w-7 h-7 rounded text-[10px] transition-colors ${
                                    s
                                      ? s.paid
                                        ? 'bg-slate-700 text-slate-400'
                                        : 'bg-emerald-600/80 text-white'
                                      : isMaster
                                        ? 'bg-slate-900/60 border border-slate-800/50'
                                        : 'bg-slate-800/60 border border-slate-800 hover:border-emerald-600'
                                  }`}
                                >
                                  {s ? '✓' : ''}
                                </button>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Редактор суммы дня */}
              {editCell && (
                <div className="flex items-center gap-2 mb-6 p-3 bg-slate-950/70 border border-slate-800 rounded-lg w-fit">
                  <span className="text-xs text-slate-400">Сумма за день:</span>
                  <input
                    type="number"
                    value={editCell.amount}
                    onChange={(e) => setEditCell({ ...editCell, amount: e.target.value })}
                    className="w-24 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white text-sm"
                  />
                  <button
                    type="button"
                    onClick={saveShiftAmount}
                    disabled={busy}
                    className="px-2 py-1 bg-amber-600 hover:bg-amber-500 text-white rounded text-xs"
                  >
                    Сохранить
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditCell(null)}
                    className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded text-xs"
                  >
                    ✕
                  </button>
                </div>
              )}

              {/* Карточки работников */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {workers.map((w) => (
                  <div key={w.id} className="border border-slate-800 rounded-lg p-4 bg-slate-950/40">
                    <div className="flex items-start justify-between gap-3 mb-3">
                      <div>
                        <p className="font-medium text-slate-100">
                          {w.name}
                          {!w.active && <span className="ml-2 text-xs text-slate-500">(архив)</span>}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {fmtMoney(w.shiftRate)}/день · {w.commissionPct}% за ремонт
                        </p>
                      </div>
                      {!isMaster && w.totals && (
                        <div className="text-right shrink-0">
                          <p className="text-xs text-slate-500">к выплате</p>
                          <p className={`text-lg font-bold ${w.totals.toPay > 0 ? 'text-amber-400' : 'text-slate-500'}`}>
                            {fmtMoney(w.totals.toPay)}
                          </p>
                        </div>
                      )}
                    </div>

                    {!isMaster && w.totals && (
                      <div className="flex items-center justify-between gap-3 mb-3 text-xs text-slate-400">
                        <span>
                          дни: {fmtMoney(w.totals.shiftsUnpaid)} · комиссии: {fmtMoney(w.totals.commissionUnpaid)}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setPayWorker(w);
                            setPayAmount(String(w.totals!.toPay));
                            setPayMethod('CASH');
                            setPayComment('');
                          }}
                          disabled={w.totals.toPay <= 0}
                          className="px-3 py-1.5 bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white rounded text-xs font-medium transition-colors"
                        >
                          Выплатить
                        </button>
                      </div>
                    )}

                    {/* Ставки — инлайн-редактирование для владельца */}
                    {!isMaster && (
                      <div className="flex flex-wrap items-center gap-2 mb-3 text-xs">
                        <label className="text-slate-500">₽/день</label>
                        <input
                          type="number"
                          defaultValue={w.shiftRate}
                          key={`r-${w.id}-${w.shiftRate}`}
                          onBlur={(e) => {
                            const v = Number(e.target.value);
                            if (Number.isFinite(v) && v !== w.shiftRate) patchWorker(w.id, { shiftRate: v });
                          }}
                          className="w-20 bg-slate-900 border border-slate-800 rounded px-2 py-1 text-white"
                        />
                        <label className="text-slate-500">%</label>
                        <input
                          type="number"
                          defaultValue={w.commissionPct}
                          key={`p-${w.id}-${w.commissionPct}`}
                          onBlur={(e) => {
                            const v = Number(e.target.value);
                            if (Number.isFinite(v) && v !== w.commissionPct) patchWorker(w.id, { commissionPct: v });
                          }}
                          className="w-16 bg-slate-900 border border-slate-800 rounded px-2 py-1 text-white"
                        />
                      </div>
                    )}

                    {/* Ремонты с комиссией */}
                    <button
                      type="button"
                      onClick={() => setOpenWorkerId(openWorkerId === w.id ? null : w.id)}
                      className="text-xs text-slate-400 hover:text-slate-200 transition-colors"
                    >
                      Ремонты ({w.repairs.length}) {openWorkerId === w.id ? '▴' : '▾'}
                    </button>
                    {openWorkerId === w.id && (
                      <ul className="mt-2 space-y-1 max-h-52 overflow-y-auto pr-1">
                        {w.repairs.length === 0 && (
                          <li className="text-xs text-slate-500">Нет ремонтов с комиссией</li>
                        )}
                        {w.repairs.map((r) => (
                          <li
                            key={r.id}
                            className="flex items-center justify-between gap-2 text-xs border border-slate-800/70 rounded px-2 py-1.5"
                          >
                            <span className="min-w-0 text-slate-300">
                              <span className="text-slate-500">{fmtDay(r.createdAt)}</span>{' '}
                              {r.bike ? `${r.bike.name} · ` : ''}{r.title}
                              <span className="text-slate-500"> ({fmtMoney(r.amount)})</span>
                              {r.kind === 'INCOME' && (
                                <span className="ml-1 px-1 py-0.5 rounded bg-emerald-900/50 text-emerald-300 text-[10px]">
                                  платит клиент
                                </span>
                              )}
                            </span>
                            <span className={`shrink-0 font-medium ${r.commissionPaid ? 'text-slate-500' : 'text-amber-300'}`}>
                              {r.commissionPct != null ? `${r.commissionPct}% = ` : ''}
                              {r.commissionAmount != null ? fmtMoney(r.commissionAmount) : '—'}
                              {r.commissionPaid && ' ✓'}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}

                    {/* История выплат — владелец */}
                    {!isMaster && w.payouts && w.payouts.length > 0 && (
                      <p className="mt-2 text-[11px] text-slate-600">
                        последняя выплата: {fmtDay(w.payouts[0].createdAt)} · {fmtMoney(w.payouts[0].amount)}
                        {w.payouts[0].method ? ` (${METHOD_LABELS[w.payouts[0].method] ?? w.payouts[0].method})` : ''}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}

          {/* Модал выплаты */}
          {payWorker && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
              <div className="w-full max-w-sm rounded-xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
                <h3 className="text-lg font-semibold text-slate-100 mb-1">
                  Выплата: {payWorker.name}
                </h3>
                <p className="text-xs text-slate-500 mb-4">
                  Невыплачено: {fmtMoney(payWorker.totals?.toPay ?? 0)} — сумму можно изменить
                </p>
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1">Сумма, ₽</label>
                    <input
                      type="number"
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-violet-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1">Способ</label>
                    <select
                      value={payMethod}
                      onChange={(e) => setPayMethod(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-violet-500"
                    >
                      <option value="CASH">Наличные</option>
                      <option value="SBP">СБП</option>
                      <option value="CARD">Карта</option>
                      <option value="TRANSFER">Перевод</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1">Комментарий</label>
                    <input
                      type="text"
                      value={payComment}
                      onChange={(e) => setPayComment(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-violet-500"
                    />
                  </div>
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={submitPayout}
                      disabled={busy || !(Number(payAmount) > 0)}
                      className="flex-1 px-3 py-2 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white rounded-lg text-sm font-medium transition-colors"
                    >
                      {busy ? 'Проводим...' : 'Выплатить'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPayWorker(null)}
                      className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-sm transition-colors"
                    >
                      Отмена
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </CollapsibleSection>
  );
}
