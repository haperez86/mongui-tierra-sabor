/** Content of a table QR: `MONGUI:MESA:<number>:<token>` (same pattern as the backend `QrFormat`). */
const TABLE_QR = /^MONGUI:MESA:([1-9][0-9]{0,8}):([A-Za-z0-9_-]{22})$/;

export interface ParsedTableQr {
  readonly number: number;
  readonly token: string;
}

/** Reads a scanned text as a table QR; `null` when it does not have exactly the expected format. */
export function parseTableQr(text: string | null | undefined): ParsedTableQr | null {
  const match = TABLE_QR.exec((text ?? '').trim());
  return match ? { number: Number(match[1]), token: match[2] } : null;
}
