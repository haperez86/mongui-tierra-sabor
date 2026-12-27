import { detailRows, entityLabel } from './audit-detail';

describe('audit detail', () => {
  it('shows one comparison row per field with readable labels and values', () => {
    const rows = detailRows(
      { product: 'Gaseosa', subtotal: 8000, itemStatus: 'DELIVERED', accountTotal: 8000 },
      { itemStatus: 'CANCELLED', accountTotal: 0, restocked: true },
    );
    const by = Object.fromEntries(rows.map((r) => [r.label, r]));
    expect(by['Producto']).toMatchObject({ before: 'Gaseosa', after: 'Sin cambio', changed: false, kept: true });
    expect(by['Estado del plato']).toMatchObject({ before: 'Entregado', after: 'Cancelado', changed: true });
    expect(by['Stock repuesto']).toMatchObject({ before: '—', after: 'Sí' });
    expect(by['Total de la cuenta'].before.replace(/\s/g, ' ')).toContain('8.000');
    expect(by['Total de la cuenta'].before).toContain('$');
  });

  it('flattens nested objects and lists, and does not mark equal values as changed', () => {
    const rows = detailRows({ methods: ['CASH', 'NEQUI'], ticket: 18 }, { ticket: 18, deleted: { accounts: 2 } });
    const by = Object.fromEntries(rows.map((r) => [r.label, r]));
    expect(by['Medios de pago'].before).toBe('Efectivo, Nequi');
    expect(by['Ticket'].changed).toBe(false);
    expect(by['Borrado: cuentas']).toMatchObject({ before: '—', after: '2' });
  });

  it('humanizes unknown keys and tolerates null sides', () => {
    expect(detailRows(null, { someNewField: 3 })[0]).toMatchObject({ label: 'Some new field', after: '3' });
    expect(detailRows(null, null)).toEqual([]);
  });

  it('names the entity in words', () => {
    expect(entityLabel('COMMAND_ITEM', 55)).toBe('Plato #55');
    // Every entity type the server writes has a Spanish name.
    expect(entityLabel('PAYMENT', 2)).toBe('Abono #2');
    expect(entityLabel('ACCOUNT', 3)).toBe('Cuenta #3');
    expect(entityLabel('CASH_SESSION', 4)).toBe('Caja #4');
    expect(entityLabel('DATABASE', null)).toBe('Base de datos');
  });
});

describe('audit detail dates and money', () => {
  it('shows openedAt in Colombia time', () => {
    const rows = detailRows({ openedAt: '2026-12-20T03:30:00Z' }, { openedAt: '2026-12-20T03:30:00Z' });
    expect(rows[0].before).toBe('19/12/2026 22:30');
  });

  it('formats money as $ 2.000', () => {
    const rows = detailRows({ total: 2000 }, { total: 0 });
    expect(rows[0].before).toBe('$ 2.000');
  });
});
