// Матрица доступа для роли MASTER (администратор-мастер).
// OWNER видит всё; MASTER — только операционный контур: транспорт, склад,
// заявки/аренды в просмотре и действия «сегодняшнего дня».

export const MASTER_FINANCE_CATEGORIES = ['REPAIR', 'SERVICE', 'PARTS', 'TOOLS'] as const;

// Страницы /admin/*, доступные мастеру. '/admin' (автопарк) — только точное совпадение.
const MASTER_PAGE_PREFIXES = [
  '/admin/dispatch',
  '/admin/parts',
  '/admin/leads',
  '/admin/rents',
  '/admin/clients',
  '/admin/documents',
  '/admin/workers',
];

export function masterPageAllowed(pathname: string): boolean {
  if (pathname === '/admin') return true;
  return MASTER_PAGE_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`)
  );
}

// Правила API для мастера. Порядок важен: явные запреты стоят раньше
// широких разрешений — первое совпадение префикса решает.
// methods: [] = полный запрет пути. DELETE запрещён глобально.
const MASTER_API_RULES: { prefix: string; methods: string[] }[] = [
  // Явные запреты (деньги/статистика) — выше широких префиксов
  { prefix: '/api/admin/bikes/stats', methods: [] },
  { prefix: '/api/admin/bikes/reconcile', methods: [] },
  { prefix: '/api/admin/finance/export', methods: [] },
  // Разрешённое
  { prefix: '/api/admin/me', methods: ['GET'] },
  { prefix: '/api/admin/dashboard', methods: ['GET'] },
  { prefix: '/api/admin/bikes/', methods: ['GET', 'POST', 'PATCH'] }, // mileage, history, [id]
  { prefix: '/api/admin/bikes', methods: ['GET', 'PATCH'] },
  { prefix: '/api/admin/parts', methods: ['GET', 'POST', 'PATCH'] },
  { prefix: '/api/admin/finance', methods: ['GET', 'POST'] }, // категории проверяет роут
  { prefix: '/api/admin/leads', methods: ['GET', 'POST', 'PATCH'] }, // [id], convert
  { prefix: '/api/admin/rents', methods: ['GET', 'PATCH'] }, // возврат/продление/оплата
  { prefix: '/api/admin/clients', methods: ['GET'] },
  { prefix: '/api/admin/documents', methods: ['GET', 'POST'] }, // prefill, create
  { prefix: '/api/admin/workers', methods: ['GET'] }, // список для выбора себя в ремонте
];

export function masterApiAllowed(pathname: string, method: string): boolean {
  if (method === 'DELETE') return false;
  for (const rule of MASTER_API_RULES) {
    const match = rule.prefix.endsWith('/')
      ? pathname.startsWith(rule.prefix)
      : pathname === rule.prefix || pathname.startsWith(`${rule.prefix}/`);
    if (match) return rule.methods.includes(method);
  }
  return false;
}

// Маскировка телефона для read-only зон мастера: цифры кроме двух последних → •
export function maskPhone<T extends string | null | undefined>(phone: T): T {
  if (!phone) return phone;
  return phone.replace(/\d(?=\d{2})/g, '•') as T;
}
