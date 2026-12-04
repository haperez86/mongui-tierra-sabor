import { problemOf } from '../../core/http/problem';

/** Machine-readable `code` of a ProblemDetail (for example `DUPLICATE`), or `null` when the error carries none. */
export function problemCode(error: unknown): string | null {
  const code = (problemOf(error) as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : null;
}
