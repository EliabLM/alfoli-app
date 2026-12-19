import type { PrintedMembersSheet } from '@/domain/table-download';

export function MembersPrintSheet({ sheet }: { sheet: PrintedMembersSheet }) {
  return <article aria-label="Hoja impresa" data-print-sheet data-rows={sheet.rows.length} className="hidden print:block" />;
}
