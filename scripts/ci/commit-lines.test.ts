import { describe, expect, it } from 'vitest';
import { checkCommitLines, formatCommitLinesReport, type CommitMessage } from './commit-lines';

const DEPENDABOT = '49699333+dependabot[bot]@users.noreply.github.com';
const SHA = 'abcdef1234567890abcdef1234567890abcdef12';

const commit = (message: string, over: Partial<CommitMessage> = {}): CommitMessage => ({
  sha: SHA,
  parents: 1,
  authorEmail: 'dev@example.com',
  message,
  ...over,
});

describe('checkCommitLines', () => {
  it('deja pasar líneas de 72 caracteres, en el asunto y en el cuerpo', () => {
    expect(checkCommitLines([commit(`${'a'.repeat(72)}\n\n${'b'.repeat(72)}\n`)])).toEqual([]);
  });

  it('rechaza un asunto de 73 caracteres y dice el commit, la línea y el largo', () => {
    expect(checkCommitLines([commit('a'.repeat(73))])).toEqual([{ sha: SHA, line: 1, length: 73, text: 'a'.repeat(73) }]);
  });

  it('informa cada línea larga de cada commit', () => {
    const problems = checkCommitLines([
      commit(`ok\n\ncorta\n${'b'.repeat(73)}`),
      commit(`ok\r\n\r\n${'c'.repeat(75)}\r\n`, { sha: '1111111222' }),
    ]);
    expect(problems.map(({ sha, line, length }) => [sha, line, length])).toEqual([
      [SHA, 4, 73],
      ['1111111222', 3, 75],
    ]);
  });

  it('una tilde, compuesta o no, y un emoji compuesto cuentan como un carácter', () => {
    const composed = 'á'.repeat(72);
    const decomposed = 'a\u0301'.repeat(72);
    const emoji = '\u{1F469}\u200d\u{1F4BB}'.repeat(72);
    expect(checkCommitLines([commit(`${composed}\n\n${decomposed}\n${emoji}`)])).toEqual([]);
    expect(checkCommitLines([commit(`${emoji}a`)])).toMatchObject([{ length: 73 }]);
  });

  it('las líneas Co-Authored-By pueden ser largas', () => {
    const trailer = `Co-Authored-By: ${'Nombre '.repeat(12)}<a@example.com>`;
    expect(checkCommitLines([commit(`ok\n\n${trailer}\n${trailer.toLowerCase()}`)])).toEqual([]);
  });

  it('un enlace solo en su línea puede ser largo', () => {
    const link = `https://example.com/${'a'.repeat(90)}`;
    expect(checkCommitLines([commit(`ok\n\n${link}\n  <${link}>`)])).toEqual([]);
  });

  it('un enlace con más texto en la línea cuenta', () => {
    const link = `https://example.com/${'a'.repeat(90)}`;
    const problems = checkCommitLines([commit(`ok\n\nVer ${link}\n${link} y más\n- ${link}`)]);
    expect(problems.map((problem) => problem.line)).toEqual([3, 4, 5]);
  });

  it('no revisa los commits de merge ni los de Dependabot', () => {
    const long = 'a'.repeat(120);
    expect(checkCommitLines([commit(long, { parents: 2 }), commit(long, { authorEmail: DEPENDABOT })])).toEqual([]);
  });

  it('un correo que solo contiene «dependabot» no queda exento', () => {
    expect(checkCommitLines([commit('a'.repeat(73), { authorEmail: 'dependabot@example.com' })])).toHaveLength(1);
  });
});

describe('formatCommitLinesReport', () => {
  it('dice que todo está bien cuando no hay líneas largas', () => {
    expect(formatCommitLinesReport([])).toBe('Ninguna línea de commit pasa de 72 caracteres.');
  });

  it('nombra el commit, la línea, el largo y cómo arreglarlo', () => {
    const report = formatCommitLinesReport([{ sha: SHA, line: 3, length: 75, text: 'texto largo' }]);
    expect(report).toContain('- abcdef1, línea 3, 75 caracteres: texto largo');
    expect(report).toContain('git commit --amend');
    expect(report).toContain('git rebase -i origin/main');
    expect(report).toContain('git push --force-with-lease');
  });

  it('el mensaje de un commit no puede emitir comandos de workflow', () => {
    const report = formatCommitLinesReport([
      { sha: SHA, line: 1, length: 90, text: 'a\r::error::falso ##[error]falso\u001b[0m' },
    ]);
    expect(report).not.toContain('::');
    expect(report).not.toContain('##[');
    expect(report).not.toMatch(/[\r\u001b]/);
    expect(report).toContain('falso');
  });
});
