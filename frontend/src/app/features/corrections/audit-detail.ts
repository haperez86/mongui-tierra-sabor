import { formatBusinessDateTime } from '../../shared/dates/business-date';
import { formatCop } from '../../shared/pipes/cop-currency.pipe';

/** One line of the before/after comparison shown in the audit detail. */
export interface DetailRow {
  readonly label: string;
  readonly before: string;
  readonly after: string;
  /** True when the value differs between before and after (the row is highlighted). */
  readonly changed: boolean;
  /** True for a reference field that only exists before (mesa, ticket...): it did not change, it just is not repeated after. */
  readonly kept: boolean;
}

const EMPTY = '—';

/** Human labels for the keys the backend stores in `before_state` / `after_state`. */
const LABELS: Readonly<Record<string, string>> = {
  table: 'Mesa',
  tableId: 'Mesa (id)',
  waiterId: 'Mesero (id)',
  ticket: 'Ticket',
  accountId: 'Cuenta',
  accountStatus: 'Estado de la cuenta',
  accountVersion: 'Versión de la cuenta',
  accountTotal: 'Total de la cuenta',
  itemId: 'Plato (id)',
  product: 'Producto',
  quantity: 'Cantidad',
  subtotal: 'Subtotal',
  itemStatus: 'Estado del plato',
  restockRequested: 'Pidió devolver al inventario',
  restocked: 'Stock repuesto',
  restockedItems: 'Platos repuestos',
  paymentId: 'Pago',
  paymentStatus: 'Estado del pago',
  total: 'Total',
  balance: 'Saldo',
  paid: 'Abonado',
  writtenOff: 'Saldo no cobrado',
  paymentIds: 'Pagos',
  methods: 'Medios de pago',
  cashSessionId: 'Caja',
  status: 'Estado',
  openingAmount: 'Base de apertura',
  cashIn: 'Ingresos',
  cashOut: 'Egresos',
  openedAt: 'Abierta el',
  version: 'Versión',
  voidedMovements: 'Movimientos anulados',
  backupFile: 'Archivo de respaldo',
  scope: 'Alcance',
  forced: 'Con pedidos (forzada)',
  cancelledItems: 'Platos cancelados',
  deliveredUnpaidItems: 'Platos entregados sin cobrar',
  deliveredUnpaidTotal: 'Valor entregado sin cobrar',
  'deleted.accounts': 'Borrado: cuentas',
  'deleted.commands': 'Borrado: comandas',
  'deleted.items': 'Borrado: platos',
  'deleted.itemOptions': 'Borrado: opciones de platos',
  'deleted.payments': 'Borrado: pagos',
  'deleted.paymentLines': 'Borrado: líneas de pago',
  'deleted.cashSessions': 'Borrado: cajas',
  'deleted.cashMovements': 'Borrado: movimientos de caja',
  'deleted.cashCounts': 'Borrado: arqueos',
  'deleted.cashMethodReports': 'Borrado: reportes por medio',
  'deleted.notifications': 'Borrado: notificaciones',
  'deleted.idempotencyKeys': 'Borrado: claves de idempotencia',
  'deleted.releaseAudits': 'Borrado: auditorías de liberación',
  'deleted.saleMovements': 'Borrado: movimientos de venta',
  'deleted.inventoryAdjustments': 'Ajustes de inventario creados',
};

/** Keys whose number is an amount in pesos. */
const MONEY = new Set([
  'subtotal', 'accountTotal', 'total', 'openingAmount', 'cashIn', 'cashOut', 'deliveredUnpaidTotal', 'balance', 'paid', 'writtenOff',
]);

const VALUES: Readonly<Record<string, string>> = {
  ACTIVE: 'Activo',
  VOIDED: 'Anulado',
  CLOSED: 'Cobrada',
  OPEN: 'Abierta',
  PAYMENT_REQUESTED: 'Cierre solicitado',
  CANCELLED: 'Cancelado',
  PENDING: 'Pendiente',
  IN_PREPARATION: 'En preparación',
  READY: 'Listo',
  DELIVERED: 'Entregado',
  CASH: 'Efectivo',
  NEQUI: 'Nequi',
  DAVIPLATA: 'Daviplata',
  TRANSFER: 'Transferencia',
  CARD: 'Tarjeta',
};

/** Fallback label for a key we do not know: `someKeyName` becomes `Some key name`. */
function humanize(key: string): string {
  const spaced = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[._]/g, ' ').toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** Flattens nested objects to dotted keys (`deleted.accounts`) so every value gets its own row. */
function flatten(value: unknown, prefix = '', out: Map<string, unknown> = new Map()): Map<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    if (prefix) out.set(prefix, value);
    return out;
  }
  for (const [key, inner] of Object.entries(value)) {
    flatten(inner, prefix ? `${prefix}.${key}` : key, out);
  }
  return out;
}

function format(key: string, value: unknown): string {
  if (value === undefined || value === null || value === '') return EMPTY;
  if (typeof value === 'boolean') return value ? 'Sí' : 'No';
  if (Array.isArray(value)) return value.length ? value.map((v) => format(key, v)).join(', ') : EMPTY;
  if (typeof value === 'number') return MONEY.has(key.split('.').pop()!) ? formatCop(value) : String(value);
  if (typeof value === 'string') {
    if (key === 'openedAt' && !Number.isNaN(Date.parse(value))) {
      return formatBusinessDateTime(value);
    }
    return VALUES[value] ?? value;
  }
  return JSON.stringify(value);
}

/**
 * Turns the stored before/after objects into one comparison row per field, in the order the fields first appear
 * (before, then the ones only present after). A field only in `before` is reference data (`Sin cambio`); one only in `after` shows `—` before.
 */
export function detailRows(before: unknown, after: unknown): DetailRow[] {
  const left = flatten(before);
  const right = flatten(after);
  const keys = [...new Set([...left.keys(), ...right.keys()])];
  return keys.map((key) => {
    const label = LABELS[key] ?? humanize(key.split('.').pop()!);
    const kept = left.has(key) && !right.has(key);
    const b = format(key, left.get(key));
    const a = kept ? 'Sin cambio' : format(key, right.get(key));
    return { label, before: b, after: a, changed: !kept && b !== a, kept };
  });
}

const ENTITIES: Readonly<Record<string, string>> = {
  COMMAND_ITEM: 'Plato',
  ACCOUNT: 'Cuenta',
  CASH_SESSION: 'Caja',
  PAYMENT: 'Abono',
  DATABASE: 'Base de datos',
};

/** `COMMAND_ITEM` + 55 becomes `Plato #55`. */
export function entityLabel(type: string, id: number | null): string {
  const name = ENTITIES[type] ?? humanize(type);
  return id === null ? name : `${name} #${id}`;
}
