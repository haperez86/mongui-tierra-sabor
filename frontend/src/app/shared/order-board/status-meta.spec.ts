import { CRITICAL_AFTER_MS, SEVERITY_META, STATUS_META, WARN_AFTER_MS, formatElapsed, nextAction, previousStatus, severityOf } from './status-meta';

describe('next action by state', () => {
  it('offers only one forward step to the kitchen and none after READY', () => {
    expect(nextAction('PENDING')).toEqual({ to: 'IN_PREPARATION', label: 'Iniciar preparación' });
    expect(nextAction('IN_PREPARATION')).toEqual({ to: 'READY', label: 'Marcar listo' });
    expect(nextAction('READY')).toBeNull();
    expect(nextAction('DELIVERED')).toBeNull();
    expect(nextAction('CANCELLED')).toBeNull();
  });

  it('maps the previous state for the return action', () => {
    expect(previousStatus('PENDING')).toBeNull();
    expect(previousStatus('IN_PREPARATION')).toBe('PENDING');
    expect(previousStatus('READY')).toBe('IN_PREPARATION');
  });

  it('gives every state an icon and a text (never color alone)', () => {
    for (const meta of Object.values(STATUS_META)) {
      expect(meta.icon).toBeTruthy();
      expect(meta.label).toBeTruthy();
      expect(meta.css).toBeTruthy();
    }
  });
});

describe('elapsed-time severity', () => {
  it.each([
    [0, 'normal'],
    [WARN_AFTER_MS - 1, 'normal'],
    [WARN_AFTER_MS, 'warn'],
    [CRITICAL_AFTER_MS, 'warn'],
    [CRITICAL_AFTER_MS + 1, 'critical'],
  ] as const)('%i ms is %s', (ms, expected) => {
    expect(severityOf(ms)).toBe(expected);
  });

  it('says it in words when late, and stays quiet when on time', () => {
    expect(SEVERITY_META.normal.text).toBe('');
    expect(SEVERITY_META.warn.text).toBe('Demorado');
    expect(SEVERITY_META.critical.text).toBe('Muy demorado');
  });

  it('formats mm:ss and never goes negative', () => {
    expect(formatElapsed(65_000)).toBe('01:05');
    expect(formatElapsed(-1)).toBe('00:00');
  });
});
