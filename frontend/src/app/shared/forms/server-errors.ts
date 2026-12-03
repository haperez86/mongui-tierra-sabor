import { HttpErrorResponse } from '@angular/common/http';
import { FieldTree, ValidationError } from '@angular/forms/signals';
import { problemMessage, problemOf } from '../../core/http/problem';

/**
 * Maps a failed save to form errors: a 400 with `errors[]` goes to each named field, a 409 (duplicate name, number
 * already taken) to `conflictField`. Returns `undefined` when nothing maps, so the caller shows a toast instead.
 */
export function serverFieldErrors(
  error: unknown,
  targets: Record<string, FieldTree<unknown>>,
  conflictField: FieldTree<unknown> | null,
): ValidationError.WithOptionalFieldTree[] | undefined {
  const status = error instanceof HttpErrorResponse ? error.status : 0;
  if (status === 409 && conflictField) {
    return [{ kind: 'server', message: problemMessage(error), fieldTree: conflictField }];
  }
  const mapped: ValidationError.WithOptionalFieldTree[] = [];
  const errors = status === 400 ? (problemOf(error)?.errors ?? []) : [];
  for (const { field, message } of errors) {
    if (targets[field]) {
      mapped.push({ kind: 'server', message, fieldTree: targets[field] });
    }
  }
  return mapped.length ? mapped : undefined;
}
