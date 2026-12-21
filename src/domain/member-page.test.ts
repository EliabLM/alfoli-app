import { describe, expect, it } from 'vitest';
import { memberPage, memberSelection } from './member-page';
import type { Member } from './members';

const member = (name: string, active = true): Member => ({ id: name, name, type: 'PERSON', active });
const SURNAMES = 'abcdefghijklmnopqrstuvwxyz';
const many = Array.from({ length: 75 }, (_, index) => member(`Persona ${SURNAMES[Math.floor(index / 26)]}${SURNAMES[index % 26]}`));
const shuffled = [...many].reverse();
const names = (rows: Member[]) => rows.map((row) => row.name);

describe('memberPage', () => {
  it('gives the first 30 by name, and goes on without repeating or skipping', () => {
    const first = memberPage(shuffled);
    const second = memberPage(shuffled, { after: first.page.nextCursor! });
    const third = memberPage(shuffled, { after: second.page.nextCursor! });

    expect(first.page.rows).toHaveLength(30);
    expect(first.page.total).toBe(75);
    expect(names([...first.page.rows, ...second.page.rows, ...third.page.rows])).toEqual(names(many));
    expect(third.page.nextCursor).toBeNull();
  });

  it('goes on from the same place when someone is added above or the member of the cursor is gone', () => {
    const { page } = memberPage(many);
    const after = { after: page.nextCursor! };
    const rest = names(many.slice(30, 60));

    expect(names(memberPage([member('Aaron Nuevo'), ...many], after).page.rows)).toEqual(rest);
    expect(names(memberPage(many.filter((row) => row !== page.rows.at(-1)), after).page.rows)).toEqual(rest);
  });

  it('keeps the order of a search, names that start with the text first, across pages', () => {
    const starting = Array.from({ length: 20 }, (_, index) => member(`Mora ${SURNAMES[index]}`));
    const containing = Array.from({ length: 20 }, (_, index) => member(`Ana ${SURNAMES[index]} Mora`));
    const filters = { search: 'mora' };
    const first = memberPage([...containing, ...starting], { filters });
    const second = memberPage([...containing, ...starting], { filters, after: first.page.nextCursor! });

    expect(names([...first.page.rows, ...second.page.rows])).toEqual(names([...starting, ...containing]));
  });

  it('filters by state over all the members, showing everyone by default', () => {
    const some = [member('Ana Uno'), member('Beto Dos', false), member('Caro Tres')];

    expect(names(memberPage(some).page.rows)).toEqual(['Ana Uno', 'Beto Dos', 'Caro Tres']);
    expect(names(memberPage(some, { filters: { status: 'ACTIVE' } }).page.rows)).toEqual(['Ana Uno', 'Caro Tres']);
    expect(names(memberPage(some, { filters: { status: 'INACTIVE' } }).page.rows)).toEqual(['Beto Dos']);
  });

  it('counts each state within the search, and how many members there are at all', () => {
    const some = [member('Ana Muñoz'), member('Beto Muñoz', false), member('Caro Tres')];

    const found = memberPage(some, { filters: { search: 'munoz', status: 'INACTIVE' } });

    expect(found.counts).toEqual({ all: 2, active: 1, inactive: 1 });
    expect(found.memberCount).toBe(3);
    expect(found.page.total).toBe(1);
  });

  it('gives the same page after saving and, if the member saved goes further down, only that one apart (#431)', () => {
    const last = many.at(-1)!;

    const reload = memberPage(many, { showing: last.id });

    expect(reload.page.rows).toHaveLength(30);
    expect(reload.saved).toEqual({ row: last, position: 74 });
    expect(memberPage(many, { showing: last.id, size: 60 }).page.rows).toHaveLength(60);
  });

  it('does not send it apart when it is in the page, when the filters leave it out or when it is nobody', () => {
    const last = many.at(-1)!;

    expect(memberPage(many, { showing: many[0].id }).saved).toBeUndefined();
    expect(memberPage(many, { showing: last.id, filters: { status: 'INACTIVE' } }).saved).toBeUndefined();
    expect(memberPage(many, { showing: 'nobody' }).saved).toBeUndefined();
  });

  it('starts from the top with a cursor it cannot read', () => {
    for (const after of ['nada', '{}', '[1,2]', 'null']) {
      expect(names(memberPage(many, { after }).page.rows)).toEqual(names(many.slice(0, 30)));
    }
  });
});

describe('memberSelection', () => {
  const some = [member('Ana Inventada'), member('Ana Beltrán', false), member('Pedro Ríos')];

  it('gives everyone who meets the search and the status, in the order of the list and with no page', () => {
    expect(names(memberSelection(many))).toEqual(names(many));
    expect(names(memberSelection(some, { search: 'ana' }))).toEqual(['Ana Beltrán', 'Ana Inventada']);
    expect(names(memberSelection(some, { search: 'ana', status: 'ACTIVE' }))).toEqual(['Ana Inventada']);
    expect(names(memberSelection(some, { status: 'INACTIVE' }))).toEqual(['Ana Beltrán']);
  });

  it('is the same as what the pages add up to', () => {
    const filters = { search: 'persona a' };
    const first = memberPage(shuffled, { filters });
    const second = memberPage(shuffled, { filters, after: first.page.nextCursor! });
    const third = memberPage(shuffled, { filters, after: second.page.nextCursor! });
    expect(names(memberSelection(shuffled, filters))).toEqual(names([...first.page.rows, ...second.page.rows, ...third.page.rows]));
  });
});
