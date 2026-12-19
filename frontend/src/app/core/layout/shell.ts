import { CdkTrapFocus } from '@angular/cdk/a11y';
import {
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { AlertBanner } from '../alerts/alert-banner';
import { AlertsService } from '../alerts/alerts.service';
import { RealtimeService } from '../realtime/realtime.service';
import { ToastService } from '../notifications/toast.service';
import { TablesService } from '../../features/tables/tables.service';
import { BrandLogo } from '../../shared/brand/brand-logo';
import { Icon } from '../../shared/icons/icon';
import { lockScroll } from '../../shared/scroll-lock';
import { AuthService } from '../auth/auth.service';
import { ROLE_LABELS } from '../auth/role';
import { DESKTOP_QUERY } from './breakpoints';
import { bottomBarFor, groupNavItems, isNavActive, navItemsFor, navLabel } from './nav-items';

const COLLAPSE_KEY = 'mongui.sidebar';
/** Persistent sidebar starts as an icon rail below this width (tablet landscape) unless the user chose otherwise. */
const WIDE_SIDEBAR_MIN_WIDTH = 1280;

function initialCollapsed(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    const stored = window.localStorage.getItem(COLLAPSE_KEY);
    if (stored === 'collapsed' || stored === 'expanded') {
      return stored === 'collapsed';
    }
  } catch {
    // Storage may be blocked; fall back to the width rule.
  }
  return window.innerWidth < WIDE_SIDEBAR_MIN_WIDTH;
}

/**
 * App shell. Below 1024px: top bar with a hamburger and an off-canvas drawer (backdrop, focus trap, Escape,
 * `aria-expanded`, body scroll lock). While the drawer is open the same hamburger button stays above it as the close (X)
 * button. From 1024px: persistent sidebar that can be collapsed to an icon rail
 * (remembered per browser; collapsed by default below 1280px). One nav list feeds both, so every destination is
 * reachable at every size.
 */
@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon, BrandLogo, CdkTrapFocus, AlertBanner],
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
  host: { '(document:keydown.escape)': 'onEscape()' },
})
export class Shell {
  readonly #router = inject(Router);
  readonly #auth = inject(AuthService);
  readonly #alerts = inject(AlertsService);
  readonly #realtime = inject(RealtimeService);
  readonly #tables = inject(TablesService);
  readonly #toast = inject(ToastService);
  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly readyCount = this.#alerts.readyCount;

  protected readonly user = this.#auth.user;
  /** Only waiters receive the real-time "order ready" alerts, so only they get the alert banner and its sound controls. */
  protected readonly isWaiter = computed(() => this.#auth.role() === 'WAITER');
  protected readonly roleLabel = computed(() => ROLE_LABELS[this.#auth.role() ?? 'ADMIN']);
  protected readonly initials = computed(() =>
    (this.user()?.fullName ?? '')
      .split(/\s+/)
      .filter((w) => w.length > 0)
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join(''),
  );
  protected readonly items = computed(() =>
    navItemsFor(this.#auth.role()).map((item) => ({ ...item, label: navLabel(item, this.#auth.role()) })),
  );
  /** Phone bar: the role's main entries; what does not fit goes to the "Más" panel (nothing is dropped). */
  protected readonly bottom = computed(() => bottomBarFor(this.items(), this.#auth.role()));
  /** Sections of the drawer and the sidebar; titles only make sense when the role has more than one. */
  protected readonly groups = computed(() => groupNavItems(this.items(), this.#auth.role()));
  /** "Más" (opens the drawer) is the active tab when the current page is one of the entries it holds. */
  protected readonly moreActive = computed(() => this.bottom().more.some((i) => isNavActive(i, this.#url())));
  protected readonly isActive = (item: { path: string; exact?: boolean }) => isNavActive(item, this.#url());

  /** The drawer only exists below the desktop breakpoint; `true` means it is open. */
  readonly drawerOpen = signal(false);
  /** Desktop sidebar collapsed to icons. Only has an effect from the desktop breakpoint. */
  readonly collapsed = signal(initialCollapsed());
  readonly #desktop = signal(typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(DESKTOP_QUERY).matches);
  protected readonly logoSize = computed(() => (this.#desktop() ? (this.collapsed() ? 44 : 56) : 48));
  protected readonly menuBtn = viewChild<ElementRef<HTMLButtonElement>>('menuBtn');

  readonly #url = toSignal(
    this.#router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.#router.url },
  );

  protected readonly title = computed(() => {
    const segment = this.#url().split(/[/?#]/).find((s) => s.length > 0) ?? '';
    return this.items().find((i) => i.path === segment)?.label ?? 'Monguí';
  });

  constructor() {
    // Waiters get the real-time alerts while the shell is open; any other role never opens the stream.
    effect(() => {
      if (this.#auth.role() === 'WAITER' && this.#auth.user()) {
        this.#alerts.start();
      } else {
        this.#alerts.stop();
      }
    });
    inject(DestroyRef).onDestroy(() => this.#alerts.stop());
    // Administrator and cashier follow the table events on their own channel (the waiter's rides on the alerts one).
    effect(() => {
      const role = this.#auth.role();
      if ((role === 'ADMIN' || role === 'CASHIER') && this.#auth.user()) {
        this.#realtime.start();
      } else {
        this.#realtime.stop();
      }
    });
    inject(DestroyRef).onDestroy(() => this.#realtime.stop());
    // The waiter the released table was linked to loses it: the identified table (and its pass) is forgotten.
    effect(() => {
      const last = this.#realtime.released();
      if (!last || last.event.waiterId !== this.#auth.user()?.id) {
        return;
      }
      untracked(() => {
        if (this.#tables.current()?.table.id === last.event.tableId) {
          this.#tables.clearCurrent();
        }
        this.#toast.info(`La mesa ${last.event.table} fue liberada.`);
      });
    });

    // Scroll lock follows the drawer; released if the shell is destroyed while open.
    let release: (() => void) | null = null;
    effect(() => {
      if (this.drawerOpen()) {
        release ??= lockScroll();
        // Bring the current page into view in the long list once the drawer is on screen.
        setTimeout(() => this.#host.nativeElement.querySelector('.nav a.active')?.scrollIntoView?.({ block: 'center' }));
      } else {
        release?.();
        release = null;
      }
    });
    inject(DestroyRef).onDestroy(() => release?.());

    // Navigating closes the drawer. Choosing the page already open does not navigate, so the links also close it on click.
    this.#router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => {
      this.drawerOpen.set(false);
    });

    // Growing past the desktop breakpoint (rotation, resize) turns the drawer into the sidebar: drop its state.
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const query = window.matchMedia(DESKTOP_QUERY);
      const onChange = (event: MediaQueryListEvent) => {
        this.#desktop.set(event.matches);
        if (event.matches) {
          this.drawerOpen.set(false);
        }
      };
      query.addEventListener('change', onChange);
      inject(DestroyRef).onDestroy(() => query.removeEventListener('change', onChange));
    }
  }

  protected toggleDrawer(): void {
    if (this.drawerOpen()) {
      this.closeDrawer();
      return;
    }
    // The hamburger is the same control and stays focused: it turns into the close button above the drawer.
    this.drawerOpen.set(true);
  }

  protected toggleCollapsed(): void {
    this.collapsed.update((value) => !value);
    try {
      window.localStorage.setItem(COLLAPSE_KEY, this.collapsed() ? 'collapsed' : 'expanded');
    } catch {
      // Not persisted; the choice still applies for this visit.
    }
  }

  protected closeDrawer(restoreFocus = false): void {
    this.drawerOpen.set(false);
    if (restoreFocus) {
      this.menuBtn()?.nativeElement.focus();
    }
  }

  /** Escape closes the drawer and returns focus to the hamburger. */
  protected onEscape(): void {
    if (this.drawerOpen()) {
      this.closeDrawer(true);
    }
  }

  protected logout(): void {
    this.#alerts.stop();
    this.#auth.logout();
    this.drawerOpen.set(false);
    void this.#router.navigateByUrl('/login');
  }
}
