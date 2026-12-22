'use client';

import { createContext, useContext, type ReactNode, type RefObject } from 'react';
import Link from 'next/link';
import { CloudOff, Info, X } from 'lucide-react';
import { auditFiltersToQuery } from '@/domain/audit-filters';
import type { DistributionLineInput } from '@/domain/distribution';
import { formatPesos } from '@/domain/money';
import { withQuery } from '@/domain/query-filters';
import { overwrittenText, type CloseBlock, type MeetingMarks, type MeetingPart } from '@/domain/unsent-meeting';
import { Button } from '@/components/ui/button';
import type { FormState } from '../form-state';
import { UnsentBadge } from '../libro/entries';
import { useNeedsConnection } from '../offline/offline-mode';
import { ThisDevice } from '../offline/record-unsent';
import { useUnsent } from '../offline/unsent';
import { saveDistributionAction } from './actions';

type Action = (state: FormState, form: FormData) => Promise<FormState>;

export type Keep = (part: MeetingPart) => Promise<FormState>;

type Parts = { keep: Keep | null; marks: MeetingMarks | null; distributionSavedAt?: RefObject<Date | null> };

const PartsContext = createContext<Parts>({ keep: null, marks: null });

export function MeetingPartsProvider({ keep, marks, distributionSavedAt, children }: Parts & { children: ReactNode }) {
  return <PartsContext.Provider value={{ keep, marks, distributionSavedAt }}>{children}</PartsContext.Provider>;
}

export function useSaveDistribution(): (input: { reconciliationId: string; lines: DistributionLineInput[] }) => Promise<FormState> {
  const { keep, distributionSavedAt } = useContext(PartsContext);
  const offline = useNeedsConnection();
  return async (input) => {
    const part: MeetingPart = { part: 'DISTRIBUTION', lines: input.lines };
    if (keep && offline) return keep(part);
    try {
      const answer = await saveDistributionAction(input);
      if (!answer.error && distributionSavedAt) distributionSavedAt.current = new Date();
      return answer;
    } catch (error) {
      if (keep) return keep(part);
      throw error;
    }
  };
}

export function useMeetingMarks(): MeetingMarks | null {
  return useContext(PartsContext).marks;
}

export function useKeepPart(): Keep | null {
  return useContext(PartsContext).keep;
}

export function usePartAction(server: Action, partOf: (form: FormData) => MeetingPart): Action {
  const { keep } = useContext(PartsContext);
  const offline = useNeedsConnection();
  return async (state, form) => {
    if (keep && offline) return keep(partOf(form));
    const answer = await server(state, form);
    return answer.offline && keep ? keep(partOf(form)) : answer;
  };
}

export const formText = (form: FormData, name: string) => String(form.get(name) ?? '');

export function PartMark({ shown }: { shown: boolean | undefined }) {
  return shown ? <UnsentBadge /> : null;
}

export function UnsentAmount({ marks }: { marks: MeetingMarks | null }) {
  if (!marks || (marks.income === 0n && marks.expense === 0n)) return null;
  const parts = [marks.income ? `+${formatPesos(marks.income)}` : null, marks.expense ? `−${formatPesos(marks.expense)}` : null].filter(Boolean);
  return (
    <p className="flex">
      <span className="inline-flex items-center gap-1 rounded-full border border-dashed border-warning/70 bg-warning-soft px-2.5 py-0.5 text-[13px] font-semibold text-warning tabular-nums">
        <CloudOff aria-hidden="true" className="size-3.5" />
        {`${parts.join(' ')} sin enviar`}
      </span>
    </p>
  );
}

export function UnsentTithes({ tithes }: { tithes: bigint }) {
  if (tithes === 0n) return null;
  return (
    <span className="inline-flex w-fit items-center gap-1 rounded-full border border-dashed border-warning/70 bg-warning-soft px-2.5 py-0.5 text-[13px] font-semibold text-warning">
      <CloudOff aria-hidden="true" className="size-3.5" />
      {`Incluye ${formatPesos(tithes)} en diezmos sin enviar`}
    </span>
  );
}

const BITACORA = withQuery('/bitacora', auditFiltersToQuery({ topics: ['reconciliations'] }));

export function OverwrittenNotices() {
  const { notices, dismiss } = useUnsent();
  if (notices.length === 0) return null;
  return (
    <div className="mt-4 space-y-2">
      {notices.map((notice, index) => (
        <div key={index} role="status" className="flex items-start gap-3 rounded-xl border border-info/25 bg-info-soft px-4 py-3 text-[15px] leading-6 text-info">
          <Info aria-hidden="true" className="mt-1 size-[18px] flex-none" />
          <p className="min-w-0 flex-1">
            <span>{overwrittenText(notice)}</span>{' '}
            <Link href={BITACORA} className="font-semibold underline underline-offset-2">
              Ver en la Bitácora
            </Link>
          </p>
          <Button variant="ghost" size="icon" aria-label="Cerrar el aviso" className="-mt-1 -mr-2 text-info" onClick={() => dismiss(notice)}>
            <X aria-hidden="true" />
          </Button>
        </div>
      ))}
    </div>
  );
}

function blockText(block: Exclude<CloseBlock, null>, rejected: number): ReactNode {
  switch (block) {
    case 'OFFLINE':
      return (
        <>
          Cerrar necesita conexión. Lo anotado queda en este <ThisDevice /> y se envía al volver la red.
        </>
      );
    case 'SENDING':
      return (
        <>
          Enviando lo anotado en este <ThisDevice />. Cierre cuando termine.
        </>
      );
    case 'REJECTED':
      return rejected === 1
        ? 'Antes de cerrar, resuelva el registro que no se pudo enviar.'
        : `Antes de cerrar, resuelva los ${rejected} registros que no se pudieron enviar.`;
    case 'WAITING':
      return (
        <>
          Antes de cerrar, espere a que se envíe lo anotado en este <ThisDevice />.
        </>
      );
  }
}

export function CloseBlockNote({ block, rejected }: { block: CloseBlock; rejected: number }) {
  if (!block) return null;
  return (
    <p className="flex items-start gap-1.5 text-sm text-muted-foreground">
      <CloudOff aria-hidden="true" className="mt-0.5 size-4 flex-none" />
      <span>{blockText(block, rejected)}</span>
    </p>
  );
}
