'use client';

import { createContext, useContext, useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import type { Member } from '@/domain/members';
import { unsentMembers } from '@/domain/unsent-member';
import { useUnsent } from '../offline/unsent';

type Created = [Member[], Dispatch<SetStateAction<Member[]>>];
const CreatedMembers = createContext<Created | null>(null);

export function CreatedMembersProvider({ children }: { children: ReactNode }) {
  return <CreatedMembers.Provider value={useState<Member[]>([])}>{children}</CreatedMembers.Provider>;
}

export function useMemberCatalog(members: Member[]): [Member[], (member: Member) => void] {
  const own = useState<Member[]>([]);
  const [created, setCreated] = useContext(CreatedMembers) ?? own;
  const { items } = useUnsent();
  const waiting = useMemo(() => unsentMembers(items), [items]);
  const catalog = useMemo(
    () => [...members, ...[...created, ...waiting].filter((added, index, all) => !members.some((member) => member.id === added.id) && all.findIndex((other) => other.id === added.id) === index)],
    [members, created, waiting],
  );
  const add = (member: Member) => setCreated((all) => [...all.filter((other) => other.id !== member.id), member]);
  return [catalog, add];
}
