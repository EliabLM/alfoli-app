import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { ESLint } from 'eslint';
import { BASELINE_FILE, LOWER_COMMAND, parseBaseline } from './baseline';
import { RULE_ID } from './no-comments';

const trackedCode = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
  .split('\0')
  .filter((file) => /\.[cm]?[jt]sx?$/.test(file) && existsSync(file));

async function uncovered() {
  const eslint = new ESLint();
  const files = [];
  for (const file of trackedCode) {
    const config = await eslint.calculateConfigForFile(file);
    if (config?.rules?.[RULE_ID]?.[0] !== 2) files.push(`${file} ${RULE_ID} no está activa como error en este archivo.`);
  }
  return files;
}

async function bypasses() {
  const eslint = new ESLint({ allowInlineConfig: false, ruleFilter: ({ ruleId }) => ruleId === RULE_ID });
  const results = await eslint.lintFiles(trackedCode.filter((file) => readFileSync(file, 'utf8').includes('eslint')));
  return results.flatMap(({ filePath, messages }) =>
    messages
      .filter(({ messageId }) => messageId === 'bypass')
      .map(({ line, message }) => `${relative(process.cwd(), filePath)}:${line} ${message}`),
  );
}

const staleEntries = () =>
  existsSync(BASELINE_FILE)
    ? Object.keys(parseBaseline(readFileSync(BASELINE_FILE, 'utf8')))
        .filter((file) => !existsSync(file))
        .map((file) => `${file} ya no existe y sigue en ${BASELINE_FILE}. Baje la base con ${LOWER_COMMAND}.`)
    : [];

const problems = [...(await uncovered()), ...(await bypasses()), ...staleEntries()];
if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exitCode = 1;
}
