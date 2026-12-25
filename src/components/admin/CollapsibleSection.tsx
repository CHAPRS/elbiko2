'use client';

import { useEffect, useState, type ReactNode } from 'react';

export default function CollapsibleSection({
  storageKey,
  title,
  summary,
  headerExtra,
  defaultOpen = true,
  id,
  className = 'bg-slate-900/50 border border-slate-800 rounded-xl p-6 mb-8',
  children,
}: {
  storageKey: string;
  title: ReactNode;
  summary?: ReactNode;
  headerExtra?: ReactNode;
  defaultOpen?: boolean;
  id?: string;
  className?: string;
  children: ReactNode;
}) {
  const lsKey = `dispatch-section-${storageKey}`;
  const [open, setOpen] = useState(defaultOpen);

  useEffect(() => {
    const saved = localStorage.getItem(lsKey);
    if (saved !== null) setOpen(saved === '1');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lsKey]);

  const toggle = () =>
    setOpen((v) => {
      const next = !v;
      try {
        localStorage.setItem(lsKey, next ? '1' : '0');
      } catch {}
      return next;
    });

  return (
    <section id={id} className={className}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={toggle}
          className="flex items-center gap-3 min-w-0 text-left group"
        >
          <h2 className="text-lg font-semibold text-slate-200 group-hover:text-white transition-colors">
            {title}
          </h2>
          {summary}
          <span
            className={`text-slate-500 text-xs transition-transform duration-200 ${
              open ? 'rotate-180' : ''
            }`}
          >
            ▾
          </span>
        </button>
        {headerExtra && (
          <div className="flex flex-wrap items-center gap-2">{headerExtra}</div>
        )}
      </div>
      <div className={open ? 'mt-4' : 'hidden'}>{children}</div>
    </section>
  );
}
