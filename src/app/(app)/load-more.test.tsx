import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LoadMore } from './load-more';

afterEach(cleanup);

const NOUN = ['movimiento', 'movimientos'] as const;

function show(props: Partial<Parameters<typeof LoadMore>[0]> = {}) {
  const onMore = vi.fn();
  render(<LoadMore shown={30} total={613} noun={NOUN} filtered={false} status="idle" onMore={onMore} {...props} />);
  return onMore;
}

describe('LoadMore', () => {
  it('says how many are on screen of all of them and brings the next ones', () => {
    const onMore = show();

    expect(screen.getByRole('status').textContent).toBe('30 de 613 movimientos');
    fireEvent.click(screen.getByRole('button', { name: 'Cargar más' }));
    expect(onMore).toHaveBeenCalledOnce();
  });

  it('cannot be pressed twice while they come', () => {
    show({ status: 'loading' });

    const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Cargando…' });
    expect(button.disabled).toBe(true);
    expect(screen.getByRole('status').textContent).toBe('30 de 613 movimientos');
  });

  it('says when they did not come and lets one try again', () => {
    const onMore = show({ status: 'failed' });

    expect(screen.getByRole('alert').textContent).toBe('No pudimos cargar más movimientos. Intente de nuevo.');
    fireEvent.click(screen.getByRole('button', { name: 'Intentar de nuevo' }));
    expect(onMore).toHaveBeenCalledOnce();
  });

  it.each([
    [{ shown: 613 }, '613 movimientos. No hay más.'],
    [{ shown: 38, total: 38, filtered: true }, '38 movimientos con estos filtros.'],
    [{ shown: 1, total: 1 }, '1 movimiento. No hay más.'],
  ])('with everything on screen leaves only the total: %j', (props, text) => {
    show(props);

    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('says nothing about an empty list', () => {
    show({ shown: 0, total: 0, filtered: true });

    expect(document.body.textContent).toBe('');
  });
});
