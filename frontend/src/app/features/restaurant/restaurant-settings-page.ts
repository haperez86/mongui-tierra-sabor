import { Component, ElementRef, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { problemMessage, problemOf } from '../../core/http/problem';
import { PaymentReceipt } from '../payments/payments.model';
import { PaymentReceiptTicket, ReceiptIdentity } from '../payments/payment-receipt';
import { RestaurantIdentity } from './restaurant-identity';
import {
  ADDRESS_MAX, DEFAULT_RESTAURANT_NAME, EMAIL_MAX, FOOTER_MAX, NAME_MAX, PHONE_MAX, ProfileForm, RestaurantProfile,
  logoProblem, validateProfile,
} from './restaurant.model';
import { RestaurantService } from './restaurant.service';

const WHEN = new Intl.DateTimeFormat('es-CO', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Bogota' });

/** Example data so the preview shows every part of the receipt (it is never sent or stored). */
const SAMPLE_RECEIPT: PaymentReceipt = {
  paymentId: 0,
  ticketNumber: 123,
  tableNumber: 4,
  total: 39500,
  paidAt: '2026-12-07T19:30:00Z',
  lines: [{ method: 'CASH', methodName: 'Efectivo', amount: 39500, cashReceivedAmount: 50000, cashChange: 10500 }],
};

/** "Configuración del restaurante" (admin): identity, contact, logo and the receipt message, with a live receipt preview. */
@Component({
  selector: 'app-restaurant-settings-page',
  imports: [PaymentReceiptTicket],
  templateUrl: './restaurant-settings-page.html',
  styleUrl: './restaurant-settings-page.scss',
})
export class RestaurantSettingsPage implements OnInit {
  readonly #api = inject(RestaurantService);
  readonly #identity = inject(RestaurantIdentity);
  private readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');

  protected readonly loading = signal(true);
  protected readonly loadError = signal('');
  protected readonly profile = signal<RestaurantProfile | null>(null);

  protected readonly name = signal('');
  protected readonly address = signal('');
  protected readonly phone = signal('');
  protected readonly email = signal('');
  protected readonly footer = signal('');
  /** Errors are shown after the first attempt to save, so a pristine form is not covered in red. */
  protected readonly attempted = signal(false);
  protected readonly saving = signal(false);
  protected readonly saveError = signal('');
  protected readonly savedMessage = signal('');

  protected readonly pendingFile = signal<File | null>(null);
  protected readonly pendingUrl = signal<string | null>(null);
  protected readonly logoError = signal('');
  protected readonly uploading = signal(false);
  protected readonly confirmingDelete = signal(false);
  protected readonly deleting = signal(false);

  protected readonly limits = { name: NAME_MAX, address: ADDRESS_MAX, phone: PHONE_MAX, email: EMAIL_MAX, footer: FOOTER_MAX };
  protected readonly sample = SAMPLE_RECEIPT;

  protected readonly form = computed<ProfileForm>(() => ({
    name: this.name(), address: this.address(), phone: this.phone(), email: this.email(), receiptFooter: this.footer(),
  }));
  protected readonly errors = computed(() => validateProfile(this.form()));
  protected readonly invalid = computed(() => Object.keys(this.errors()).length > 0);
  protected readonly dirty = computed(() => {
    const p = this.profile();
    if (!p) return false;
    const f = this.form();
    const norm = (v: string | undefined) => (v ?? '').trim();
    return norm(f.name) !== norm(p.name) || norm(f.address) !== norm(p.address) || norm(f.phone) !== norm(p.phone)
      || norm(f.email) !== norm(p.email) || norm(f.receiptFooter) !== norm(p.receiptFooter);
  });
  protected readonly savedLogoUrl = this.#identity.logoUrl;
  protected readonly hasLogo = computed(() => this.profile()?.hasLogo ?? false);
  /** The logo the preview shows: the chosen file first, else the saved one. */
  protected readonly previewLogo = computed(() => this.pendingUrl() ?? (this.hasLogo() ? this.savedLogoUrl() : null));
  protected readonly previewIdentity = computed<ReceiptIdentity>(() => ({
    name: this.name().trim() || DEFAULT_RESTAURANT_NAME,
    address: this.address().trim() || undefined,
    phone: this.phone().trim() || undefined,
    footer: this.footer().trim() || undefined,
    logoUrl: this.previewLogo(),
  }));
  protected readonly updatedInfo = computed(() => {
    const p = this.profile();
    if (!p) return '';
    return `Última actualización: ${WHEN.format(new Date(p.updatedAt))}${p.updatedBy ? ' por ' + p.updatedBy : ''}`;
  });

  ngOnInit(): void {
    this.#identity.ensureLoaded();
    void this.load();
  }

  protected onInput(field: 'name' | 'address' | 'phone' | 'email' | 'footer', event: Event): void {
    this[field].set((event.target as HTMLInputElement | HTMLTextAreaElement).value);
    this.savedMessage.set('');
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set('');
    try {
      this.#apply(await this.#api.profile());
    } catch (e) {
      this.loadError.set(problemMessage(e, 'No se pudo cargar la configuración del restaurante.'));
    } finally {
      this.loading.set(false);
    }
  }

  #apply(p: RestaurantProfile): void {
    this.profile.set(p);
    this.name.set(p.name);
    this.address.set(p.address ?? '');
    this.phone.set(p.phone ?? '');
    this.email.set(p.email ?? '');
    this.footer.set(p.receiptFooter ?? '');
  }

  /** On failure the form keeps exactly what was typed. */
  protected async save(): Promise<void> {
    this.attempted.set(true);
    this.saveError.set('');
    this.savedMessage.set('');
    if (this.invalid() || this.saving()) return;
    this.saving.set(true);
    try {
      const saved = await this.#api.save(this.form());
      this.#apply(saved);
      this.attempted.set(false);
      this.savedMessage.set('Cambios guardados. Los comprobantes ya usan esta información.');
      void this.#identity.refresh();
    } catch (e) {
      this.saveError.set(problemOf(e)?.errors?.[0]?.message ?? problemMessage(e, 'No se pudieron guardar los cambios.'));
    } finally {
      this.saving.set(false);
    }
  }

  // ---- logo
  protected chooseLogo(): void {
    this.fileInput()?.nativeElement.click();
  }

  protected onFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.item(0) ?? null;
    input.value = '';
    if (!file) return;
    this.logoError.set('');
    this.confirmingDelete.set(false);
    const problem = logoProblem(file);
    if (problem) {
      this.logoError.set(problem);
      return;
    }
    this.#clearPending();
    this.pendingFile.set(file);
    this.pendingUrl.set(URL.createObjectURL(file));
  }

  protected cancelLogo(): void {
    this.logoError.set('');
    this.#clearPending();
  }

  /** The chosen file stays selected if the upload fails, so the user can retry without choosing it again. */
  protected async uploadLogo(): Promise<void> {
    const file = this.pendingFile();
    if (!file || this.uploading()) return;
    this.uploading.set(true);
    this.logoError.set('');
    try {
      const saved = await this.#api.uploadLogo(file);
      this.profile.update((p) => (p ? { ...p, hasLogo: saved.hasLogo, logoVersion: saved.logoVersion, updatedAt: saved.updatedAt, updatedBy: saved.updatedBy } : saved));
      this.#clearPending();
      this.savedMessage.set('Logo actualizado.');
      await this.#identity.refresh();
    } catch (e) {
      this.logoError.set(problemMessage(e, 'No se pudo subir el logo.'));
    } finally {
      this.uploading.set(false);
    }
  }

  protected askDelete(): void {
    this.confirmingDelete.set(true);
    this.logoError.set('');
  }

  protected cancelDelete(): void {
    this.confirmingDelete.set(false);
  }

  protected async deleteLogo(): Promise<void> {
    if (this.deleting()) return;
    this.deleting.set(true);
    this.logoError.set('');
    try {
      const saved = await this.#api.deleteLogo();
      this.profile.update((p) => (p ? { ...p, hasLogo: false, logoVersion: undefined, updatedAt: saved.updatedAt, updatedBy: saved.updatedBy } : saved));
      this.confirmingDelete.set(false);
      this.savedMessage.set('Logo eliminado.');
      await this.#identity.refresh();
    } catch (e) {
      this.logoError.set(problemMessage(e, 'No se pudo eliminar el logo.'));
    } finally {
      this.deleting.set(false);
    }
  }

  #clearPending(): void {
    const url = this.pendingUrl();
    if (url) URL.revokeObjectURL(url);
    this.pendingUrl.set(null);
    this.pendingFile.set(null);
  }
}
