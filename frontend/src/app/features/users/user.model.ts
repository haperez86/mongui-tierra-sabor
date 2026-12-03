import { Role } from '../../core/auth/role';

/** User in the list (`GET /api/v1/users`). */
export interface User {
  readonly id: number;
  readonly username: string;
  readonly fullName: string;
  readonly role: Role;
  readonly active: boolean;
}

/** Body of `POST /api/v1/users`. */
export interface UserCreate {
  readonly username: string;
  readonly name: string;
  readonly role: Role;
  readonly password: string;
}

/** Rules shared with the backend. */
export const MIN_PASSWORD = 8;
export const MAX_PASSWORD = 72;
export const MAX_NAME = 80;
export const USERNAME_PATTERN = /^[A-Za-z0-9._-]{3,30}$/;
