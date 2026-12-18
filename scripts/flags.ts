import { parseArgs } from 'node:util';
import { createDb } from '@/server/db';
import { flags, FlagChangeError, type FlagListing } from '@/server/flags';

const USAGE = [
  'Uso:',
  '  pnpm flags list [--iglesia <id>]',
  '  pnpm flags on <clave> --por <quién> [--iglesia <id>]',
  '  pnpm flags off <clave> --por <quién> [--iglesia <id>]',
  'Sin --iglesia el cambio es general; con ella, solo de esa iglesia.',
].join('\n');

const word = (value: boolean | null) => (value === null ? '—' : value ? 'encendido' : 'apagado');

function show(listing: FlagListing[], churchId: string | undefined): void {
  if (listing.length === 0) {
    console.log('Todavía no hay funciones declaradas.');
    return;
  }
  for (const flag of listing) {
    const parts = [`general: ${word(flag.general)}`];
    if (churchId && flag.scope === 'church') parts.push(`iglesia: ${word(flag.church)}`);
    console.log(`${flag.key} [${flag.scope}] ${flag.enabled ? 'ENCENDIDO' : 'APAGADO'} (${parts.join(', ')}) ${flag.description}`);
  }
}

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    options: { iglesia: { type: 'string' }, por: { type: 'string' } },
    allowPositionals: true,
  });
  const [command, key] = positionals;
  const isChange = command === 'on' || command === 'off';
  if ((command !== 'list' && !isChange) || positionals.length !== (isChange ? 2 : 1)) {
    console.error(USAGE);
    return 2;
  }
  if (isChange && !values.por) {
    console.error('Falta --por <quién hace el cambio>.');
    return 2;
  }
  if (!process.env.DATABASE_URL) {
    console.error('Falta DATABASE_URL (el rol dueño): el cambio de un flag no lo puede hacer el rol de la app.');
    return 2;
  }

  const db = createDb(process.env.DATABASE_URL);
  try {
    if (!isChange) {
      show(await flags.list(db, { churchId: values.iglesia }), values.iglesia);
      return 0;
    }
    const enabled = command === 'on';
    const { changed } = await flags.set(db, { key, enabled, churchId: values.iglesia, operator: values.por ?? '' });
    const where = values.iglesia ? `la iglesia ${values.iglesia}` : 'todas las iglesias';
    console.log(changed ? `«${key}» quedó ${enabled ? 'encendido' : 'apagado'} para ${where}.` : `«${key}» ya estaba ${enabled ? 'encendido' : 'apagado'} para ${where}.`);
    return 0;
  } catch (error) {
    if (error instanceof FlagChangeError) {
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
