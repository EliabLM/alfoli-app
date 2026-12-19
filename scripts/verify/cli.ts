import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { parseFlagList, VERIFY_PORT } from './guard';
import { startServer, stopServer, VerifyError } from './server';

const USAGE = [
  'Uso:',
  '  pnpm verify up [--flags a,b,c --por <quién>] [--puerto <n>]',
  '  pnpm verify down',
  `Levanta Alfolí de este worktree en el puerto ${VERIFY_PORT} con la iglesia de prueba, o lo apaga por su PID.`,
  'Usa DATABASE_URL y DATABASE_URL_APP del entorno o del .env del worktree; solo una base de esta máquina.',
  'Con --flags enciende esas funciones en la iglesia de prueba; --por deja quién lo hizo en la bitácora.',
].join('\n');

const root = fileURLToPath(new URL('../..', import.meta.url));
const log = (line: string) => console.log(line);

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    options: { flags: { type: 'string' }, por: { type: 'string' }, puerto: { type: 'string' } },
    allowPositionals: true,
  });
  const [command] = positionals;
  if (positionals.length !== 1 || (command !== 'up' && command !== 'down')) {
    console.error(USAGE);
    return 2;
  }
  if (command === 'down') {
    const { survivors } = await stopServer(root, log);
    return survivors.length === 0 ? 0 : 1;
  }
  const flags = parseFlagList(values.flags);
  if (flags.length > 0 && !values.por) {
    console.error('Falta --por <quién enciende los flags>.');
    return 2;
  }
  const port = values.puerto ? Number(values.puerto) : VERIFY_PORT;
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    console.error('--puerto debe ser un número entre 1024 y 65535.');
    return 2;
  }
  await startServer({ root, port, flags, operator: values.por, log });
  return 0;
}

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(error instanceof VerifyError ? error.exitCode : 1);
  },
);
