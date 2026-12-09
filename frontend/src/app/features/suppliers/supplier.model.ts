export interface Supplier {
  readonly id: number;
  readonly name: string;
  readonly taxId?: string | null;
  readonly contactName?: string | null;
  readonly phone?: string | null;
  readonly email?: string | null;
  readonly address?: string | null;
  readonly active: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** Body of `POST /suppliers` and `PUT /suppliers/{id}` (PUT replaces the whole body). Only the name is required. */
export interface SupplierBody {
  readonly name: string;
  readonly taxId?: string;
  readonly contactName?: string;
  readonly phone?: string;
  readonly email?: string;
  readonly address?: string;
}

export interface SupplierForm {
  name: string;
  taxId: string;
  contactName: string;
  phone: string;
  email: string;
  address: string;
}

export const SUPPLIER_LIMITS = { name: 120, taxId: 30, contactName: 80, phone: 30, email: 120, address: 150 } as const;

export type SupplierErrors = Partial<Record<keyof SupplierForm, string>>;

const PHONE = /^[0-9+()\-\s]*$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Same rules as the server, so the form answers before sending. */
export function validateSupplier(f: SupplierForm): SupplierErrors {
  const errors: SupplierErrors = {};
  if (!f.name.trim()) errors.name = 'El nombre del proveedor es obligatorio.';
  else if (f.name.trim().length > SUPPLIER_LIMITS.name) errors.name = `El nombre admite máximo ${SUPPLIER_LIMITS.name} caracteres.`;
  if (f.taxId.trim().length > SUPPLIER_LIMITS.taxId) errors.taxId = `La identificación admite máximo ${SUPPLIER_LIMITS.taxId} caracteres.`;
  if (f.contactName.trim().length > SUPPLIER_LIMITS.contactName) errors.contactName = `El contacto admite máximo ${SUPPLIER_LIMITS.contactName} caracteres.`;
  if (f.phone.trim().length > SUPPLIER_LIMITS.phone) errors.phone = `El teléfono admite máximo ${SUPPLIER_LIMITS.phone} caracteres.`;
  else if (!PHONE.test(f.phone)) errors.phone = 'El teléfono solo admite números, espacios y + - ( ).';
  if (f.email.trim().length > SUPPLIER_LIMITS.email) errors.email = `El correo admite máximo ${SUPPLIER_LIMITS.email} caracteres.`;
  else if (f.email.trim() && !EMAIL.test(f.email.trim())) errors.email = 'El correo no tiene un formato válido.';
  if (f.address.trim().length > SUPPLIER_LIMITS.address) errors.address = `La dirección admite máximo ${SUPPLIER_LIMITS.address} caracteres.`;
  return errors;
}

export type ActiveFilter = 'ALL' | 'ACTIVE' | 'INACTIVE';
export const ACTIVE_FILTER_LABELS: Record<ActiveFilter, string> = { ALL: 'Todos', ACTIVE: 'Activos', INACTIVE: 'Inactivos' };
