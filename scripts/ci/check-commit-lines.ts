import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { checkCommitLines, formatCommitLinesReport, type CommitMessage } from './commit-lines.ts';

const FULL_SHA = /^[0-9a-f]{40}$/;
const FIELDS = 4;

const git = (...args: string[]) =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });

function targetBranch(name: string | undefined) {
  if (!name) return [];
  try {
    return [git('rev-parse', '--verify', '--quiet', '--end-of-options', `refs/remotes/origin/${name}`).trim()];
  } catch {
    return [];
  }
}

function readCommits(): CommitMessage[] {
  const { BASE_SHA = '', HEAD_SHA = '', BASE_REF } = process.env;
  if (!FULL_SHA.test(BASE_SHA) || !FULL_SHA.test(HEAD_SHA)) throw new Error('BASE_SHA y HEAD_SHA deben ser SHA completos.');
  const excluded = [BASE_SHA, ...targetBranch(BASE_REF)].map((revision) => `^${revision}`);
  const fields = git('log', '-z', '--format=%H%x00%P%x00%ae%x00%B', '--end-of-options', HEAD_SHA, ...excluded).split('\0');
  return Array.from({ length: Math.floor(fields.length / FIELDS) }, (_, index) => {
    const [sha = '', parents = '', authorEmail = '', message = ''] = fields.slice(index * FIELDS, (index + 1) * FIELDS);
    return { sha, parents: parents.split(' ').filter(Boolean).length, authorEmail, message };
  });
}

function check() {
  try {
    const problems = checkCommitLines(readCommits());
    return { ok: problems.length === 0, report: formatCommitLinesReport(problems) };
  } catch {
    return { ok: false, report: 'No se pudieron leer los commits del PR.' };
  }
}

const { ok, report } = check();

console.log(report);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${report}\n`);
process.exitCode = ok ? 0 : 1;
