import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { ROLE_LABELS, Role } from '../../core/auth/role';
import { AdminDashboard } from './dashboard/admin-dashboard';

interface RoleHome {
  readonly title: string;
  readonly lead: string;
  /**
   * Modules of this role (docs/04-flujos-roles-permisos.md). One with a `path` already exists and is linked;
   * one without it arrives in a later phase. Each phase just adds the `path` when its screen ships.
   */
  readonly modules: readonly RoleModule[];
  /** Operational accesses: screens that exist but are not in the menu of this role. */
  readonly operations?: readonly RoleOperation[];
}

interface RoleOperation {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly path: string;
}

interface RoleModule {
  readonly label: string;
  readonly path?: string;
}

/** Homes of the roles that have a static home. The administrator has the live dashboard (`AdminDashboard`). */
export const ROLE_HOMES: Record<Exclude<Role, 'ADMIN'>, RoleHome> = {
  CASHIER: {
    title: 'Cobros',
    lead: 'Aquí verás las cuentas por cobrar y registrarás los pagos. La caja la abre el administrador.',
    modules: [{ label: 'Cuentas por cobrar' }, { label: 'Registro de pagos' }],
  },
  WAITER: {
    title: 'Mesas y pedidos',
    lead: 'Aquí abrirás cuentas, tomarás pedidos y avisarás cuando estén listos.',
    modules: [{ label: 'Mesas' }, { label: 'Pedidos por mesa' }, { label: 'Platos listos' }],
  },
  KITCHEN: {
    title: 'Cocina',
    lead: 'Aquí verás las comandas pendientes y marcarás los platos en preparación y listos.',
    modules: [{ label: 'Comandas pendientes' }, { label: 'Historial de comandas' }],
  },
};

/** Home (Phase 1): role-appropriate title and modules; available ones are links, the rest are announced. */
@Component({
  selector: 'app-home-page',
  imports: [RouterLink, AdminDashboard],
  templateUrl: './home-page.html',
  styleUrl: './home-page.scss',
})
export class HomePage {
  readonly #auth = inject(AuthService);

  protected readonly user = this.#auth.user;
  protected readonly role = this.#auth.role;
  protected readonly roleLabel = computed(() => ROLE_LABELS[this.role() ?? 'ADMIN']);
  protected readonly isAdmin = computed(() => this.role() === 'ADMIN');
  protected readonly home = computed(() => ROLE_HOMES[this.role() === null || this.role() === 'ADMIN' ? 'CASHIER' : (this.role() as Exclude<Role, 'ADMIN'>)]);
  protected readonly operations = computed(() => this.home().operations ?? []);
  protected readonly available = computed(() => this.home().modules.filter((m) => m.path));
  protected readonly upcoming = computed(() => this.home().modules.filter((m) => !m.path));
}
