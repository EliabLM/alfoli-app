import { parseArgs } from 'node:util';
import { activateChurch, ChurchActivationError } from '@/server/church-activation';
import { createDb } from '@/server/db';

const USAGE = 'Uso: pnpm church:activate --iglesia <id> --por <quién>';

async function main(): Promise<number> {
  const { values } = parseArgs({ options: { iglesia: { type: 'string' }, por: { type: 'string' } } });
  if (!values.iglesia || !values.por) {
    console.error(USAGE);
    if (!values.por) console.error('Falta --por <quién activa la iglesia>.');
    return 2;
  }
  if (!process.env.DATABASE_URL) {
    console.error('Falta DATABASE_URL (el rol dueño): activar una iglesia no lo puede hacer el rol de la app.');
    return 2;
  }
  const db = createDb(process.env.DATABASE_URL);
  try {
    const { changed } = await activateChurch(db, { churchId: values.iglesia, operator: values.por });
    console.log(changed ? `La iglesia ${values.iglesia} quedó activa.` : `La iglesia ${values.iglesia} ya estaba activa.`);
    return 0;
  } catch (error) {
    if (error instanceof ChurchActivationError) {
      for (const message of error.errors) console.error(message);
      return 1;
    }
    throw error;
  } finally {
    await db.$disconnect();
  }
}

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  },
);
