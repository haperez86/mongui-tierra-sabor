import { DatePipe, JsonPipe } from '@angular/common';
import { Component, computed, inject, resource, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AUDIT_KIND_LABELS, AuditKind } from './corrections.model';
import { CorrectionsService } from './corrections.service';

const PAGE_SIZE = 20;

/** Audit trail of the corrections: who, when, what, why, and the data before and after (expandable). */
@Component({
  selector: 'app-audit-page',
  imports: [RouterLink, DatePipe, JsonPipe],
  template: `
    <div class="page-head">
      <div>
        <div class="eyebrow">Correcciones</div>
        <h1>Auditoría</h1>
        <p class="muted">Registro de las correcciones hechas por administradores.</p>
      </div>
      <a class="btn" routerLink="/correcciones">Volver a Correcciones</a>
    </div>

    <section class="card">
      <div class="field">
        <label for="audit-kind">Tipo</label>
        <select id="audit-kind" data-testid="audit-kind" [value]="kind()" (change)="setKind($event)">
          <option value="">Todos</option>
          @for (k of kinds; track k.value) {
            <option [value]="k.value">{{ k.label }}</option>
          }
        </select>
      </div>

      @if (audit.error()) {
        <p class="form-error" role="alert" data-testid="audit-error">No se pudo cargar la auditoría.</p>
      }
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr><th>Fecha</th><th>Quién</th><th>Tipo</th><th>Entidad</th><th>Motivo</th><th>Detalle</th></tr>
          </thead>
          <tbody>
            @for (e of rows(); track e.id) {
              <tr data-testid="audit-row">
                <td>{{ e.at | date: 'short' }}</td>
                <td>{{ e.actorName }}</td>
                <td>{{ label(e.kind) }}</td>
                <td>{{ e.entityType }} @if (e.entityId !== null) {#{{ e.entityId }}}</td>
                <td>{{ e.reason ?? '—' }}</td>
                <td><button type="button" class="btn small" data-testid="audit-toggle" (click)="toggle(e.id)">{{ expanded().has(e.id) ? 'Ocultar' : 'Ver' }}</button></td>
              </tr>
              @if (expanded().has(e.id)) {
                <tr data-testid="audit-detail">
                  <td colspan="6">
                    <div><strong>Antes</strong><pre data-testid="audit-before">{{ e.before | json }}</pre></div>
                    <div><strong>Después</strong><pre data-testid="audit-after">{{ e.after | json }}</pre></div>
                  </td>
                </tr>
              }
            } @empty {
              <tr><td colspan="6" class="muted" data-testid="audit-empty">Sin registros.</td></tr>
            }
          </tbody>
        </table>
      </div>

      <div class="pager">
        <button type="button" class="btn" data-testid="audit-prev" [disabled]="page() === 0" (click)="page.set(page() - 1)">Anterior</button>
        <span data-testid="audit-page">Página {{ page() + 1 }} de {{ pages() }}</span>
        <button type="button" class="btn" data-testid="audit-next" [disabled]="page() + 1 >= pages()" (click)="page.set(page() + 1)">Siguiente</button>
      </div>
    </section>
  `,
})
export class AuditPage {
  readonly #service = inject(CorrectionsService);

  protected readonly kinds = (Object.keys(AUDIT_KIND_LABELS) as AuditKind[]).map((value) => ({ value, label: AUDIT_KIND_LABELS[value] }));
  protected readonly kind = signal<AuditKind | ''>('');
  protected readonly page = signal(0);
  protected readonly expanded = signal<ReadonlySet<number>>(new Set());

  protected readonly audit = resource({
    params: () => ({ page: this.page(), kind: this.kind() }),
    loader: ({ params }) => this.#service.audit(params.page, PAGE_SIZE, params.kind),
  });
  protected readonly rows = computed(() => (this.audit.hasValue() ? this.audit.value().content : []));
  protected readonly pages = computed(() =>
    this.audit.hasValue() ? Math.max(1, Math.ceil(this.audit.value().totalElements / PAGE_SIZE)) : 1,
  );

  protected label(kind: AuditKind): string {
    return AUDIT_KIND_LABELS[kind] ?? kind;
  }

  protected setKind(event: Event): void {
    this.kind.set((event.target as HTMLSelectElement).value as AuditKind | '');
    this.page.set(0);
  }

  protected toggle(id: number): void {
    this.expanded.update((set) => {
      const next = new Set(set);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }
}
