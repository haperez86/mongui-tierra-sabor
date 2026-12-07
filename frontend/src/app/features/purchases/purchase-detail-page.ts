import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { problemMessage, problemOf } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { businessToday, formatBusinessDateTime, formatIsoDate } from '../../shared/dates/business-date';
import { Dialog } from '../../shared/dialog/dialog';
import { CopCurrencyPipe } from '../../shared/pipes/cop-currency.pipe';
import { Article, InputUnit, Presentation, UNIT_NAMES, UnitInfo, formatQuantity } from '../inventory/inventory.model';
import { InventoryService } from '../inventory/inventory.service';
import { Supplier } from '../suppliers/supplier.model';
import { SupplierService } from '../suppliers/supplier.service';
import {
  DOCUMENT_MAX, LineDraft, LineErrors, MAX_LINES, NOTES_MAX, PURCHASE_STATUS_LABELS, Purchase, PurchaseBody,
  lineSubtotal, parseCost, parseQuantity,
} from './purchase.model';
import { PurchaseService } from './purchase.service';

interface ChoiceOption {
  readonly value: string;
  readonly label: string;
}

interface LineView {
  readonly draft: LineDraft;
  readonly article: Article | null;
  readonly options: readonly ChoiceOption[];
  readonly subtotal: number | null;
  readonly errors: LineErrors;
}

/**
 * One purchase. A new one or a draft is edited (header, dynamic lines, save); a received or cancelled one is only read.
 * Receiving asks for confirmation: the purchase then enters the inventory in one step and can no longer change.
 */
@Component({
  selector: 'app-purchase-detail-page',
  imports: [RouterLink, Dialog, CopCurrencyPipe],
  templateUrl: './purchase-detail-page.html',
  styleUrl: './purchase-detail-page.scss',
})
export class PurchaseDetailPage implements OnInit {
  readonly #purchases = inject(PurchaseService);
  readonly #suppliers = inject(SupplierService);
  readonly #inventory = inject(InventoryService);
  readonly #router = inject(Router);
  readonly #toast = inject(ToastService);
  #nextKey = 1;

  /** Route parameter `:id`; absent on `/compras/nueva`. */
  readonly id = input<string | undefined>();

  protected readonly loading = signal(true);
  protected readonly loadError = signal('');
  protected readonly purchase = signal<Purchase | null>(null);
  protected readonly suppliers = signal<readonly Supplier[]>([]);
  protected readonly articles = signal<readonly Article[]>([]);
  protected readonly units = signal<readonly UnitInfo[]>([]);
  protected readonly presentations = signal<Readonly<Record<number, readonly Presentation[]>>>({});

  protected readonly supplierId = signal<number | null>(null);
  protected readonly date = signal(businessToday());
  protected readonly documentNumber = signal('');
  protected readonly notes = signal('');
  protected readonly lines = signal<readonly LineDraft[]>([]);
  protected readonly dirty = signal(false);
  protected readonly attempted = signal(false);
  protected readonly saving = signal(false);
  protected readonly saveError = signal('');

  protected readonly confirming = signal<'receive' | 'cancel' | null>(null);
  protected readonly acting = signal(false);
  protected readonly actionError = signal('');

  protected readonly today = businessToday();
  protected readonly limits = { document: DOCUMENT_MAX, notes: NOTES_MAX, lines: MAX_LINES };
  protected readonly statusLabels = PURCHASE_STATUS_LABELS;
  protected readonly formatDate = formatIsoDate;
  protected readonly formatDateTime = formatBusinessDateTime;

  protected readonly editable = computed(() => !this.purchase() || this.purchase()?.status === 'DRAFT');
  protected readonly isNew = computed(() => !this.purchase());
  protected readonly activeArticles = computed(() => this.articles().filter((a) => a.active));
  protected readonly articleById = computed(() => new Map(this.articles().map((a) => [a.id, a])));

  protected readonly views = computed<readonly LineView[]>(() => {
    const articles = this.articleById();
    const taken = new Map<number, number>();
    for (const l of this.lines()) if (l.itemId) taken.set(l.itemId, (taken.get(l.itemId) ?? 0) + 1);
    return this.lines().map((draft) => {
      const article = draft.itemId ? (articles.get(draft.itemId) ?? null) : null;
      const quantity = parseQuantity(draft.quantity);
      const cost = parseCost(draft.unitCost);
      const errors: LineErrors = {};
      if (!article) errors.item = 'Selecciona el artículo.';
      else if (draft.itemId && (taken.get(draft.itemId) ?? 0) > 1) errors.item = 'Este artículo ya está en la compra.';
      if (quantity === null) errors.quantity = 'Escribe una cantidad mayor que 0 (hasta 3 decimales).';
      if (cost === null) errors.unitCost = 'Escribe un costo entero mayor que 0.';
      return {
        draft, article, options: article ? this.#optionsOf(article) : [],
        subtotal: quantity !== null && cost !== null ? lineSubtotal(quantity, cost) : null, errors,
      };
    });
  });
  protected readonly total = computed(() => this.views().reduce((sum, v) => sum + (v.subtotal ?? 0), 0));
  protected readonly headerErrors = computed(() => {
    const errors: Partial<Record<'supplier' | 'date' | 'document' | 'notes' | 'lines', string>> = {};
    if (this.supplierId() === null) errors.supplier = 'Selecciona el proveedor.';
    if (!this.date()) errors.date = 'La fecha de la compra es obligatoria.';
    else if (this.date() > this.today) errors.date = 'La fecha de la compra no puede ser futura.';
    if (this.documentNumber().trim().length > DOCUMENT_MAX) errors.document = `El documento admite máximo ${DOCUMENT_MAX} caracteres.`;
    if (this.notes().trim().length > NOTES_MAX) errors.notes = `Las observaciones admiten máximo ${NOTES_MAX} caracteres.`;
    if (this.lines().length === 0) errors.lines = 'Agrega al menos una línea.';
    return errors;
  });
  protected readonly invalid = computed(
    () => Object.keys(this.headerErrors()).length > 0 || this.views().some((v) => Object.keys(v.errors).length > 0),
  );

  ngOnInit(): void {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set('');
    try {
      const [suppliers, articles, units] = await Promise.all([
        this.#suppliers.options(), this.#purchases.articles(), this.#inventory.units(),
      ]);
      this.articles.set(articles);
      this.units.set(units);
      const id = this.id();
      const existing = id ? await this.#purchases.get(Number(id)) : null;
      const options = [...suppliers.content];
      if (existing && !options.some((s) => s.id === existing.supplierId)) {
        // The supplier was deactivated after the draft was written: keep it visible (and selected) so nothing is lost.
        options.push({ id: existing.supplierId, name: existing.supplierName, active: false, createdAt: '', updatedAt: '' });
      }
      this.suppliers.set(options);
      if (existing) {
        this.#fill(existing);
        await this.#loadPresentations(existing.lines.map((l) => l.inventoryItemId));
      } else {
        this.purchase.set(null);
        this.lines.set([this.#blankLine()]);
      }
    } catch (e) {
      this.loadError.set(problemMessage(e, 'No se pudo cargar la compra.'));
    } finally {
      this.loading.set(false);
    }
  }

  #fill(p: Purchase): void {
    this.purchase.set(p);
    this.supplierId.set(p.supplierId);
    this.date.set(p.date);
    this.documentNumber.set(p.documentNumber ?? '');
    this.notes.set(p.notes ?? '');
    this.lines.set(
      p.lines.map((l) => ({
        key: this.#nextKey++, itemId: l.inventoryItemId,
        choice: l.presentationId ? `P:${l.presentationId}` : `U:${l.unit ?? ''}`,
        quantity: String(l.quantity), unitCost: String(l.unitCost),
      })),
    );
    this.dirty.set(false);
    this.attempted.set(false);
    this.saveError.set('');
  }

  #blankLine(): LineDraft {
    return { key: this.#nextKey++, itemId: null, choice: '', quantity: '', unitCost: '' };
  }

  /** Units of the article's kind and its active presentations: what a purchase can be typed in. */
  #optionsOf(article: Article): ChoiceOption[] {
    const units = this.units().filter((u) => u.unitType === article.unitType).map((u) => ({
      value: `U:${u.unit}`, label: u.unit === 'UNIT' ? article.unit : UNIT_NAMES[u.unit],
    }));
    const packs = (this.presentations()[article.id] ?? []).filter((p) => p.active)
      .map((p) => ({ value: `P:${p.id}`, label: `${p.name} (${p.baseLabel})` }));
    return [...units, ...packs];
  }

  async #loadPresentations(itemIds: readonly number[]): Promise<void> {
    const missing = [...new Set(itemIds)].filter((id) => !(id in this.presentations()));
    const loaded = await Promise.all(missing.map((id) => this.#inventory.presentations(id).catch(() => [] as Presentation[])));
    this.presentations.update((current) => ({ ...current, ...Object.fromEntries(missing.map((id, i) => [id, loaded[i]])) }));
  }

  /** The default unit of an article: the largest one (kg, l, unidad), the usual way of buying it. */
  #defaultChoice(article: Article): string {
    const units = this.units().filter((u) => u.unitType === article.unitType);
    const largest = units.reduce<UnitInfo | null>((best, u) => (best === null || u.factor > best.factor ? u : best), null);
    return `U:${largest?.unit ?? ''}`;
  }

  // ---- editing ----

  protected touch(): void {
    this.dirty.set(true);
    this.saveError.set('');
  }

  protected setText(field: 'documentNumber' | 'notes' | 'date', event: Event): void {
    this[field].set((event.target as HTMLInputElement).value);
    this.touch();
  }

  protected setSupplier(value: string): void {
    this.supplierId.set(value ? Number(value) : null);
    this.touch();
  }

  protected addLine(): void {
    if (this.lines().length >= MAX_LINES) return;
    this.lines.update((ls) => [...ls, this.#blankLine()]);
    this.touch();
  }

  protected removeLine(key: number): void {
    this.lines.update((ls) => ls.filter((l) => l.key !== key));
    this.touch();
  }

  protected async setItem(key: number, value: string): Promise<void> {
    const itemId = value ? Number(value) : null;
    const article = itemId ? (this.articleById().get(itemId) ?? null) : null;
    this.#patch(key, { itemId, choice: article ? this.#defaultChoice(article) : '' });
    if (itemId) await this.#loadPresentations([itemId]);
  }

  protected setField(key: number, field: 'choice' | 'quantity' | 'unitCost', value: string): void {
    this.#patch(key, { [field]: value });
  }

  #patch(key: number, change: Partial<LineDraft>): void {
    this.lines.update((ls) => ls.map((l) => (l.key === key ? { ...l, ...change } : l)));
    this.touch();
  }

  // ---- saving ----

  #body(): PurchaseBody {
    return {
      supplierId: this.supplierId() as number,
      date: this.date(),
      documentNumber: this.documentNumber().trim() || undefined,
      notes: this.notes().trim() || undefined,
      lines: this.views().map((v) => {
        const [kind, code] = v.draft.choice.split(':');
        return {
          inventoryItemId: v.article?.id as number,
          quantity: Number(parseQuantity(v.draft.quantity)),
          ...(kind === 'P' ? { presentationId: Number(code) } : { unit: code as InputUnit }),
          unitCost: parseCost(v.draft.unitCost) as number,
        };
      }),
    };
  }

  /** Saves the draft (creates it the first time). Errors keep everything the user typed. */
  protected async save(): Promise<boolean> {
    this.attempted.set(true);
    this.saveError.set('');
    if (this.invalid()) return false;
    this.saving.set(true);
    try {
      const current = this.purchase();
      const saved = current ? await this.#purchases.update(current.id, this.#body()) : await this.#purchases.create(this.#body());
      this.#toast.success(current ? 'Borrador guardado.' : 'Compra registrada como borrador.');
      if (current) {
        this.#fill(saved);
      } else {
        await this.#router.navigate(['/compras', saved.id], { replaceUrl: true });
      }
      return true;
    } catch (e) {
      this.saveError.set(problemOf(e)?.errors?.[0]?.message ?? problemMessage(e, 'No se pudo guardar la compra. Intenta de nuevo.'));
      return false;
    } finally {
      this.saving.set(false);
    }
  }

  // ---- reception and cancellation ----

  protected ask(action: 'receive' | 'cancel'): void {
    this.actionError.set('');
    this.confirming.set(action);
  }

  protected async confirm(): Promise<void> {
    const current = this.purchase();
    const action = this.confirming();
    if (!current || !action) return;
    this.acting.set(true);
    this.actionError.set('');
    try {
      const done = action === 'receive' ? await this.#purchases.receive(current.id) : await this.#purchases.cancel(current.id);
      this.confirming.set(null);
      this.#fill(done);
      this.#toast.success(action === 'receive' ? 'Compra recibida: el inventario quedó actualizado.' : 'Borrador cancelado.');
    } catch (e) {
      const code = (problemOf(e) as { code?: string } | null)?.code;
      if (code === 'ALREADY_RECEIVED' || code === 'ALREADY_CANCELLED' || code === 'PURCHASE_NOT_DRAFT' || code === 'PURCHASE_RECEIVED') {
        // Someone else (or a retry) already closed it: show its real state instead of leaving a stale screen.
        this.confirming.set(null);
        this.#toast.error(problemMessage(e));
        await this.load();
      } else {
        this.actionError.set(problemMessage(e, 'No se pudo completar la operación. Intenta de nuevo.'));
      }
    } finally {
      this.acting.set(false);
    }
  }

  protected closeConfirm(): void {
    if (!this.acting()) this.confirming.set(null);
  }

  /** What entered the inventory, read in the article's own unit ("5 kg"). */
  protected entered(line: { inventoryItemId: number; baseQuantity?: number | null }): string {
    const article = this.articleById().get(line.inventoryItemId);
    return line.baseQuantity == null ? '—' : article ? formatQuantity(line.baseQuantity, article) : String(line.baseQuantity);
  }
}
