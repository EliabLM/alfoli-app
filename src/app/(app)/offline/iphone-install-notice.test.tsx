import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ANDROID_UA, device, IPHONE_UA, network } from '@/test/install-environment';
import { IphoneInstallNotice } from './iphone-install-notice';
import { OfflineModeProvider } from './offline-mode';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const NOTICE = /Instale Alfolí para no perder lo sin enviar/;

function show({ enabled = true, online = false, ...environment }: Parameters<typeof device>[0] & { enabled?: boolean; online?: boolean }) {
  const phone = device(environment);
  render(
    <OfflineModeProvider enabled={enabled}>
      <IphoneInstallNotice />
    </OfflineModeProvider>,
  );
  network(online);
  return phone;
}

describe('el aviso de instalar en el iPhone al registrar sin red', () => {
  it('sale en un iPhone sin instalar y sin red, con cómo instalarla', () => {
    show({ userAgent: IPHONE_UA });

    expect(screen.getByText(NOTICE)).toBeTruthy();
    expect(screen.getByText(/Safari puede borrar lo que no ha enviado si no instala la app/)).toBeTruthy();
    expect(screen.getByText(/Toque Compartir y luego «Agregar a inicio»/)).toBeTruthy();
  });

  it('no sale con red, aunque sea un iPhone sin instalar', () => {
    show({ userAgent: IPHONE_UA, online: true });

    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it('no sale si la app corre instalada, ni con display-mode ni con navigator.standalone', () => {
    show({ userAgent: IPHONE_UA, standalone: true });
    expect(screen.queryByText(NOTICE)).toBeNull();
    cleanup();

    show({ userAgent: IPHONE_UA, iosStandalone: true });
    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it('se va si la app se instala mientras está abierto', () => {
    const phone = show({ userAgent: IPHONE_UA });
    expect(screen.getByText(NOTICE)).toBeTruthy();

    phone.install();

    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it('no sale en otro navegador, como Chrome en Android', () => {
    show({ userAgent: ANDROID_UA });

    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it('con el flag apagado no cambia nada', () => {
    show({ userAgent: IPHONE_UA, enabled: false });

    expect(screen.queryByText(NOTICE)).toBeNull();
  });
});
