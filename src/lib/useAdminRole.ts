'use client';

import { useEffect, useState } from 'react';

export type AdminRole = 'OWNER' | 'MASTER' | 'DISPATCHER';

// Роль текущей админ-сессии — для фильтрации UI. До ответа /api/admin/me
// считаем OWNER, чтобы не мигать скрытыми секциями у владельца.
export function useAdminRole(): AdminRole {
  const [role, setRole] = useState<AdminRole>('OWNER');

  useEffect(() => {
    fetch('/api/admin/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.role === 'MASTER' || d?.role === 'DISPATCHER') setRole(d.role);
      })
      .catch(() => {});
  }, []);

  return role;
}
