const EARLIER_SAVED = 'El envío anterior sí quedó guardado';

export function submissionContent(kind: string, input: object): string {
  const fields = Object.entries(input).sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify([kind, fields]);
}

export function repeatRejection(sameContent: boolean, entryStillThere: boolean): string | null {
  if (!entryStillThere) return `${EARLIER_SAVED} y después se borró, así que este no se registró. Guarde de nuevo si hace falta.`;
  if (!sameContent) return `${EARLIER_SAVED}, así que este no se registró. Revíselo antes de guardar de nuevo.`;
  return null;
}
