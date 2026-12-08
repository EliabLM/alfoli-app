import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BottomBar } from './app-nav';
import { navigationFor } from './navigation';

vi.mock('next/navigation', () => ({ usePathname: () => '/perfil' }));

afterEach(cleanup);

describe('BottomBar on the profile (ALF-93)', () => {
  it.each(['TREASURER', 'PASTOR'] as const)('marks Más, which is where the profile is opened from (%s)', (role) => {
    render(<BottomBar {...navigationFor(role)} />);

    expect(screen.getByRole('link', { name: 'Más' }).getAttribute('aria-current')).toBe('page');
  });
});
