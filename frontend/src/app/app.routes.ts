import { Routes } from '@angular/router';
import { authGuard, guestGuard, homeRedirect, roleGuard } from './core/auth/auth.guards';
import { Shell } from './core/layout/shell';

export const routes: Routes = [
  {
    path: 'login',
    title: 'Iniciar sesión · Monguí',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/login').then((m) => m.Login),
  },
  {
    path: '',
    component: Shell,
    canActivate: [authGuard],
    canActivateChild: [roleGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: homeRedirect },
      // Old bookmarks of the generic home land on the role's own start.
      { path: 'inicio', pathMatch: 'full', redirectTo: homeRedirect },
      {
        path: 'dashboard',
        title: 'Dashboard · Monguí',
        data: { roles: ['ADMIN'] },
        loadComponent: () => import('./features/home/dashboard/admin-dashboard').then((m) => m.AdminDashboard),
      },
      {
        path: 'menu',
        title: 'Menú · Monguí',
        data: { roles: ['ADMIN'] },
        loadComponent: () => import('./features/menu/menu-page').then((m) => m.MenuPage),
      },
      {
        path: 'opciones',
        title: 'Opciones · Monguí',
        data: { roles: ['ADMIN'] },
        loadComponent: () => import('./features/options/options-page').then((m) => m.OptionsPage),
      },
      {
        path: 'mesas',
        title: 'Mesas · Monguí',
        data: { roles: ['ADMIN', 'WAITER', 'CASHIER'] },
        loadComponent: () => import('./features/tables/tables-page').then((m) => m.TablesPage),
      },
      {
        path: 'mesas/hoja-qr',
        title: 'Hoja de QR · Monguí',
        data: { roles: ['ADMIN'] },
        loadComponent: () => import('./features/tables/qr-sheet-page').then((m) => m.QrSheetPage),
      },
      {
        path: 'cuentas',
        title: 'Cuentas · Monguí',
        data: { roles: ['WAITER', 'ADMIN'] },
        loadComponent: () => import('./features/accounts/accounts-page').then((m) => m.AccountsPage),
      },
      {
        path: 'cuentas/:id',
        title: 'Cuenta · Monguí',
        data: { roles: ['WAITER', 'ADMIN'] },
        loadComponent: () => import('./features/accounts/account-page').then((m) => m.AccountPage),
      },
      {
        path: 'pedidos',
        title: 'Pedidos · Monguí',
        data: { roles: ['ADMIN'] },
        loadComponent: () => import('./features/orders/orders-page').then((m) => m.OrdersPage),
      },
      {
        path: 'listos',
        title: 'Listos · Monguí',
        data: { roles: ['WAITER'] },
        loadComponent: () => import('./features/accounts/ready-page').then((m) => m.ReadyPage),
      },
      {
        path: 'cobros',
        title: 'Cobros · Monguí',
        data: { roles: ['CASHIER'] },
        loadComponent: () => import('./features/payments/payments-page').then((m) => m.PaymentsPage),
      },
      {
        path: 'caja',
        title: 'Caja · Monguí',
        data: { roles: ['ADMIN'] },
        loadComponent: () => import('./features/cash/cash-page').then((m) => m.CashPage),
      },
      {
        path: 'arqueo',
        title: 'Arqueo de caja · Monguí',
        data: { roles: ['ADMIN'] },
        loadComponent: () => import('./features/cash/arqueo-page').then((m) => m.ArqueoPage),
      },
      {
        path: 'arqueo/historial',
        title: 'Historial de caja · Monguí',
        data: { roles: ['ADMIN'] },
        loadComponent: () => import('./features/cash/cash-history-page').then((m) => m.CashHistoryPage),
      },
      {
        path: 'correcciones',
        title: 'Correcciones · Monguí',
        data: { roles: ['ADMIN'] },
        loadComponent: () => import('./features/corrections/corrections-page').then((m) => m.CorrectionsPage),
      },
      {
        path: 'correcciones/auditoria',
        title: 'Auditoría de correcciones · Monguí',
        data: { roles: ['ADMIN'] },
        loadComponent: () => import('./features/corrections/audit-page').then((m) => m.AuditPage),
      },
      {
        path: 'cocina',
        title: 'Cocina · Monguí',
        data: { roles: ['KITCHEN', 'ADMIN'] },
        loadComponent: () => import('./features/kitchen/kitchen-page').then((m) => m.KitchenPage),
      },
      {
        path: 'informes',
        title: 'Informes · Monguí',
        data: { roles: ['ADMIN'] },
        loadComponent: () => import('./features/reports/reports-page').then((m) => m.ReportsPage),
      },
      {
        path: 'inventario',
        title: 'Inventario · Monguí',
        data: { roles: ['ADMIN'] },
        loadComponent: () => import('./features/inventory/inventory-page').then((m) => m.InventoryPage),
      },
      {
        path: 'proveedores',
        title: 'Proveedores · Monguí',
        data: { roles: ['ADMIN'] },
        loadComponent: () => import('./features/suppliers/suppliers-page').then((m) => m.SuppliersPage),
      },
      {
        path: 'costos',
        title: 'Costos · Monguí',
        data: { roles: ['ADMIN'] },
        loadComponent: () => import('./features/costing/costing-page').then((m) => m.CostingPage),
      },
      {
        path: 'compras',
        title: 'Compras · Monguí',
        data: { roles: ['ADMIN'] },
        loadComponent: () => import('./features/purchases/purchases-page').then((m) => m.PurchasesPage),
      },
      {
        path: 'compras/nueva',
        title: 'Nueva compra · Monguí',
        data: { roles: ['ADMIN'] },
        loadComponent: () => import('./features/purchases/purchase-detail-page').then((m) => m.PurchaseDetailPage),
      },
      {
        path: 'compras/:id',
        title: 'Compra · Monguí',
        data: { roles: ['ADMIN'] },
        loadComponent: () => import('./features/purchases/purchase-detail-page').then((m) => m.PurchaseDetailPage),
      },
      {
        path: 'configuracion',
        title: 'Configuración · Monguí',
        data: { roles: ['ADMIN'] },
        loadComponent: () => import('./features/restaurant/restaurant-settings-page').then((m) => m.RestaurantSettingsPage),
      },
      {
        path: 'usuarios',
        title: 'Usuarios · Monguí',
        data: { roles: ['ADMIN'] },
        loadComponent: () => import('./features/users/users-page').then((m) => m.UsersPage),
      },
    ],
  },
  { path: '**', redirectTo: homeRedirect },
];
