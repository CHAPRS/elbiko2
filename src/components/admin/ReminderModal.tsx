'use client';

// Модал напоминаний по аренде: «напомнил» пишет событие в журнал (NOTE),
// «поставить задачу» вешает дедлайн на аренду (reminderAt + reminderNote).

import { useState } from 'react';

export interface ReminderTarget {
  id: number;
  reminderAt?: string | null;
  reminderNote?: string | null;
  lastRemindedAt?: string | null;
  user: { name: string; phone: string };
}

const fmtDateTime = (d: string) =>
  new Date(d).toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

export function ReminderModal({
  rent,
  patchUrl,
  onDone,
  onClose,
}: {
  rent: ReminderTarget;
  patchUrl: (id: number) => string;
  onDone: () => void;
  onClose: () => void;
}) {
  const [note, setNote] = useState('Позвонил и написал клиенту');
  const [taskAt, setTaskAt] = useState('');
  const [taskNote, setTaskNote] = useState(rent.reminderNote ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const patch = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(patchUrl(rent.id), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Не удалось сохранить');
      onDone();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось сохранить');
    } finally {
      setBusy(false);
    }
  };

  const taskOverdue = rent.reminderAt && new Date(rent.reminderAt).getTime() < Date.now();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div
        className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="mb-1 text-lg font-semibold text-slate-100">Напоминание · аренда #{rent.id}</h2>
        <p className="mb-4 text-sm text-slate-400">
          {rent.user.name} · {rent.user.phone}
        </p>

        {rent.lastRemindedAt && (
          <p className="mb-4 text-xs text-slate-500">
            Последний раз напоминалось: {fmtDateTime(rent.lastRemindedAt)}
          </p>
        )}

        {rent.reminderAt && (
          <div
            className={`mb-4 flex items-center justify-between gap-3 rounded-lg border px-3 py-2 ${
              taskOverdue ? 'border-rose-800 bg-rose-950/30' : 'border-amber-800 bg-amber-950/30'
            }`}
          >
            <p className="text-xs text-amber-300">
              ⏰ Задача до {fmtDateTime(rent.reminderAt)}
              {rent.reminderNote ? ` — ${rent.reminderNote}` : ''}
              {taskOverdue && <span className="ml-1 text-rose-400">(просрочена)</span>}
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => patch({ reminderAt: null })}
              className="shrink-0 text-xs text-slate-400 hover:text-slate-200 disabled:opacity-50"
            >
              Снять
            </button>
          </div>
        )}

        <div className="mb-5">
          <label className="mb-1 block text-xs font-medium text-slate-400">
            Что сделано (пишется в журнал аренды)
          </label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="mb-2 w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => patch({ reminded: true, remindNote: note })}
            className="w-full rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-500 disabled:opacity-50"
          >
            {busy ? 'Сохранение…' : 'Напомнил — записать в журнал'}
          </button>
        </div>

        <div className="border-t border-slate-800 pt-4">
          <label className="mb-1 block text-xs font-medium text-slate-400">Поставить задачу</label>
          <div className="mb-2 flex gap-2">
            <input
              type="datetime-local"
              value={taskAt}
              onChange={(e) => setTaskAt(e.target.value)}
              className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-white [color-scheme:dark] focus:border-amber-500 focus:outline-none"
            />
            <input
              type="text"
              value={taskNote}
              onChange={(e) => setTaskNote(e.target.value)}
              placeholder="Позвонить и написать"
              className="flex-1 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
            />
          </div>
          <button
            type="button"
            disabled={busy || !taskAt}
            onClick={() => patch({ reminderAt: new Date(taskAt).toISOString(), reminderNote: taskNote })}
            className="w-full rounded-lg bg-amber-600 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-amber-500 disabled:opacity-50"
          >
            Поставить задачу
          </button>
        </div>

        {error && <p className="mt-3 text-xs text-rose-400">{error}</p>}

        <button
          type="button"
          onClick={onClose}
          className="mt-4 w-full rounded-lg bg-slate-800 px-3 py-2 text-sm text-slate-300 transition-colors hover:bg-slate-700"
        >
          Закрыть
        </button>
      </div>
    </div>
  );
}
