/**
 * Registers a church and its treasurer (spec #1, story 1). There is no open
 * sign-up: this command is how a church starts.
 *
 *   pnpm church:create --iglesia "Iglesia de Prueba" --nombre "Ana Prueba" --correo ana@ejemplo.test
 *
 * The password is asked without echo, or read from TREASURER_PASSWORD (for
 * automation). It needs DATABASE_URL_APP.
 */
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { parseArgs } from 'node:util';
import { createChurch, NewChurchError } from '@/server/churches';
import { getDb } from '@/server/db';

function askHidden(question: string): Promise<string> {
  let muted = false;
  const output = new Writable({
    write(chunk, _encoding, callback) {
      if (!muted) process.stdout.write(chunk);
      callback();
    },
  });
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  return new Promise((resolve, reject) => {
    let answered = false;
    rl.question(question, (answer) => {
      answered = true;
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
    // Input closed (Ctrl+D or EOF) before an answer: do not create anything.
    rl.on('close', () => {
      if (!answered) reject(new Error('No se recibió la clave del tesorero.'));
    });
    muted = true;
  });
}

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: { iglesia: { type: 'string' }, nombre: { type: 'string' }, correo: { type: 'string' } },
  });
  if (!values.iglesia || !values.nombre || !values.correo) {
    console.error('Uso: pnpm church:create --iglesia "<nombre>" --nombre "<tesorero>" --correo <correo>');
    return 2;
  }
  const password = process.env.TREASURER_PASSWORD ?? (await askHidden('Clave del tesorero: '));

  const db = getDb();
  try {
    const { churchId } = await createChurch(db, {
      churchName: values.iglesia,
      treasurer: { name: values.nombre, email: values.correo, password },
    });
    console.log(`Iglesia creada (${churchId}). El tesorero ya puede entrar con ${values.correo.trim().toLowerCase()}.`);
    return 0;
  } catch (error) {
    if (error instanceof NewChurchError) {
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
