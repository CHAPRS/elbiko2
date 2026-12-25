'use client';

import { useEffect, useState } from 'react';

export type AdminRole = 'OWNER' | 'MASTER' | 'DISPATCHER';

export interface AdminSessionInfo {
  role: AdminRole;
  impersonatedBy: AdminRole | null;
}

// Роль текущей админ-сессии — для фильтрации UI. До ответа /api/admin/me
// считаем OWNER, чтобы не мигать скрытыми секциями у владельца.
export function useAdminSession(): AdminSessionInfo {
  const [info, setInfo] = useState<AdminSessionInfo>({ role: 'OWNER', impersonatedBy: null });

  useEffect(() => {
    fetch('/api/admin/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        const role =
          d.role === 'MASTER' || d.role === 'DISPATCHER' ? (d.role as AdminRole) : 'OWNER';
        setInfo({ role, impersonatedBy: d.impersonatedBy ?? null });
      })
      .catch(() => {});
  }, []);

  return info;
}

export function useAdminRole(): AdminRole {
  return useAdminSession().role;
}
