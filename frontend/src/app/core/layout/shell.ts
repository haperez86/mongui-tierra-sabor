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
import { BrandLogo } from '../../shared/brand/brand-logo';
import { Icon } from '../../shared/icons/icon';
import { lockScroll } from '../../shared/scroll-lock';
import { AuthService } from '../auth/auth.service';
import { ROLE_LABELS } from '../auth/role';
import { DESKTOP_QUERY } from './breakpoints';
import { navItemsFor, navLabel } from './nav-items';

/**
 * App shell. Below 1024px: top bar with a hamburger and an off-canvas drawer (backdrop, focus trap, Escape,
 * `aria-expanded`, body scroll lock). From 1024px: persistent sidebar. One nav list feeds both, so every
 * destination is reachable at every size.
 */
@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon, BrandLogo, CdkTrapFocus],
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
  host: { '(document:keydown.escape)': 'onEscape()' },
})
export class Shell {
  readonly #router = inject(Router);
  readonly #auth = inject(AuthService);
  readonly #injector = inject(Injector);

  protected readonly user = this.#auth.user;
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
  protected readonly menuBtn = viewChild<ElementRef<HTMLButtonElement>>('menuBtn');
  protected readonly closeBtn = viewChild<ElementRef<HTMLButtonElement>>('closeBtn');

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

    // Navigating closes the drawer.
    this.#router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => this.drawerOpen.set(false));

    // Growing past the desktop breakpoint (rotation, resize) turns the drawer into the sidebar: drop its state.
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const query = window.matchMedia(DESKTOP_QUERY);
      const onChange = (event: MediaQueryListEvent) => event.matches && this.drawerOpen.set(false);
      query.addEventListener('change', onChange);
      inject(DestroyRef).onDestroy(() => query.removeEventListener('change', onChange));
    }
  }

  protected toggleDrawer(): void {
    if (this.drawerOpen()) {
      this.closeDrawer();
      return;
    }
    this.drawerOpen.set(true);
    // Move focus into the drawer once it is rendered visible.
    afterNextRender(() => this.closeBtn()?.nativeElement.focus(), { injector: this.#injector });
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
    this.#auth.logout();
    this.drawerOpen.set(false);
    void this.#router.navigateByUrl('/login');
  }
}
