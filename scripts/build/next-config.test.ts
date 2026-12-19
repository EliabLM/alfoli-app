import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import nextConfig from '../../next.config';

type Webpack = { optimization: { concatenateModules?: boolean; minimize?: boolean } };

const configure = (isServer: boolean): Webpack => {
  const config: Webpack = { optimization: { concatenateModules: true, minimize: true } };
  const result = nextConfig.webpack?.(config, { isServer } as Parameters<NonNullable<typeof nextConfig.webpack>>[1]);
  return result ?? config;
};

describe('compilación del cliente', () => {
  it('no concatena módulos, para que cada referencia de cliente tenga su propio id', () => {
    expect(configure(false).optimization.concatenateModules).toBe(false);
  });

  it('conserva el resto de la optimización del cliente', () => {
    expect(configure(false).optimization.minimize).toBe(true);
  });

  it('no toca la compilación del servidor', () => {
    expect(configure(true).optimization.concatenateModules).toBe(true);
  });
});

describe('la imagen y el chequeo de referencias', () => {
  it('el guion build comprueba los manifiestos después de next build', () => {
    const { scripts } = JSON.parse(readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> };
    expect(scripts.build).toBe('next build && tsx scripts/build/check-client-references.ts');
  });

  it('el Dockerfile compila con pnpm build, así que una imagen que falla el chequeo no se publica', () => {
    const dockerfile = readFileSync('Dockerfile', 'utf8');
    expect(dockerfile).toMatch(/^RUN pnpm build$/m);
  });
});
