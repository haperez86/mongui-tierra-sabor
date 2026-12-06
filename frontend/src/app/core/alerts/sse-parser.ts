/** One Server-Sent Event as the waiter's client sees it. `id` is only set when the frame carried an `id:` line. */
export interface SseMessage {
  readonly id: string | null;
  readonly event: string;
  readonly data: string;
}

/**
 * Incremental parser of a `text/event-stream` body (WHATWG HTML §9.2). Chunks may split a line, a frame or a
 * CRLF pair anywhere; comment lines (`: heartbeat`) and `retry:` are consumed and produce nothing, a frame without
 * `data` is dropped. It exists because `EventSource` cannot send the `Authorization` header the API requires.
 */
export class SseParser {
  #buffer = '';
  #id: string | null = null;
  #event = '';
  #data: string[] = [];

  feed(chunk: string): SseMessage[] {
    this.#buffer += chunk;
    const messages: SseMessage[] = [];
    // A trailing CR may be the first half of a CRLF pair: hold it until the next chunk shows what follows.
    const hold = this.#buffer.endsWith('\r') ? 1 : 0;
    const ready = this.#buffer.slice(0, this.#buffer.length - hold);
    const lines = ready.split(/\r\n|\n|\r/);
    this.#buffer = lines.pop()! + this.#buffer.slice(this.#buffer.length - hold);
    for (const line of lines) {
      const message = this.#line(line);
      if (message) {
        messages.push(message);
      }
    }
    return messages;
  }

  #line(line: string): SseMessage | null {
    if (line === '') {
      const message = this.#data.length > 0 ? { id: this.#id, event: this.#event || 'message', data: this.#data.join('\n') } : null;
      this.#id = null;
      this.#event = '';
      this.#data = [];
      return message;
    }
    if (line.startsWith(':')) {
      return null;
    }
    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) {
      value = value.slice(1);
    }
    if (field === 'data') {
      this.#data.push(value);
    } else if (field === 'event') {
      this.#event = value;
    } else if (field === 'id' && !value.includes('\0')) {
      this.#id = value;
    }
    return null;
  }
}
