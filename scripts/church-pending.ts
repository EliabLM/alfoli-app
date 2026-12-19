import { localDate } from '@/domain/time';
import { listPendingChurches } from '@/server/church-activation';
import { createDb } from '@/server/db';

async function main(): Promise<number> {
  if (!process.env.DATABASE_URL) {
    console.error('Falta DATABASE_URL (el rol dueño): la lista de iglesias pendientes no la puede leer el rol de la app.');
    return 2;
  }
  const db = createDb(process.env.DATABASE_URL);
  try {
    const pending = await listPendingChurches(db);
    if (pending.length === 0) {
      console.log('No hay iglesias pendientes.');
      return 0;
    }
    for (const church of pending) {
      console.log([church.id, localDate(church.registeredAt), church.name, church.city ?? '', church.representative ?? ''].join('\t'));
    }
    return 0;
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
