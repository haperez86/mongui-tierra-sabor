import { parseTableQr } from './qr-format';

const TOKEN = 'abcdefghijklmnopqrstuv';

describe('parseTableQr', () => {
  it('reads number and token, ignoring surrounding spaces', () => {
    expect(parseTableQr(` MONGUI:MESA:12:${TOKEN} `)).toEqual({ number: 12, token: TOKEN });
  });

  it.each([
    '',
    null,
    undefined,
    'https://example.com',
    `MONGUI:MESA:0:${TOKEN}`,
    `MONGUI:MESA:abc:${TOKEN}`,
    'MONGUI:MESA:3:short',
    `MONGUI:MESA:3:${TOKEN}x`,
    `mongui:mesa:3:${TOKEN}`,
  ])('rejects %s', (text) => {
    expect(parseTableQr(text as string)).toBeNull();
  });
});
