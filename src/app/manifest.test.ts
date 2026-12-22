import { describe, expect, it } from 'vitest';
import manifest from './manifest';

describe('el manifest de la app', () => {
  it('se abre como app, sin la barra del navegador, para que instalarla se note y se detecte', () => {
    expect(manifest().display).toBe('standalone');
  });

  it('empieza en el Inicio con el nombre y el ícono de la marca', () => {
    expect(manifest()).toMatchObject({ name: 'Alfolí App', short_name: 'Alfolí', start_url: '/' });
    expect(manifest().icons?.map((icon) => icon.sizes)).toEqual(['512x512', '512x512']);
  });
});
