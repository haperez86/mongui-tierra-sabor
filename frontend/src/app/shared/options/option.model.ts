/**
 * Option groups (flavour, brand, type...) assigned to menu products. This file is the shared API contract between
 * the admin screens, the waiter order dialog, the kitchen board and the cashier ticket.
 */

/** One option of a group, as the API returns it. */
export interface OptionChoice {
  readonly id: number;
  readonly name: string;
  /** Surcharge in COP (can be 0). */
  readonly extraPrice: number;
  readonly sortOrder: number;
  /** Manual flag set by the admin ("Agotado" toggle). */
  readonly available: boolean;
  /** Effective sold-out state: manually unavailable OR linked to an inventory article whose stock is 0. */
  readonly soldOut: boolean;
  /** Inventory article deducted when this option is sold; null = the base product's stock is deducted. */
  readonly inventoryItemId: number | null;
  /** Units of the linked article deducted per unit sold (defaults to 1). */
  readonly unitsPerSale: number;
  readonly active: boolean;
}

export interface OptionGroup {
  readonly id: number;
  readonly name: string;
  readonly required: boolean;
  /** false = pick exactly one (radio); true = pick several (checkbox) within minSelect..maxSelect. */
  readonly multiple: boolean;
  readonly minSelect: number;
  readonly maxSelect: number;
  readonly sortOrder: number;
  readonly active: boolean;
  /** Number of products using this group (admin list only). */
  readonly productCount?: number;
  readonly choices: readonly OptionChoice[];
}

/** Body of POST/PUT /api/v1/option-groups (choices are managed with their own endpoints). */
export interface OptionGroupBody {
  readonly name: string;
  readonly required: boolean;
  readonly multiple: boolean;
  readonly minSelect: number;
  readonly maxSelect: number;
}

/** Body of POST /api/v1/option-groups/{id}/choices and PUT /api/v1/option-choices/{id}. */
export interface OptionChoiceBody {
  readonly name: string;
  readonly extraPrice: number;
  readonly inventoryItemId: number | null;
  readonly unitsPerSale: number;
}

/** Option chosen on a sent order line: name and price are frozen at the moment of the order. */
export interface ItemOption {
  readonly groupName: string;
  readonly name: string;
  readonly extraPrice: number;
}

export const OPTION_GROUPS_URL = '/api/v1/option-groups';
export const OPTION_CHOICES_URL = '/api/v1/option-choices';

/**
 * Endpoints (ADMIN only unless noted):
 *  GET    /option-groups[?includeInactive=true]        -> OptionGroup[]
 *  POST   /option-groups                               (OptionGroupBody) -> OptionGroup
 *  PUT    /option-groups/{id}                          (OptionGroupBody) -> OptionGroup
 *  PATCH  /option-groups/{id}/active                   {active} -> OptionGroup
 *  PUT    /option-groups/order                         {ids: number[]} -> 204
 *  POST   /option-groups/{id}/choices                  (OptionChoiceBody) -> OptionGroup
 *  PUT    /option-choices/{id}                         (OptionChoiceBody) -> OptionGroup
 *  PATCH  /option-choices/{id}/available               {available} -> OptionGroup   (one-tap "Agotado")
 *  PATCH  /option-choices/{id}/active                  {active} -> OptionGroup
 *  PUT    /option-groups/{id}/choices/order            {ids: number[]} -> 204
 * Products: ProductBody gets `optionGroupIds: number[]` (ordered); every product response (admin and waiter menu)
 * carries `optionGroups: OptionGroup[]` (active groups with active choices, in assigned order).
 * Command line: `optionIds: number[]` (optional). Errors (ProblemDetail codes): OPTION_REQUIRED, OPTION_INVALID,
 * OPTION_SOLD_OUT. Item responses (account detail, orders, kitchen board, kds events, payment receipt) carry
 * `options: ItemOption[]` and `unitPrice` already includes the surcharges.
 */
