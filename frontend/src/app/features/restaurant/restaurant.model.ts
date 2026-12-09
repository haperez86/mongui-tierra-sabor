/** Restaurant profile of this installation (one restaurant per installation). Only the name is required. */
export interface RestaurantProfile {
  readonly name: string;
  readonly address?: string;
  readonly phone?: string;
  readonly email?: string;
  readonly receiptFooter?: string;
  readonly hasLogo: boolean;
  /** Changes with every upload/removal; used to refresh the logo copy. */
  readonly logoVersion?: number;
  readonly updatedAt: string;
  readonly updatedBy?: string;
}

/** What every role gets to print its documents: the cashier the receipt data, the rest only the name. Never the e-mail. */
export interface RestaurantIdentityData {
  readonly name: string;
  readonly address?: string;
  readonly phone?: string;
  readonly receiptFooter?: string;
  readonly hasLogo: boolean;
  readonly logoVersion?: number;
}

export interface ProfileForm {
  readonly name: string;
  readonly address: string;
  readonly phone: string;
  readonly email: string;
  readonly receiptFooter: string;
}

export const DEFAULT_RESTAURANT_NAME = 'Monguí Tierra y Sabor';

export const NAME_MAX = 80;
export const ADDRESS_MAX = 150;
export const PHONE_MAX = 30;
export const EMAIL_MAX = 120;
export const FOOTER_MAX = 160;
export const LOGO_MAX_BYTES = 1024 * 1024;
export const LOGO_TYPES: readonly string[] = ['image/png', 'image/jpeg'];

const PHONE_PATTERN = /^[0-9+()\-\s]*$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type FormErrors = Partial<Record<keyof ProfileForm, string>>;

/** Same rules as the server (which stays the authority): required name, lengths, phone characters and e-mail shape. */
export function validateProfile(f: ProfileForm): FormErrors {
  const errors: { -readonly [K in keyof ProfileForm]?: string } = {};
  if (!f.name.trim()) errors.name = 'El nombre comercial es obligatorio.';
  else if (f.name.trim().length > NAME_MAX) errors.name = `El nombre comercial admite máximo ${NAME_MAX} caracteres.`;
  if (f.address.trim().length > ADDRESS_MAX) errors.address = `La dirección admite máximo ${ADDRESS_MAX} caracteres.`;
  if (f.phone.trim().length > PHONE_MAX) errors.phone = `El teléfono admite máximo ${PHONE_MAX} caracteres.`;
  else if (!PHONE_PATTERN.test(f.phone)) errors.phone = 'El teléfono solo admite números, espacios y + - ( ).';
  if (f.email.trim().length > EMAIL_MAX) errors.email = `El correo admite máximo ${EMAIL_MAX} caracteres.`;
  else if (f.email.trim() && !EMAIL_PATTERN.test(f.email.trim())) errors.email = 'El correo no tiene un formato válido.';
  if (f.receiptFooter.trim().length > FOOTER_MAX) errors.receiptFooter = `El mensaje admite máximo ${FOOTER_MAX} caracteres.`;
  return errors;
}

/** Quick check before uploading; the server validates the real content and is the authority. */
export function logoProblem(file: { type: string; size: number }): string {
  if (!LOGO_TYPES.includes(file.type)) return 'El logo debe ser una imagen PNG o JPEG.';
  if (file.size > LOGO_MAX_BYTES) return 'El logo no puede superar 1 MB.';
  if (file.size === 0) return 'El archivo está vacío.';
  return '';
}
