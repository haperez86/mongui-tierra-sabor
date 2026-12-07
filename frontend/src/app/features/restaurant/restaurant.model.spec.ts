import { ProfileForm, logoProblem, validateProfile } from './restaurant.model';

const OK: ProfileForm = { name: 'La Cava', address: '', phone: '', email: '', receiptFooter: '' };

describe('validateProfile', () => {
  it('only the name is required: every other field may be empty', () => {
    expect(validateProfile(OK)).toEqual({});
    expect(validateProfile({ ...OK, name: '   ' }).name).toContain('obligatorio');
  });

  it('enforces the same lengths as the server', () => {
    const errors = validateProfile({ name: 'x'.repeat(81), address: 'x'.repeat(151), phone: '1'.repeat(31), email: `${'x'.repeat(121)}@a.co`, receiptFooter: 'x'.repeat(161) });
    expect(Object.keys(errors).sort()).toEqual(['address', 'email', 'name', 'phone', 'receiptFooter']);
  });

  it('phone takes digits, spaces and + - ( ) only; e-mail needs a valid shape', () => {
    expect(validateProfile({ ...OK, phone: '+57 (601) 123-4567' })).toEqual({});
    expect(validateProfile({ ...OK, phone: 'llámanos' }).phone).toContain('solo admite');
    expect(validateProfile({ ...OK, email: 'info@lacava.co' })).toEqual({});
    expect(validateProfile({ ...OK, email: 'sin-arroba' }).email).toContain('formato');
  });
});

describe('logoProblem', () => {
  it('accepts PNG and JPEG up to 1 MB', () => {
    expect(logoProblem({ type: 'image/png', size: 1000 })).toBe('');
    expect(logoProblem({ type: 'image/jpeg', size: 1024 * 1024 })).toBe('');
  });

  it('rejects other types, empty files and files over 1 MB before uploading', () => {
    expect(logoProblem({ type: 'image/svg+xml', size: 1000 })).toContain('PNG o JPEG');
    expect(logoProblem({ type: 'application/x-msdownload', size: 1000 })).toContain('PNG o JPEG');
    expect(logoProblem({ type: 'image/png', size: 1024 * 1024 + 1 })).toContain('1 MB');
    expect(logoProblem({ type: 'image/png', size: 0 })).toContain('vacío');
  });
});
