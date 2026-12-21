import { parseArgs } from 'node:util';
import { clockLabel, localDate, longDayLabel } from '@/domain/time';
import { createDb } from '@/server/db';
import { handOutResetLink } from '@/server/password-reset';
import { publicBaseUrl } from '@/server/public-url';

const USAGE = 'Uso: pnpm user:reset-password --correo <correo> --por <quién>';
const NOTHING = 'No se generó ningún enlace.';
const FLAG_OFF =
  'Aviso: el flag password-reset está apagado, así que la pantalla del enlace no abrirá hasta encenderlo: pnpm flags on password-reset --por <quién>';

function readRequest(): { email: string; operator: string } | null {
  try {
    const { values } = parseArgs({ options: { correo: { type: 'string' }, por: { type: 'string' } } });
    const email = values.correo?.trim();
    const operator = values.por?.trim();
    return email && operator ? { email, operator } : null;
  } catch {
    return null;
  }
}

async function main(): Promise<number> {
  const request = readRequest();
  if (!request) {
    console.error(USAGE);
    return 2;
  }
  if (!process.env.DATABASE_URL) {
    console.error('Falta DATABASE_URL (el rol dueño): el rol de la app no puede escribir la Bitácora del sistema.');
    return 2;
  }
  const db = createDb(process.env.DATABASE_URL);
  try {
    const handed = await handOutResetLink(db, { ...request, appUrl: publicBaseUrl() }, new Date());
    if (!handed.ok) {
      const why = {
        'no-app-url': ['Falta BETTER_AUTH_URL, la dirección de la app: sin ella no se puede armar el enlace.', 2],
        'no-account': [`No hay una cuenta con el correo ${request.email}.`, 1],
        withdrawn: [`La iglesia de ${request.email} está retirada.`, 1],
      } as const;
      const [message, code] = why[handed.reason];
      console.error(`${message} ${NOTHING}`);
      return code;
    }
    console.log(`Enlace para restablecer la clave de ${handed.email}:`);
    console.log(handed.url);
    console.log(
      `Sirve una sola vez y vence el ${longDayLabel(localDate(handed.expiresAt))}, ${clockLabel(handed.expiresAt)} (hora de Colombia). El enlace anterior ya no sirve.`,
    );
    console.log('Entréguelo solo a la persona dueña de ese correo, por un canal seguro.');
    if (!handed.screenOpen) console.error(FLAG_OFF);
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
