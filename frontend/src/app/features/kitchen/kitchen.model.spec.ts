import { formatElapsed, ticketAge } from './kitchen.model';

describe('ticket age colors (DP-20)', () => {
  it.each([
    [0, 'normal'],
    [9 * 60_000 + 59_000, 'normal'],
    [10 * 60_000, 'warn'],
    [15 * 60_000, 'warn'],
    [15 * 60_000 + 1, 'critical'],
  ])('%i ms is %s', (ms, age) => {
    expect(ticketAge(ms)).toBe(age);
  });
});

describe('formatElapsed', () => {
  it('formats mm:ss, h:mm:ss past an hour, and never goes negative', () => {
    expect(formatElapsed(3_000)).toBe('00:03');
    expect(formatElapsed(11 * 60_000 + 40_000)).toBe('11:40');
    expect(formatElapsed(3_725_000)).toBe('1:02:05');
    expect(formatElapsed(-5_000)).toBe('00:00');
  });
});
