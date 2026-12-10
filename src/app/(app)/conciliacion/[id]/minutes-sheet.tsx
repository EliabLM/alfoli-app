import type { MinutesSheet } from '@/domain/minutes';
import type { MinutesLine } from '@/server/treasury';

/** The summary of the fortnight on top of the minutes: the seven lines of the sheet of the meeting. */
export function MinutesSummary({ summary }: { summary: MinutesSheet['summary'] }) {
  void summary;
  return null;
}

/** The entries of the minutes by blocks, each with its subtotal; an empty one is not there. */
export function MinutesBlocks({ sheet }: { sheet: MinutesSheet<MinutesLine> }) {
  void sheet;
  return null;
}
