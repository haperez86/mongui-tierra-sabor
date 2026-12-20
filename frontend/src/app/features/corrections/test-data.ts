import { AuditEntry, CashSessionRow, OpenAccount, PaidAccount } from './corrections.model';

export const openAccount = (over: Partial<OpenAccount> = {}): OpenAccount => ({
  accountId: 50,
  ticketNumber: 17,
  tableId: 1,
  tableNumber: 4,
  waiterName: 'Laura Gómez',
  status: 'OPEN',
  version: 7,
  total: 30000,
  items: [
    { itemId: 900, commandSequence: 1, productName: 'Bandeja paisa', quantity: 2, unitPrice: 15000, subtotal: 30000, status: 'PENDING', restockDefault: true, stockDeducted: true },
    { itemId: 901, commandSequence: 1, productName: 'Limonada', quantity: 1, unitPrice: 5000, subtotal: 5000, status: 'READY', restockDefault: false, stockDeducted: true },
  ],
  ...over,
});

export const paidAccount = (over: Partial<PaidAccount> = {}): PaidAccount => ({
  accountId: 60,
  ticketNumber: 21,
  tableNumber: 2,
  total: 45000,
  paidAt: '2026-12-20T15:00:00Z',
  methods: ['CASH'],
  cashSessionId: 3,
  cashSessionStatus: 'OPEN',
  version: 4,
  voidable: true,
  blockedReason: null,
  ...over,
});

export const cashSession = (over: Partial<CashSessionRow> = {}): CashSessionRow => ({
  id: 3,
  status: 'OPEN',
  openedAt: '2026-12-20T08:00:00Z',
  openingAmount: 100000,
  activePayments: 0,
  cashIn: 0,
  cashOut: 0,
  version: 2,
  voidable: true,
  blockedReason: null,
  ...over,
});

export const auditEntry = (over: Partial<AuditEntry> = {}): AuditEntry => ({
  id: 1,
  kind: 'ITEM_REMOVED',
  actorName: 'Admin',
  at: '2026-12-20T16:00:00Z',
  entityType: 'COMMAND_ITEM',
  entityId: 900,
  reason: 'Error de digitación',
  before: { status: 'PENDING' },
  after: { status: 'CANCELLED' },
  ...over,
});
