import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { BASELINE_FILE, parseBaseline, totalComments } from './baseline';

const RULE_FILE = 'scripts/lint/no-comments.ts';

const [ref = ''] = process.argv.slice(2);

if (spawnSync('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]).status !== 0) {
  console.error(`No hay un commit "${ref}" para comparar la base de comentarios.`);
  process.exit(1);
}

const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' });
const existsInRef = (file: string) => git('ls-tree', '--name-only', ref, '--', file) !== '';

function totalInRef() {
  if (existsInRef(BASELINE_FILE)) return totalComments(parseBaseline(git('show', `${ref}:${BASELINE_FILE}`)));
  return existsInRef(RULE_FILE) ? 0 : Infinity;
}

const before = totalInRef();
const after = existsSync(BASELINE_FILE) ? totalComments(parseBaseline(readFileSync(BASELINE_FILE, 'utf8'))) : 0;

if (after > before) {
  console.error(`La base de comentarios sube de ${before} a ${after} frente a ${ref}. Solo puede bajar: quite los comentarios nuevos.`);
  process.exitCode = 1;
} else {
  console.log(`Base de comentarios: ${before === Infinity ? 'ninguna' : before} en ${ref}, ${after} aquí.`);
}
