import { Component, computed, inject, linkedSignal, resource, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatBusinessDateTime } from '../../shared/dates/business-date';
import { Pager } from '../../shared/pager/pager';
import { DEFAULT_PAGE_SIZE } from '../../shared/pager/paging';
import { detailRows, entityLabel } from './audit-detail';
import { AUDIT_KIND_LABELS, AuditKind, AuditPage as AuditPageData } from './corrections.model';
import { CorrectionsService } from './corrections.service';

const TABLET_QUERY = '(min-width: 768px)';

/** Audit trail of the corrections: who, when, what, why, and the data before and after (expandable). */
@Component({
  selector: 'app-audit-page',
  imports: [RouterLink, Pager],
  styleUrl: './audit-page.scss',
  template: `
    <div class="page-head">
      <div>
        <div class="eyebrow">Correcciones</div>
        <h1>Auditoría</h1>
        <p class="muted">Registro de las correcciones hechas por administradores. Las horas son de Colombia.</p>
      </div>
      <a class="btn" routerLink="/correcciones">Volver a Correcciones</a>
    </div>

    <section class="card filters" aria-label="Filtros de la auditoría">
      <div class="filters-toggle">
        <button
          type="button"
          class="btn"
          data-testid="audit-filters-toggle"
          aria-controls="audit-filters-body"
          [attr.aria-expanded]="filtersOpen()"
          (click)="filtersOpen.set(!filtersOpen())"
        >
          Filtros ({{ activeFilters() }} {{ activeFilters() === 1 ? 'activo' : 'activos' }})
        </button>
      </div>
      <form id="audit-filters-body" class="filters-body" [class.open]="filtersOpen()" novalidate (submit)="$event.preventDefault()">
        <div class="field">
          <label for="audit-kind">Tipo</label>
          <select id="audit-kind" data-testid="audit-kind" [value]="kind()" (change)="setKind($event)">
            <option value="">Todos</option>
            @for (k of kinds; track k.value) {
              <option [value]="k.value" [selected]="k.value === kind()">{{ k.label }}</option>
            }
          </select>
        </div>
        <div class="field">
          <label for="audit-from">Fecha desde</label>
          <input id="audit-from" type="date" data-testid="audit-from" [value]="from()" [max]="to() || null" (input)="setFrom($event)" />
        </div>
        <div class="field">
          <label for="audit-to">Fecha hasta</label>
          <input id="audit-to" type="date" data-testid="audit-to" [value]="to()" [min]="from() || null" (input)="setTo($event)" />
        </div>
        <div class="field">
          <label for="audit-user">Usuario</label>
          <select id="audit-user" data-testid="audit-user" [value]="user()" (change)="setUser($event)">
            <option value="">Todos</option>
            @for (u of users(); track u.id) {
              <option [value]="u.id" [selected]="'' + u.id === user()">{{ u.fullName }}</option>
            }
          </select>
        </div>
        @if (rangeInvalid()) {
          <p class="field-error" role="alert" data-testid="audit-range-error">La fecha &quot;desde&quot; no puede ser posterior a &quot;hasta&quot;.</p>
        }
        <div class="actions">
          <button type="button" class="btn" data-testid="audit-clear" [disabled]="activeFilters() === 0" (click)="clearFilters()">Limpiar filtros</button>
        </div>
      </form>
    </section>

    <section class="card" [attr.aria-busy]="audit.isLoading()">
      @if (audit.error()) {
        <div class="state">
          <p class="form-error" role="alert" data-testid="audit-error">No se pudo cargar la auditoría.</p>
          <button type="button" class="btn retry" data-testid="audit-retry" (click)="audit.reload()">Reintentar</button>
        </div>
      } @else if (!shown()) {
        @if (!rangeInvalid()) {
          <p class="muted state" data-testid="audit-loading">Cargando…</p>
        }
      } @else {
        @if (rows().length === 0) {
          <p class="muted state" data-testid="audit-empty">
            {{ activeFilters() > 0 ? 'No hay correcciones con estos filtros.' : 'No hay correcciones registradas.' }}
          </p>
        } @else {
          <div class="table-wrap">
            <table class="data-table">
              <caption class="sr-only">Correcciones registradas</caption>
              <thead>
                <tr><th scope="col">Fecha</th><th scope="col">Quién</th><th scope="col">Tipo</th><th scope="col">Entidad</th><th scope="col">Motivo</th><th scope="col"><span class="sr-only">Detalle</span></th></tr>
              </thead>
              <tbody>
                @for (e of rows(); track e.id) {
                  <tr data-testid="audit-row">
                    <td class="cell-name" data-testid="audit-at">{{ when(e.at) }}</td>
                    <td data-label="Quién">{{ e.actorName }}</td>
                    <td data-label="Tipo">{{ label(e.kind) }}</td>
                    <td data-label="Entidad">{{ entity(e.entityType, e.entityId) }}</td>
                    <td data-label="Motivo">{{ e.reason ?? '—' }}</td>
                    <td class="cell-actions">
                      <button
                        type="button"
                        class="btn small toggle-btn"
                        data-testid="audit-toggle"
                        [attr.aria-expanded]="expanded().has(e.id)"
                        [attr.aria-controls]="'audit-detail-' + e.id"
                        (click)="toggle(e.id)"
                      >{{ expanded().has(e.id) ? 'Ocultar' : 'Ver detalle' }}</button>
                    </td>
                  </tr>
                  @if (expanded().has(e.id)) {
                    <tr class="detail-row" data-testid="audit-detail">
                      <td colspan="6">
                        <div class="detail-panel" [id]="'audit-detail-' + e.id" role="region" [attr.aria-label]="'Detalle de la corrección ' + e.id">
                          <p class="reason" data-testid="audit-reason">
                            <span class="reason-label">Motivo</span>
                            <span class="reason-text">{{ e.reason ?? 'Sin motivo registrado' }}</span>
                          </p>
                          <dl class="meta">
                            <div><dt>Quién:</dt><dd>{{ e.actorName }}</dd></div>
                            <div><dt>Cuándo:</dt><dd>{{ when(e.at) }}</dd></div>
                            <div><dt>Qué:</dt><dd>{{ label(e.kind) }} · {{ entity(e.entityType, e.entityId) }}</dd></div>
                          </dl>
                          <div class="compare" role="table" aria-label="Antes y después de la corrección" data-testid="audit-compare">
                            <div class="compare-head" role="row">
                              <span role="columnheader">Dato</span>
                              <span role="columnheader">Antes</span>
                              <span role="columnheader">Después</span>
                            </div>
                            @for (r of detail(e.before, e.after); track r.label) {
                              <div class="compare-row" role="row" [class.changed]="r.changed" [class.kept]="r.kept" data-testid="audit-detail-row">
                                <span class="label" role="rowheader">{{ r.label }}</span>
                                <span class="before" role="cell" data-label="Antes">{{ r.before }}</span>
                                <span class="after" role="cell" data-label="Después">
                                  <span>{{ r.after }}</span>
                                  @if (r.changed) {
                                    <span class="changed-mark" data-testid="audit-changed">Cambió</span>
                                  }
                                </span>
                              </div>
                            } @empty {
                              <p class="muted" role="row">Sin detalle.</p>
                            }
                          </div>
                        </div>
                      </td>
                    </tr>
                  }
                }
              </tbody>
            </table>
          </div>
          <app-pager
            [total]="total()"
            [page]="page()"
            [size]="size()"
            [busy]="audit.isLoading()"
            (pageChange)="page.set($event)"
            (sizeChange)="size.set($event)"
          />
        }
      }
    </section>
  `,
})
export class AuditPage {
  readonly #service = inject(CorrectionsService);

  protected readonly kinds = (Object.keys(AUDIT_KIND_LABELS) as AuditKind[]).map((value) => ({ value, label: AUDIT_KIND_LABELS[value] }));
  protected readonly kind = signal<AuditKind | ''>('');
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly user = signal('');
  protected readonly expanded = signal<ReadonlySet<number>>(new Set());
  /** Collapsed by default on phones; from 768px the CSS always shows the filters. */
  protected readonly filtersOpen = signal(
    typeof matchMedia !== 'function' || matchMedia(TABLET_QUERY).matches,
  );

  protected readonly size = signal<number>(DEFAULT_PAGE_SIZE);
  protected readonly rangeInvalid = computed(() => !!this.from() && !!this.to() && this.from() > this.to());
  protected readonly activeFilters = computed(() => [this.kind(), this.from(), this.to(), this.user()].filter(Boolean).length);
  /** Changing any filter or the page size goes back to the first page. */
  protected readonly page = linkedSignal<unknown, number>({
    source: () => `${this.kind()}|${this.from()}|${this.to()}|${this.user()}|${this.size()}`,
    computation: () => 0,
  });

  /** One server page per request; no request while the date range is inverted. */
  protected readonly audit = resource({
    params: () =>
      this.rangeInvalid()
        ? undefined
        : { kind: this.kind(), from: this.from(), to: this.to(), user: this.user(), page: this.page(), size: this.size() },
    loader: ({ params }) =>
      this.#service.audit(params.page, params.size, {
        kind: params.kind,
        from: params.from,
        to: params.to,
        actorId: params.user ? Number(params.user) : null,
      }),
  });
  /** Keeps the previous page on screen while the next one loads, so the list does not flash. */
  protected readonly shown = linkedSignal<AuditPageData | undefined, AuditPageData | undefined>({
    source: () => (this.audit.hasValue() ? this.audit.value() : undefined),
    computation: (next, previous) => next ?? previous?.value,
  });
  protected readonly rows = computed(() => this.shown()?.content ?? []);
  protected readonly total = computed(() => this.shown()?.totalElements ?? 0);

  readonly #usersResource = resource({ loader: () => this.#service.users().catch(() => []) });
  protected readonly users = computed(() =>
    [...(this.#usersResource.hasValue() ? this.#usersResource.value() : [])].sort((a, b) => a.fullName.localeCompare(b.fullName, 'es')),
  );

  protected when(at: string): string {
    return formatBusinessDateTime(at);
  }

  protected label(kind: AuditKind): string {
    return AUDIT_KIND_LABELS[kind] ?? kind;
  }

  protected entity(type: string, id: number | null): string {
    return entityLabel(type, id);
  }

  protected detail(before: unknown, after: unknown) {
    return detailRows(before, after);
  }

  protected setKind(event: Event): void {
    this.kind.set((event.target as HTMLSelectElement).value as AuditKind | '');
  }

  protected setFrom(event: Event): void {
    this.from.set((event.target as HTMLInputElement).value);
  }

  protected setTo(event: Event): void {
    this.to.set((event.target as HTMLInputElement).value);
  }

  protected setUser(event: Event): void {
    this.user.set((event.target as HTMLSelectElement).value);
  }

  protected clearFilters(): void {
    this.kind.set('');
    this.from.set('');
    this.to.set('');
    this.user.set('');
  }

  protected toggle(id: number): void {
    this.expanded.update((set) => {
      const next = new Set(set);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }
}
