import type { Minutes } from '@/server/treasury';

export type MinutesPrintSheetProps = {
  churchName: string;
  title: string;
  subtitle: string;
  /** The day it is printed, as the lists write dates. */
  printedOn: string;
  minutes: Pick<Minutes, 'opening' | 'attendees' | 'sheet'>;
};

/** The sheet the browser prints: not built yet. */
export function MinutesPrintSheet(props: MinutesPrintSheetProps) {
  void props;
  return null;
}
