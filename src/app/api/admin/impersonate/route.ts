import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { createAdminSessionToken, verifyAdminSessionToken } from '@/lib/session';

export const dynamic = 'force-dynamic';

const schema = z.object({ role: z.enum(['OWNER', 'MASTER']) });

// POST /api/admin/impersonate — «просмотр от имени».
// OWNER → MASTER: токен перевыпускается с флагом imp='OWNER' (можно вернуться).
// MASTER → OWNER: только если токен был выпущен через impersonate (imp='OWNER').
export async function POST(request: Request) {
  try {
    const token = cookies().get('admin_session')?.value;
    const { valid, role, impersonatedBy } = await verifyAdminSessionToken(token);
    if (!valid || !role) {
      return NextResponse.json({ error: 'Требуется авторизация' }, { status: 401 });
    }

    const body = await request.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Некорректные данные' }, { status: 400 });
    }
    const target = parsed.data.role;

    let newRole = role;
    let newImp: typeof impersonatedBy = null;

    if (role === 'OWNER' && target === 'MASTER') {
      newRole = 'MASTER';
      newImp = 'OWNER';
    } else if (role === 'MASTER' && target === 'OWNER' && impersonatedBy === 'OWNER') {
      newRole = 'OWNER';
    } else if (role !== target) {
      return NextResponse.json({ error: 'Недостаточно прав' }, { status: 403 });
    }

    const newToken = await createAdminSessionToken(newRole, newImp);
    const response = NextResponse.json({
      success: true,
      role: newRole,
      impersonatedBy: newImp,
    });
    response.cookies.set('admin_session', newToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 60 * 60 * 24 * 7,
      path: '/',
    });
    return response;
  } catch (error) {
    console.error('Ошибка POST /api/admin/impersonate:', error);
    return NextResponse.json({ error: 'Не удалось переключить роль' }, { status: 500 });
  }
}
