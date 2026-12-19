import { saveFile } from './download-file';

export const FILE_FAILED = 'No pudimos preparar el archivo. Intente de nuevo.';

const LIMIT = 120_000;

const NAME_OF_FILE = /filename\*=UTF-8''([^;]+)/i;

export type FileOutcome = { state: 'done'; name: string } | { state: 'error'; message: string } | { state: 'limit'; message: string };

function nameIn(disposition: string | null, fallback: string): string {
  const encoded = disposition?.match(NAME_OF_FILE)?.[1];
  if (!encoded) return fallback;
  try {
    return decodeURIComponent(encoded);
  } catch {
    return fallback;
  }
}

async function reasonOf(answer: Response): Promise<string> {
  try {
    const { error } = (await answer.json()) as { error?: unknown };
    return typeof error === 'string' && error ? error : FILE_FAILED;
  } catch {
    return FILE_FAILED;
  }
}

export async function requestFile(url: string, fallback: string): Promise<FileOutcome> {
  try {
    const answer = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(LIMIT) });
    if (answer.status === 422) return { state: 'limit', message: await reasonOf(answer) };
    if (answer.status === 403) return { state: 'error', message: await reasonOf(answer) };
    if (!answer.ok) return { state: 'error', message: FILE_FAILED };
    const name = nameIn(answer.headers.get('content-disposition'), fallback);
    saveFile(await answer.blob(), name);
    return { state: 'done', name };
  } catch {
    return { state: 'error', message: FILE_FAILED };
  }
}
