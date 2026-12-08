import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MembersView } from './members-view';

const actions = { create: vi.fn(), update: vi.fn(), change: vi.fn(), load: vi.fn() };

/** Invented data: never a real member of the pilot church. */
function renderMember(name: string) {
  const member = { id: 'm-1', name, type: 'PERSON' as const, active: true, titheCount: 0, lastTitheOn: null };
  render(<MembersView churchName="Iglesia de Prueba" members={[member]} canWrite={false} actions={actions} />);
}

/** The circles of the member: one in the phone list and one in the laptop table. */
const circles = (name: string) =>
  screen.getAllByText(name).map((label) => label.closest('li, tr')?.querySelector('[aria-hidden="true"]')?.textContent);

afterEach(cleanup);

describe('Miembros: the circle of a member (#102)', () => {
  it('shows only letters for a name with signs', () => {
    renderMember('Ana (hija) Prueba');
    expect(circles('Ana (hija) Prueba')).toEqual(['AH', 'AH']);
  });
});
