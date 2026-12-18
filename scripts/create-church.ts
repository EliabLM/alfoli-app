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
    rl.on('close', () => {
      if (!answered) reject(new Error('No se recibió la clave del tesorero.'));
    });
    muted = true;
  });
}

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      iglesia: { type: 'string' },
      nombre: { type: 'string' },
      correo: { type: 'string' },
      nit: { type: 'string' },
      ciudad: { type: 'string' },
      direccion: { type: 'string' },
      telefono: { type: 'string' },
      'correo-iglesia': { type: 'string' },
      representante: { type: 'string' },
      contacto: { type: 'string' },
    },
  });
  if (!values.iglesia || !values.nombre || !values.correo) {
    console.error('Uso: pnpm church:create --iglesia "<nombre>" --nombre "<tesorero>" --correo <correo>');
    console.error(
      'Opcional, los datos de la iglesia: --ciudad --direccion --telefono --correo-iglesia --representante (todos juntos), --nit y --contacto',
    );
    return 2;
  }
  const asksForDetails = [values.ciudad, values.direccion, values.telefono, values['correo-iglesia'], values.representante].some(Boolean);
  const details = asksForDetails
    ? {
        nit: values.nit ?? '',
        city: values.ciudad ?? '',
        address: values.direccion ?? '',
        phone: values.telefono ?? '',
        email: values['correo-iglesia'] ?? '',
        representative: values.representante ?? '',
        contact: values.contacto ?? '',
      }
    : undefined;
  const password = process.env.TREASURER_PASSWORD ?? (await askHidden('Clave del tesorero: '));

  const db = getDb();
  try {
    const { churchId } = await createChurch(db, {
      churchName: values.iglesia,
      details,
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
