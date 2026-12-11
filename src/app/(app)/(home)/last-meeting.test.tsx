import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { LastMeeting } from '@/domain/home';
import { LastMeetingBlock } from './last-meeting';

afterEach(cleanup);

/** Invented figures: never those of the pilot church. */
const LAST: LastMeeting = {
  reconciliationId: 'r-1',
  fortnight: 'Quincena del 15 de diciembre',
  meeting: 'Reunión del 20-dic-2026',
  summary: {
    tithes: 144_000_000n,
    offerings: 88_100_000n,
    fortnight: 232_100_000n,
    previous: 496_650_000n,
    total: 728_750_000n,
    distributed: 547_400_000n,
    left: 181_350_000n,
  },
  differences: [],
};

function show(lastMeeting: Partial<LastMeeting> = {}) {
  render(<LastMeetingBlock lastMeeting={{ ...LAST, ...lastMeeting }} />);
  return screen.getByRole('link', { name: 'Última reunión' });
}

describe('Última reunión (issue 184)', () => {
  it('shows the fortnight, the day of the meeting and the summary as the sheet, with what was distributed and what is left', () => {
    const block = show();

    expect(block.textContent).toContain('Quincena del 15 de diciembre · Reunión del 20-dic-2026');
    const figures = within(block)
      .getAllByRole('definition')
      .map((figure) => [figure.previousElementSibling?.textContent, figure.textContent]);
    expect(figures).toEqual([
      ['Diezmo', '$1.440.000'],
      ['Ofrenda', '$881.000'],
      ['Total quincena', '$2.321.000'],
      ['Saldo anterior', '$4.966.500'],
      ['Total', '$7.287.500'],
      ['Repartido', '$5.474.000'],
      ['Queda', '$1.813.500'],
    ]);
  });

  it('never breaks the date of the meeting at its hyphens', () => {
    expect(within(show()).getByText('Reunión del 20-dic-2026').className).toContain('whitespace-nowrap');
  });

  it('the whole block opens the minutes of that meeting', () => {
    const block = show();

    expect(block.getAttribute('href')).toBe('/conciliacion/r-1');
    expect(within(block).getByText('Ver acta')).toBeTruthy();
  });

  it('when everything squared, says «Cuadró»', () => {
    expect(within(show()).getByText('Cuadró')).toBeTruthy();
  });

  it('shows each account that did not square in the colour of a warning, with its note', () => {
    const block = show({
      differences: [
        { accountId: 'a-ef', account: 'Efectivo', difference: 'Falta $20.000', note: 'Se dio vuelto de más.' },
        { accountId: 'a-ne', account: 'Nequi del pastor', difference: 'Sobra $5.000', note: null },
      ],
    });

    const rows = within(block).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual(['Efectivo: Falta $20.000Se dio vuelto de más.', 'Nequi del pastor: Sobra $5.000']);
    for (const row of rows) expect(row.className).toContain('text-warning');
    expect(within(block).queryByText('Cuadró')).toBeNull();
  });
});
