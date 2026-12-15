'use client';

import React, { useState } from 'react';
import { WorkersSection } from '@/components/admin/WorkersSection';
import { useAdminRole } from '@/lib/useAdminRole';

export default function WorkersPage() {
  const role = useAdminRole();
  const isMaster = role === 'MASTER';
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6 font-sans">
      <div className="max-w-7xl mx-auto">
        <h1 className="text-3xl font-bold bg-gradient-to-r from-amber-500 to-orange-500 bg-clip-text text-transparent mb-6">
          Работники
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

        <WorkersSection isMaster={isMaster} onError={setError} onNotice={setNotice} />
      </div>
    </div>
  );
}
