import { describe, expect, it } from 'vitest';
import { isIphone } from './install';

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPHONE_CHROME =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/125.0 Mobile/15E148 Safari/604.1';
const IPAD = 'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0 Mobile Safari/537.36';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0 Safari/537.36';

describe('isIphone', () => {
  it('reconoce el iPhone, con Safari o con otro navegador', () => {
    expect(isIphone(IPHONE_SAFARI)).toBe(true);
    expect(isIphone(IPHONE_CHROME)).toBe(true);
  });

  it('reconoce el iPad, que también borra lo guardado de un sitio sin instalar', () => {
    expect(isIphone(IPAD)).toBe(true);
  });

  it('no confunde Android, Mac ni Windows', () => {
    expect(isIphone(ANDROID)).toBe(false);
    expect(isIphone(MAC)).toBe(false);
    expect(isIphone(WINDOWS)).toBe(false);
    expect(isIphone('')).toBe(false);
  });
});
