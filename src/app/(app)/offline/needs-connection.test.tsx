import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NeedsConnectionNote, OnlineButton, OnlineLinkButton } from './needs-connection';
import { OfflineModeProvider } from './offline-mode';

vi.mock('next/link', () => ({ default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => <a href={href} {...props}>{children}</a> }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function network(online: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
  act(() => {
    window.dispatchEvent(new Event(online ? 'online' : 'offline'));
  });
}

const inMode = (enabled: boolean, children: React.ReactNode) => render(<OfflineModeProvider enabled={enabled}>{children}</OfflineModeProvider>);

describe('a button that needs the network', () => {
  it('works as always while there is network', () => {
    const onClick = vi.fn();
    inMode(true, <OnlineButton onClick={onClick}>Descargar Excel</OnlineButton>);

    const button = screen.getByRole('button', { name: 'Descargar Excel' }) as HTMLButtonElement;
    button.click();
    expect(button.disabled).toBe(false);
    expect(onClick).toHaveBeenCalledOnce();
    expect(screen.queryByText('Necesita conexión')).toBeNull();
  });

  it('is seen disabled with «Necesita conexión» without network, not hidden', () => {
    const onClick = vi.fn();
    inMode(true, <OnlineButton onClick={onClick}>Descargar Excel</OnlineButton>);
    network(false);

    const button = screen.getByRole('button', { name: 'Descargar Excel' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(screen.getByText('Necesita conexión')).toBeTruthy();
    expect(button.getAttribute('aria-describedby')).toBe(screen.getByText('Necesita conexión').closest('[id]')!.id);

    network(true);
    expect((screen.getByRole('button', { name: 'Descargar Excel' }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByText('Necesita conexión')).toBeNull();
  });

  it('can share one note with the buttons around it', () => {
    inMode(
      true,
      <>
        <OnlineButton note="ledger-buttons">Registrar gasto</OnlineButton>
        <OnlineButton note="ledger-buttons">Registrar ingreso</OnlineButton>
        <NeedsConnectionNote id="ledger-buttons" />
      </>,
    );
    network(false);

    expect(screen.getAllByText('Necesita conexión')).toHaveLength(1);
    for (const name of ['Registrar gasto', 'Registrar ingreso']) {
      const button = screen.getByRole('button', { name }) as HTMLButtonElement;
      expect(button.disabled).toBe(true);
      expect(button.getAttribute('aria-describedby')).toBe('ledger-buttons');
    }
  });

  it('stays as today with the flag off, also without network', () => {
    inMode(false, <OnlineButton>Descargar Excel</OnlineButton>);
    network(false);

    expect((screen.getByRole('button', { name: 'Descargar Excel' }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByText('Necesita conexión')).toBeNull();
  });
});

describe('a link that looks like a button and needs the network', () => {
  it('is a link with network and a disabled button without it', () => {
    inMode(true, <OnlineLinkButton href="/conciliacion">Continuar</OnlineLinkButton>);
    expect(screen.getByRole('link', { name: 'Continuar' }).getAttribute('href')).toBe('/conciliacion');

    network(false);
    expect(screen.queryByRole('link', { name: 'Continuar' })).toBeNull();
    expect((screen.getByRole('button', { name: 'Continuar' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Necesita conexión')).toBeTruthy();
  });
});
