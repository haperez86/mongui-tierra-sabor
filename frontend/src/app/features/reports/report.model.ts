/** Report period: `month` is 'YYYY-MM' for a whole month and null for a free range. */
export interface ReportPeriod {
  readonly month: string | null;
  readonly from: string;
  readonly to: string;
}

export interface PaymentMethodSummary {
  readonly code: string;
  readonly name: string;
  readonly payments: number;
  readonly total: number;
}

export interface TopProduct {
  readonly productId: number;
  readonly name: string;
  readonly units: number;
  readonly value: number;
}

/** Minutes from sending a kitchen dish to marking it ready; `dishes === 0` means no data. */
export interface KitchenTimes {
  readonly dishes: number;
  readonly averageMinutes: number;
  readonly maxMinutes: number;
}

/** GET /api/v1/reports/sales (ADMIN). Whole pesos. */
export interface SalesReport {
  readonly period: ReportPeriod;
  readonly accounts: number;
  readonly collected: number;
  readonly averageTicket: number;
  readonly paymentMethods: readonly PaymentMethodSummary[];
  readonly topProducts: readonly TopProduct[];
  readonly kitchen: KitchenTimes;
  /** Accounts closed with an unpaid balance written off, and the amount lost. */
  readonly writtenOffAccounts?: number;
  readonly writtenOffTotal?: number;
}

/** Query: a month, or a free range that replaces it when both dates are given. */
export interface ReportQuery {
  readonly month: string;
  readonly from: string;
  readonly to: string;
}
