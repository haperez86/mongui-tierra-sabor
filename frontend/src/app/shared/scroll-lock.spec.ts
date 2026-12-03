import { lockScroll } from './scroll-lock';

describe('lockScroll', () => {
  afterEach(() => document.body.classList.remove('scroll-locked'));

  it('locks the body and unlocks it when the last holder releases', () => {
    const first = lockScroll();
    const second = lockScroll();
    expect(document.body.classList.contains('scroll-locked')).toBe(true);

    first();
    expect(document.body.classList.contains('scroll-locked')).toBe(true);
    second();
    expect(document.body.classList.contains('scroll-locked')).toBe(false);
  });

  it('releasing twice does not unlock a lock someone else still holds', () => {
    const first = lockScroll();
    const second = lockScroll();
    first();
    first();
    expect(document.body.classList.contains('scroll-locked')).toBe(true);
    second();
    expect(document.body.classList.contains('scroll-locked')).toBe(false);
  });
});
