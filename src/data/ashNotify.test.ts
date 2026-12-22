import { describe, expect, it } from 'vitest';
import { parseAshNotify } from './ashNotify';

describe('ajuste del aviso del cenicero', () => {
  it('apagado y al 50 % si no se ha tocado o el dato está roto', () => {
    for (const raw of [null, '', '{', '{"on":1,"percent":500}']) expect(parseAshNotify(raw)).toEqual({ on: false, percent: 50 });
  });
  it('respeta lo elegido', () => expect(parseAshNotify('{"on":true,"percent":80}')).toEqual({ on: true, percent: 80 }));
});
