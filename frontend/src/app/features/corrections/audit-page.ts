import { Component, computed, inject, resource, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { businessToday, formatBusinessDateTime } from '../../shared/dates/business-date';
import { Pager } from '../../shared/pager/pager';
import { createPaging } from '../../shared/pager/paging';
import { detailRows, entityLabel } from './audit-detail';
import { AUDIT_KIND_LABELS, AuditEntry, AuditKind } from './corrections.model';
import { CorrectionsService } from './corrections.service';

/** The backend only filters by kind, so the date and user filters run here over what was loaded. */
const LOAD_SIZE = 100;
const MAX_LOAD_PAGES = 10;
const TABLET_QUERY = '(min-width: 768px)';

interface LoadedAudit {
  readonly entries: readonly AuditEntry[];
  readonly total: number;
}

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
            @for (u of users(); track u) {
              <option [value]="u" [selected]="u === user()">{{ u }}</option>
            }
          </select>
        </div>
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
      } @else if (audit.isLoading()) {
        <p class="muted state" data-testid="audit-loading">Cargando…</p>
      } @else {
        @if (truncated()) {
          <p class="muted note" data-testid="audit-note">Mostrando las {{ loaded().length }} correcciones más recientes.</p>
        }
        @if (filtered().length === 0) {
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
                @for (e of paging.slice(); track e.id) {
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
            [total]="paging.total()"
            [page]="paging.page()"
            [size]="paging.size()"
            (pageChange)="paging.setPage($event)"
            (sizeChange)="paging.setSize($event)"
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

  protected readonly audit = resource<LoadedAudit, AuditKind | ''>({
    params: () => this.kind(),
    loader: async ({ params }) => {
      const entries: AuditEntry[] = [];
      let total = 0;
      for (let page = 0; page < MAX_LOAD_PAGES; page++) {
        const result = await this.#service.audit(page, LOAD_SIZE, params);
        entries.push(...result.content);
        total = result.totalElements;
        if (entries.length >= total || result.content.length === 0) break;
      }
      return { entries, total };
    },
  });

  protected readonly loaded = computed(() => (this.audit.hasValue() ? this.audit.value().entries : []));
  protected readonly truncated = computed(() => this.audit.hasValue() && this.audit.value().total > this.loaded().length);
  protected readonly users = computed(() => [...new Set(this.loaded().map((e) => e.actorName))].sort((a, b) => a.localeCompare(b, 'es')));
  protected readonly activeFilters = computed(() => [this.kind(), this.from(), this.to(), this.user()].filter(Boolean).length);

  protected readonly filtered = computed(() => {
    const from = this.from();
    const to = this.to();
    const user = this.user();
    return this.loaded().filter((e) => {
      if (user && e.actorName !== user) return false;
      if (!from && !to) return true;
      // Business days are Bogota calendar days: compare 'YYYY-MM-DD' strings, both ends inclusive.
      const day = businessToday(new Date(e.at));
      return (!from || day >= from) && (!to || day <= to);
    });
  });

  protected readonly paging = createPaging(() => this.filtered(), () => `${this.kind()}|${this.from()}|${this.to()}|${this.user()}`);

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
