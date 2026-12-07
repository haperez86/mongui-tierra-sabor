import { CdkTrapFocus } from '@angular/cdk/a11y';
import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { AlertBanner } from '../alerts/alert-banner';
import { AlertsService } from '../alerts/alerts.service';
import { BrandLogo } from '../../shared/brand/brand-logo';
import { Icon } from '../../shared/icons/icon';
import { lockScroll } from '../../shared/scroll-lock';
import { AuthService } from '../auth/auth.service';
import { ROLE_LABELS } from '../auth/role';
import { DESKTOP_QUERY } from './breakpoints';
import { navItemsFor, navLabel } from './nav-items';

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
  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly #injector = inject(Injector);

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

  /** The drawer only exists below the desktop breakpoint; `true` means it is open. */
  readonly drawerOpen = signal(false);
  /** Desktop sidebar collapsed to icons. Only has an effect from the desktop breakpoint. */
  readonly collapsed = signal(initialCollapsed());
  readonly #desktop = signal(typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(DESKTOP_QUERY).matches);
  protected readonly logoSize = computed(() => (this.#desktop() ? (this.collapsed() ? 44 : 96) : 40));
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

    // Scroll lock follows the drawer; released if the shell is destroyed while open.
    let release: (() => void) | null = null;
    effect(() => {
      if (this.drawerOpen()) {
        release ??= lockScroll();
      } else {
        release?.();
        release = null;
      }
    });
    inject(DestroyRef).onDestroy(() => release?.());

    // Navigating closes the drawer. Choosing the page already open does not navigate, so the links also close it on click.
    this.#router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => this.drawerOpen.set(false));

    // The bottom bar scrolls sideways when a role has many sections (the administrator has ten): keep the active tab in view.
    effect(() => {
      this.#url();
      this.items();
      // RouterLinkActive sets the `active` class in a microtask after navigation: wait one frame for it.
      afterNextRender({ write: () => requestAnimationFrame(() => this.revealActiveTab()) }, { injector: this.#injector });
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

  /** Centers the active tab of the bottom bar horizontally (no-op when the bar fits or is hidden). */
  private revealActiveTab(): void {
    const nav = this.#host.nativeElement.querySelector<HTMLElement>('[data-testid="bottom-nav"]');
    const tab = nav?.querySelector<HTMLElement>('a.active');
    if (!nav || !tab || nav.scrollWidth <= nav.clientWidth) {
      return;
    }
    const target = tab.offsetLeft - (nav.clientWidth - tab.offsetWidth) / 2;
    const reduceMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    nav.scrollTo({ left: Math.max(0, target), behavior: reduceMotion ? 'auto' : 'smooth' });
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
