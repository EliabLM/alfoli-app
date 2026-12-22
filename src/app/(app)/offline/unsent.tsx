'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import type { Outflow } from '@/domain/fund-ledger';
import type { Member } from '@/domain/members';
import type { Entry } from '@/domain/ledger';
import { correctUnsent, discardUnsent, type Unsent, type UnsentMember, type UnsentAnswer, type UnsentCatalogs, type UnsentInput } from '@/domain/unsent';
import { keepLastPart, type Overwritten, type UnsentMeeting } from '@/domain/unsent-meeting';
import { repointMember, sendable } from '@/domain/unsent-member';
import { useCopyOwner, useOnline } from './offline-mode';
import { changeUnsent, readUnsent, type StoredUnsent } from './unsent-store';

export type Sending = { done: number; total: number; current?: string; batch: StoredUnsent[] };

export const SENDING_NOW = 'Se está enviando: espere a que termine.';

type Send = (item: Unsent, owner: string) => Promise<UnsentAnswer>;

type UnsentWork = {
  items: StoredUnsent[];
  sending: Sending | null;
  record: (item: Unsent, entry: Entry) => Promise<void>;
  recordOutflow: (item: Unsent, outflow: Outflow) => Promise<void>;
  recordPart: (item: UnsentMeeting) => Promise<void>;
  notices: Overwritten[];
  dismiss: (notice: Overwritten) => void;
  recordMember: (item: UnsentMember, member: Member) => Promise<void>;
  correct: (submissionId: string, catalogs: UnsentCatalogs, input: UnsentInput) => Promise<{ ok: true } | { ok: false; errors: string[] }>;
  discard: (submissionId: string) => Promise<boolean>;
};

const UnsentContext = createContext<UnsentWork>({
  items: [],
  sending: null,
  record: async () => {
    throw new Error('Lo Sin enviar necesita el modo sin conexión.');
  },
  recordOutflow: async () => {
    throw new Error('Lo Sin enviar necesita el modo sin conexión.');
  },
  recordPart: async () => {
    throw new Error('Lo Sin enviar necesita el modo sin conexión.');
  },
  notices: [],
  dismiss: () => undefined,
  recordMember: async () => {
    throw new Error('Lo Sin enviar necesita el modo sin conexión.');
  },
  correct: async () => ({ ok: false, errors: [] }),
  discard: async () => false,
});

const UnsentReadyContext = createContext(true);

const RETRY_AFTER = 30_000;

const ignore = () => undefined;

export function UnsentProvider({ send, children }: { send?: Send; children: ReactNode }) {
  const owner = useCopyOwner();
  const online = useOnline();
  const router = useRouter();
  const [items, setItems] = useState<StoredUnsent[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [sending, setSending] = useState<Sending | null>(null);
  const [notices, setNotices] = useState<Overwritten[]>([]);
  const [attempt, setAttempt] = useState(0);
  const running = useRef(false);
  const inFlight = useRef<ReadonlySet<string>>(new Set());
  const failed = useRef(false);
  const retry = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(retry.current), []);

  const wasOnline = useRef(online);
  useEffect(() => {
    if (online === wasOnline.current) return;
    wasOnline.current = online;
    if (!online) return;
    failed.current = false;
    setAttempt((count) => count + 1);
  }, [online]);

  useEffect(() => {
    if (!owner) return;
    let current = true;
    readUnsent(owner)
      .then((saved) => current && setItems((shown) => (shown.length === 0 && saved.length === 0 ? shown : saved)), ignore)
      .finally(() => current && setLoaded(true));
    return () => {
      current = false;
    };
  }, [owner]);

  const keep = useCallback(
    async (item: Unsent, planned: { entry: Entry } | { outflow: Outflow } | { member: Member }) => {
      if (!owner) throw new Error('Lo Sin enviar necesita el modo sin conexión.');
      setItems(await changeUnsent(owner, (list) => [...list.filter(({ submissionId }) => submissionId !== item.submissionId), { ...item, ...planned }]));
    },
    [owner],
  );
  const record = useCallback((item: Unsent, entry: Entry) => keep(item, { entry }), [keep]);
  const recordOutflow = useCallback((item: Unsent, outflow: Outflow) => keep(item, { outflow }), [keep]);
  const recordMember = useCallback((item: UnsentMember, member: Member) => keep(item, { member }), [keep]);

  const recordPart = useCallback(
    async (item: UnsentMeeting) => {
      if (!owner) throw new Error('Lo Sin enviar necesita el modo sin conexión.');
      setItems(await changeUnsent(owner, (list) => keepLastPart<StoredUnsent>(list, item)));
    },
    [owner],
  );

  const dismiss = useCallback((notice: Overwritten) => setNotices((shown) => shown.filter((one) => one !== notice)), []);

  useEffect(() => {
    const waiting = sendable(items);
    if (!owner || !send || !online || running.current || failed.current || waiting.length === 0) return;
    running.current = true;
    inFlight.current = new Set(waiting.map(({ submissionId }) => submissionId));
    const sendInOrder = async () => {
      setSending({ done: 0, total: waiting.length, current: waiting[0].submissionId, batch: waiting });
      try {
        let queue = waiting;
        for (let index = 0; index < queue.length; index += 1) {
          const item = queue[index];
          const answer = await send(item, owner);
          const overwritten = answer.sent ? answer.overwritten : undefined;
          if (overwritten) setNotices((shown) => [...shown, overwritten]);
          const pointed = answer.sent && item.kind === 'MEMBER' ? answer.entryId : item.submissionId;
          const next = await changeUnsent(owner, (list) =>
            answer.sent
              ? repointMember(
                  list.filter(({ submissionId }) => submissionId !== item.submissionId),
                  item.submissionId,
                  pointed,
                )
              : list.map((saved) => (saved.submissionId === item.submissionId ? { ...saved, errors: answer.errors } : saved)),
          );
          const allowed = new Set(sendable(next).map(({ submissionId }) => submissionId));
          queue = [
            ...queue.slice(0, index + 1),
            ...repointMember(queue.slice(index + 1), item.submissionId, pointed).filter(({ submissionId }) => allowed.has(submissionId)),
          ];
          setSending({ done: index + 1, total: queue.length, current: queue[index + 1]?.submissionId, batch: queue });
        }
        router.refresh();
      } catch {
        failed.current = true;
        retry.current = setTimeout(() => {
          failed.current = false;
          setAttempt((count) => count + 1);
        }, RETRY_AFTER);
      }
      const left = await readUnsent(owner).catch(() => null);
      running.current = false;
      inFlight.current = new Set();
      setSending(null);
      if (left) setItems(left);
    };
    void sendInOrder();
  }, [owner, send, online, items, attempt, router]);

  const correct = useCallback(
    async (submissionId: string, catalogs: UnsentCatalogs, input: UnsentInput): Promise<{ ok: true } | { ok: false; errors: string[] }> => {
      if (!owner) throw new Error('Lo Sin enviar necesita el modo sin conexión.');
      if (inFlight.current.has(submissionId)) return { ok: false, errors: [SENDING_NOW] };
      let refused: string[] | null = null;
      const next = await changeUnsent(owner, (list) => {
        const corrected = correctUnsent(list, submissionId, catalogs, input);
        if (corrected.ok) return corrected.items;
        refused = corrected.errors;
        return list;
      });
      if (refused) return { ok: false, errors: refused };
      setItems(next);
      return { ok: true };
    },
    [owner],
  );
  const discard = useCallback(
    async (submissionId: string) => {
      if (!owner) throw new Error('Lo Sin enviar necesita el modo sin conexión.');
      if (inFlight.current.has(submissionId)) return false;
      setItems(await changeUnsent(owner, (list) => discardUnsent(list, submissionId)));
      return true;
    },
    [owner],
  );
  const ready = loaded || !owner;
  const work = useMemo(
    () => ({ items, sending, record, recordOutflow, recordMember, recordPart, notices, dismiss, correct, discard }),
    [items, sending, record, recordOutflow, recordMember, recordPart, notices, dismiss, correct, discard],
  );
  return (
    <UnsentContext.Provider value={work}>
      <UnsentReadyContext.Provider value={ready}>{children}</UnsentReadyContext.Provider>
    </UnsentContext.Provider>
  );
}

export function useUnsentReady(): boolean {
  return useContext(UnsentReadyContext);
}

export function useUnsent(): UnsentWork {
  return useContext(UnsentContext);
}

export const unsentEntriesOf = (items: readonly StoredUnsent[]): Entry[] =>
  items.flatMap((item) => (item.errors || !item.entry ? [] : [item.entry]));

export const unsentOutflowsOf = (items: readonly StoredUnsent[]): Outflow[] => items.flatMap((item) => (item.errors || !item.outflow ? [] : [item.outflow]));

export const unsentPartsOf = (items: readonly StoredUnsent[]): UnsentMeeting[] =>
  items.flatMap((item) => (item.errors || item.kind !== 'MEETING' ? [] : [item]));
