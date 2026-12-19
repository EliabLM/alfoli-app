import { parseArgs } from 'node:util';
import { ChurchWithdrawalError } from '@/server/church-withdrawal';
import { createDb, type Db } from '@/server/db';

type Command = { usage: string; missingWho: string; run: (owner: Db, request: { churchId: string; operator: string }) => Promise<string[]> };

export async function runChurchCommand({ usage, missingWho, run }: Command): Promise<number> {
  const { values } = parseArgs({ options: { iglesia: { type: 'string' }, por: { type: 'string' } } });
  if (!values.iglesia || !values.por) {
    console.error(usage);
    if (!values.por) console.error(missingWho);
    return 2;
  }
  if (!process.env.DATABASE_URL) {
    console.error('Falta DATABASE_URL (el rol dueño): el rol de la app no puede hacerlo.');
    return 2;
  }
  const db = createDb(process.env.DATABASE_URL);
  try {
    for (const line of await run(db, { churchId: values.iglesia, operator: values.por })) console.log(line);
    return 0;
  } catch (error) {
    if (error instanceof ChurchWithdrawalError) {
      for (const message of error.errors) console.error(message);
      return 1;
    }
    throw error;
  } finally {
    await db.$disconnect();
  }
}

export function exitWith(done: Promise<number>): void {
  done.then(
    (code) => process.exit(code),
    (error: unknown) => {
      console.error(error instanceof Error ? error.message : error);
      process.exit(1);
    },
  );
}
