import { SseParser } from './sse-parser';

describe('SseParser', () => {
  it('parses a frame with id, event and data', () => {
    const parser = new SseParser();
    expect(parser.feed('id: 214\nevent: item.ready\ndata: {"itemId":22}\n\n')).toEqual([
      { id: '214', event: 'item.ready', data: '{"itemId":22}' },
    ]);
  });

  it('accepts the format the server sends (no space after the colon)', () => {
    const parser = new SseParser();
    expect(parser.feed('id:7\nevent:item.ready\ndata:{"a":1}\n\n')).toEqual([{ id: '7', event: 'item.ready', data: '{"a":1}' }]);
  });

  it('ignores the retry line and heartbeat comments, which produce no message', () => {
    const parser = new SseParser();
    expect(parser.feed('retry:3000\n\n')).toEqual([]);
    expect(parser.feed(': heartbeat\n\n')).toEqual([]);
    expect(parser.feed(':heartbeat\n')).toEqual([]);
  });

  it('keeps a frame together when a chunk ends in the middle of it', () => {
    const parser = new SseParser();
    expect(parser.feed('id:5\nevent:item.re')).toEqual([]);
    expect(parser.feed('ady\ndata:{"x"')).toEqual([]);
    expect(parser.feed(':1}\n')).toEqual([]);
    expect(parser.feed('\n')).toEqual([{ id: '5', event: 'item.ready', data: '{"x":1}' }]);
  });

  it('handles CRLF line endings, even when the pair is split between chunks', () => {
    const parser = new SseParser();
    expect(parser.feed('event:kds.item.cancelled\r')).toEqual([]);
    expect(parser.feed('\ndata:{"itemId":3}\r\n\r\n')).toEqual([
      { id: null, event: 'kds.item.cancelled', data: '{"itemId":3}' },
    ]);
  });

  it('returns several frames from one chunk, in order, and joins multi-line data', () => {
    const parser = new SseParser();
    const messages = parser.feed('event:a\ndata:1\ndata:2\n\nevent:b\ndata:3\n\n');
    expect(messages).toEqual([
      { id: null, event: 'a', data: '1\n2' },
      { id: null, event: 'b', data: '3' },
    ]);
  });

  it('defaults the event name to "message" and drops frames without data', () => {
    const parser = new SseParser();
    expect(parser.feed('data:hello\n\n')).toEqual([{ id: null, event: 'message', data: 'hello' }]);
    expect(parser.feed('event:orphan\n\n')).toEqual([]);
  });

  it('does not carry an id or event over to the next frame', () => {
    const parser = new SseParser();
    parser.feed('id:9\nevent:a\ndata:1\n\n');
    expect(parser.feed('data:2\n\n')).toEqual([{ id: null, event: 'message', data: '2' }]);
  });
});
