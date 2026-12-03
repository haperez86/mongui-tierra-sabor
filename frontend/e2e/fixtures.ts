import { Page, TestInfo, expect, test as base } from '@playwright/test';

export type Role = 'ADMIN' | 'CASHIER' | 'WAITER' | 'KITCHEN';

export const DESKTOP_MIN_WIDTH = 1024;
export const MIN_TARGET = 44;

const SESSION_KEY = 'mongui.session';

export interface ApiUser {
  id: number;
  username: string;
  fullName: string;
  role: Role;
  active: boolean;
}

/** Fake data only; includes long values to prove that text wraps instead of overflowing at 360 px. */
export const USERS: ApiUser[] = [
  { id: 1, username: 'admin', fullName: 'Administrador demo', role: 'ADMIN', active: true },
  { id: 2, username: 'maria.fernanda.rodriguez.2024', fullName: 'María Fernanda Rodríguez de la Hoz Villamizar', role: 'WAITER', active: true },
  { id: 3, username: 'carlos_c', fullName: 'Carlos Cajero', role: 'CASHIER', active: true },
  { id: 4, username: 'cocina.uno', fullName: 'Equipo de Cocina Principal', role: 'KITCHEN', active: false },
];

export const ROLE_LABEL: Record<Role, string> = {
  ADMIN: 'Administrador',
  CASHIER: 'Cajero',
  WAITER: 'Mesero',
  KITCHEN: 'Cocina',
};

/** A session that looks like the backend's login response. The token is a placeholder, never a real secret. */
export function fakeSession(role: Role) {
  return {
    token: 'fake-jwt-for-e2e',
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    user: { id: 1, fullName: role === 'ADMIN' ? 'Administrador demo' : 'Usuario de prueba', role },
  };
}

/** Starts the page signed in as `role` (session stored before the app boots). */
export async function signInAs(page: Page, role: Role): Promise<void> {
  const session = fakeSession(role);
  await page.addInitScript(
    ([key, value]) => localStorage.setItem(key, value),
    [SESSION_KEY, JSON.stringify(session)] as const,
  );
}

/** Mocks every /api/v1 call. No backend is needed. */
export async function mockApi(page: Page, role: Role = 'ADMIN'): Promise<void> {
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const method = request.method();
    const json = (status: number, body: unknown) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

    if (path.endsWith('/auth/login') && method === 'POST') {
      return json(200, fakeSession(role));
    }
    if (path.endsWith('/users') && method === 'GET') {
      return json(200, USERS);
    }
    if (path.endsWith('/users') && method === 'POST') {
      const body = request.postDataJSON();
      return json(201, { id: 99, username: String(body.username).toLowerCase(), fullName: body.name, role: body.role, active: true });
    }
    return json(404, { status: 404, detail: 'No mock for ' + path });
  });
}

/** True when the shell shows the persistent sidebar (>= 1024 px) instead of the drawer. */
export function isDesktop(page: Page): boolean {
  return (page.viewportSize()?.width ?? 0) >= DESKTOP_MIN_WIDTH;
}

/** (a) No horizontal overflow: the spec's scrollWidth check plus a probe that does not trust `overflow-x: clip`. */
export async function expectNoHorizontalOverflow(page: Page, label: string): Promise<void> {
  const result = await page.evaluate(() => {
    const doc = document.documentElement;
    const width = window.innerWidth;
    const offenders: string[] = [];
    const clips = (el: Element) => {
      const style = getComputedStyle(el);
      return style.overflowX !== 'visible';
    };
    for (const el of Array.from(document.body.querySelectorAll('*'))) {
      if (!el.checkVisibility({ visibilityProperty: true, contentVisibilityAuto: true })) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (rect.right <= width + 1 && rect.left >= -1) continue;
      let clipped = false;
      for (let parent = el.parentElement; parent && parent !== document.body && parent !== doc; parent = parent.parentElement) {
        const parentRect = parent.getBoundingClientRect();
        if (clips(parent) && parentRect.right <= width + 1 && parentRect.left >= -1) {
          clipped = true;
          break;
        }
      }
      if (!clipped) {
        offenders.push(`${el.tagName.toLowerCase()}.${(el.getAttribute('class') ?? '').split(' ')[0]} [${Math.round(rect.left)}..${Math.round(rect.right)}] "${(el.textContent ?? '').trim().slice(0, 30)}"`);
      }
    }
    return { scrollWidth: doc.scrollWidth, clientWidth: doc.clientWidth, offenders: offenders.slice(0, 10) };
  });
  expect(result.scrollWidth, `${label}: documentElement.scrollWidth`).toBeLessThanOrEqual(result.clientWidth);
  expect(result.offenders, `${label}: elements poking out of the viewport`).toEqual([]);
}

/** (d) Every visible button, link, input, select and textarea is at least 44 px in its smaller dimension. */
export async function expectTouchTargets(page: Page, label: string): Promise<void> {
  const offenders = await page.evaluate((min) => {
    const selector = 'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"]';
    const found: string[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(selector))) {
      if (!el.checkVisibility({ visibilityProperty: true })) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const smaller = Math.min(rect.width, rect.height);
      if (smaller < min - 0.5) {
        const name = el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 30) ?? el.id;
        found.push(`${el.tagName.toLowerCase()} "${name}" ${rect.width.toFixed(1)}x${rect.height.toFixed(1)}`);
      }
    }
    return found;
  }, MIN_TARGET);
  expect(offenders, `${label}: targets smaller than ${MIN_TARGET}px`).toEqual([]);
}

/** (f) Full-page screenshot (viewport-only for fixed overlays such as dialogs and the drawer) into test-results/screens/<project>-<name>.png. */
export async function snap(page: Page, testInfo: TestInfo, name: string, fullPage = true): Promise<void> {
  await page.screenshot({ path: `test-results/screens/${testInfo.project.name}-${name}.png`, fullPage });
}

export const test = base;
export { expect };
