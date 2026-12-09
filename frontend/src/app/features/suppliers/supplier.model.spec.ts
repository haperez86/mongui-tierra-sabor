import { SupplierForm, validateSupplier } from './supplier.model';

const OK: SupplierForm = { name: 'Plaza Mayorista', taxId: '', contactName: '', phone: '', email: '', address: '' };

describe('validateSupplier', () => {
  it('only the name is required', () => {
    expect(validateSupplier(OK)).toEqual({});
    expect(validateSupplier({ ...OK, name: '   ' }).name).toContain('obligatorio');
  });

  it('enforces the same lengths as the server', () => {
    const errors = validateSupplier({
      name: 'x'.repeat(121), taxId: '1'.repeat(31), contactName: 'c'.repeat(81), phone: '1'.repeat(31),
      email: `${'x'.repeat(121)}@a.co`, address: 'd'.repeat(151),
    });
    expect(Object.keys(errors).sort()).toEqual(['address', 'contactName', 'email', 'name', 'phone', 'taxId']);
  });

  it('phone takes digits, spaces and + - ( ) only; the e-mail needs a valid shape', () => {
    expect(validateSupplier({ ...OK, phone: '+57 (601) 123-4567', email: 'ventas@plaza.co' })).toEqual({});
    expect(validateSupplier({ ...OK, phone: 'llámanos' }).phone).toContain('solo admite');
    expect(validateSupplier({ ...OK, email: 'sin-arroba' }).email).toContain('formato');
  });
});
