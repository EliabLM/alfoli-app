import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const file = (path: string) => (existsSync(path) ? readFileSync(path, 'utf8') : '');
const ci = () => file('.github/workflows/ci.yml');
const publish = () => file('.github/workflows/build-push.yml');
const action = () => file('.github/actions/build-image/action.yml');
const job = (workflow: string, name: string) => new RegExp(`^  ${name}:\\n(?:(?:    .*)?\\n)+`, 'm').exec(workflow)?.[0] ?? '';

describe('la imagen en cada PR', () => {
  it('se construye en el workflow CI, en arm64 y sin publicar', () => {
    const image = job(ci(), 'imagen');

    expect(image).toContain('runs-on: ubuntu-24.04-arm');
    expect(image).toContain('uses: ./.github/actions/build-image');
    expect(image).toContain("push: 'false'");
    expect(image).not.toMatch(/^    if:/m);
  });

  it('no puede publicar: CI solo lee el repo y no usa secretos ni login', () => {
    expect(ci()).toMatch(/^permissions:\n  contents: read\n\n/m);
    expect(ci()).not.toMatch(/packages:|secrets\.|docker\/login-action/);
  });

  it('cuenta en el check obligatorio', () => {
    const required = job(ci(), 'pruebas');

    expect(required).toContain('needs: [verificacion, e2e, imagen]');
    expect(required).toContain('IMAGEN: ${{ needs.imagen.result }}');
    expect(required).toContain('test "$IMAGEN" = success');
  });

  it('se construye con la misma acción que la publica, con caché y para arm64', () => {
    expect(publish()).toContain('uses: ./.github/actions/build-image');
    expect(action()).toContain('platforms: linux/arm64');
    expect(action()).toContain('push: ${{ inputs.push }}');
    expect(action()).toContain('cache-from: type=gha');
  });
});

describe('la publicación en GHCR', () => {
  it('no corre en los PR y solo publica desde main', () => {
    expect(publish()).not.toContain('pull_request');
    expect(publish()).toContain("push: ${{ github.ref == 'refs/heads/main' }}");
    expect(publish()).toMatch(/- name: Login en GHCR\n        if: github\.ref == 'refs\/heads\/main'/);
  });

  it('pide permiso de escribir paquetes solo en su trabajo', () => {
    expect(publish()).toMatch(/^permissions:\n  contents: read\n\n/m);
    expect(job(publish(), 'image')).toContain('packages: write');
  });
});

describe('las acciones de Docker', () => {
  it('van fijadas por SHA completo, con la versión en un comentario', () => {
    const uses = [ci(), publish(), action()].join('\n').match(/uses: docker\/.*$/gm) ?? [];

    expect(uses).toHaveLength(3);
    for (const line of uses) expect(line).toMatch(/^uses: docker\/[\w-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/);
  });
});
