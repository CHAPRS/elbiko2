import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyAdminSessionToken } from '@/lib/session';

export const dynamic = 'force-dynamic';

// Текущая роль админ-сессии — фронт читает её для фильтрации меню и секций
export async function GET() {
  const token = cookies().get('admin_session')?.value;
  const { valid, role, impersonatedBy } = await verifyAdminSessionToken(token);
  if (!valid) {
    return NextResponse.json({ error: 'Требуется авторизация' }, { status: 401 });
  }
  return NextResponse.json({ role: role ?? 'OWNER', impersonatedBy: impersonatedBy ?? null });
}
