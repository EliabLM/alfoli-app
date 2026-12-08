'use client';

import { createContext, useContext, useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import type { Member } from '@/domain/members';

type Created = [Member[], Dispatch<SetStateAction<Member[]>>];
const CreatedMembers = createContext<Created | null>(null);

/**
 * Keeps the members created while recording (spec 113, story 11) for the whole
 * app: the screens get their catalog from the server and do not refresh the
 * route after a write, and the search that created one may be closed.
 */
export function CreatedMembersProvider({ children }: { children: ReactNode }) {
  return <CreatedMembers.Provider value={useState<Member[]>([])}>{children}</CreatedMembers.Provider>;
}

/** The catalog of the screen plus the members created since, and how to add one. */
export function useMemberCatalog(members: Member[]): [Member[], (member: Member) => void] {
  const own = useState<Member[]>([]);
  const [created, setCreated] = useContext(CreatedMembers) ?? own;
  const catalog = useMemo(
    () => [...members, ...created.filter((added) => !members.some((member) => member.id === added.id))],
    [members, created],
  );
  const add = (member: Member) => setCreated((all) => [...all.filter((other) => other.id !== member.id), member]);
  return [catalog, add];
}
