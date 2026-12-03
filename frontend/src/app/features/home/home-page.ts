import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { ROLE_LABELS, Role } from '../../core/auth/role';

interface RoleHome {
  readonly title: string;
  readonly lead: string;
  /** Modules this role will get in later phases (docs/04-flujos-roles-permisos.md); none is linked yet. */
  readonly upcoming: readonly string[];
}

export const ROLE_HOMES: Record<Role, RoleHome> = {
  ADMIN: {
    title: 'Panel de administración',
    lead: 'Desde aquí gestionarás el equipo, el menú, las mesas y los informes del restaurante.',
    upcoming: ['Menú y categorías', 'Mesas y códigos QR', 'Inventario', 'Caja e informes'],
  },
  CASHIER: {
    title: 'Caja y cobros',
    lead: 'Aquí verás las cuentas por cobrar y registrarás los pagos.',
    upcoming: ['Cuentas por cobrar', 'Registro de pagos', 'Caja y arqueo'],
  },
  WAITER: {
    title: 'Mesas y pedidos',
    lead: 'Aquí abrirás cuentas, tomarás pedidos y avisarás cuando estén listos.',
    upcoming: ['Mesas', 'Pedidos por mesa', 'Platos listos'],
  },
  KITCHEN: {
    title: 'Cocina',
    lead: 'Aquí verás las comandas pendientes y marcarás los platos en preparación y listos.',
    upcoming: ['Comandas pendientes', 'Historial de comandas'],
  },
};

/** Placeholder home (Phase 1): role-appropriate title, who is signed in and what is coming. */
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
  protected readonly isAdmin = computed(() => this.role() === 'ADMIN');
}
