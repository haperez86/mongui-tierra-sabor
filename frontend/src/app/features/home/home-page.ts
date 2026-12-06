import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { ROLE_LABELS, Role } from '../../core/auth/role';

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

export const ROLE_HOMES: Record<Role, RoleHome> = {
  ADMIN: {
    title: 'Panel de administración',
    lead: 'Desde aquí gestionarás el equipo, el menú, las mesas y los informes del restaurante.',
    modules: [
      { label: 'Usuarios', path: '/usuarios' },
      { label: 'Menú y categorías' },
      { label: 'Mesas y códigos QR' },
      { label: 'Inventario' },
      { label: 'Caja e informes' },
    ],
    operations: [
      { id: 'mesas', title: 'Administrar mesas y códigos QR', description: 'Crea mesas, imprime sus códigos QR y gestiona su PIN.', path: '/mesas' },
      { id: 'cocina', title: 'Supervisión de cocina', description: 'Consulta el tablero de cocina con los platos en preparación y listos.', path: '/cocina' },
    ],
  },
  CASHIER: {
    title: 'Caja y cobros',
    lead: 'Aquí verás las cuentas por cobrar y registrarás los pagos.',
    modules: [{ label: 'Cuentas por cobrar' }, { label: 'Registro de pagos' }, { label: 'Caja y arqueo' }],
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
  imports: [RouterLink],
  templateUrl: './home-page.html',
  styleUrl: './home-page.scss',
})
export class HomePage {
  readonly #auth = inject(AuthService);

  protected readonly user = this.#auth.user;
  protected readonly role = this.#auth.role;
  protected readonly roleLabel = computed(() => ROLE_LABELS[this.role() ?? 'ADMIN']);
  protected readonly home = computed(() => ROLE_HOMES[this.role() ?? 'ADMIN']);
  protected readonly operations = computed(() => this.home().operations ?? []);
  protected readonly available = computed(() => this.home().modules.filter((m) => m.path));
  protected readonly upcoming = computed(() => this.home().modules.filter((m) => !m.path));
}
