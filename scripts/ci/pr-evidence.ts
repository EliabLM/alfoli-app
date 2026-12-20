export type PrEvidenceInput = {
  title: string;
  body: string;
  author: string;
};

export type PrEvidenceResult = {
  ok: boolean;
  exempt: boolean;
  type: string | null;
  missing: string[];
};

const FULL_EVIDENCE_TYPES = new Set(['feat', 'fix', 'hotfix', 'refactor', 'perf']);
const EXEMPT_AUTHORS = new Set(['dependabot[bot]']);
const TITLE_PATTERN = /^(\w+)(?:\([^)\r\n]+\))?!?:[ \t]+\S/;
const HEADING_PATTERN = /^ {0,3}(#{1,6})[ \t]+(.*?)[ \t]*#*[ \t]*$/;
const FENCE_PATTERN = /^ {0,3}(```|~~~)/;
const IMAGE_PATTERN = /!\[[^\]\r\n]*\]\([ \t]*[^)\s]+|<img\s[^>]*\bsrc=/i;
const NO_VISIBLE_CHANGE_PATTERN = /^[ \t]*(?:[-*+][ \t]+)?(?:\*\*)?sin cambio visible:(?:\*\*)?[ \t]*\S/im;
const HTML_COMMENT_PATTERN = /<!--[\s\S]*?-->/g;

const TITLE_FIX = 'El título debe empezar con un tipo de Conventional Commits, como «feat: …» o «fix(ámbito): …».';
const TESTED = 'Cómo se probó';
const EVIDENCE = 'Evidencia';
const RED_GREEN = 'RED → GREEN';

type Section = { text: string; visible: string };

function normalizeHeading(text: string) {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[*_`]/g, '')
    .replace(/[:.\s]+$/, '')
    .trim()
    .toLowerCase();
}

type Line = { text: string; fenced: boolean; heading: { level: number; name: string } | null };

function readLines(body: string) {
  const lines: Line[] = [];
  let inFence = false;
  for (const text of body.replace(HTML_COMMENT_PATTERN, '').split(/\r?\n/)) {
    const fence = FENCE_PATTERN.test(text);
    const match = inFence || fence ? null : HEADING_PATTERN.exec(text);
    const heading = match === null ? null : { level: (match[1] ?? '').length, name: normalizeHeading(match[2] ?? '') };
    lines.push({ text, fenced: inFence || fence, heading });
    if (fence) inFence = !inFence;
  }
  return lines;
}

function readSections(body: string) {
  const lines = readLines(body);
  const sections: { heading: string; lines: Line[] }[] = [];
  lines.forEach((line, index) => {
    if (line.heading === null) return;
    const { level, name } = line.heading;
    const rest = lines.slice(index + 1);
    const end = rest.findIndex((next) => next.heading !== null && next.heading.level <= level);
    sections.push({ heading: name, lines: end === -1 ? rest : rest.slice(0, end) });
  });
  return sections;
}

function findSection(body: string, matches: (heading: string) => boolean): Section | null {
  const found = readSections(body).filter((section) => matches(section.heading));
  if (found.length === 0) return null;
  return {
    text: found.flatMap((section) => section.lines.map((line) => line.text)).join('\n').trim(),
    visible: found.flatMap((section) => section.lines.filter((line) => !line.fenced).map((line) => line.text)).join('\n'),
  };
}

function requireSection(body: string, name: string, matches: (heading: string) => boolean, missing: string[], extra: string) {
  const section = findSection(body, matches);
  if (section === null) {
    missing.push(`Falta la sección «${name}»${extra}.`);
    return null;
  }
  if (section.text === '') {
    missing.push(`La sección «${name}» está vacía.`);
    return null;
  }
  return section;
}

export function checkPrEvidence({ title, body, author }: PrEvidenceInput): PrEvidenceResult {
  if (EXEMPT_AUTHORS.has(author)) return { ok: true, exempt: true, type: null, missing: [] };

  const titleMatch = TITLE_PATTERN.exec(title.trim());
  if (titleMatch === null) return { ok: false, exempt: false, type: null, missing: [TITLE_FIX] };
  const type = (titleMatch[1] ?? '').toLowerCase();

  const missing: string[] = [];
  requireSection(body, TESTED, (heading) => heading === 'como se probo', missing, '');

  if (FULL_EVIDENCE_TYPES.has(type)) {
    const evidence = requireSection(
      body,
      EVIDENCE,
      (heading) => heading === 'evidencia',
      missing,
      ' con una imagen o una línea «Sin cambio visible: <motivo>»',
    );
    if (evidence !== null && !IMAGE_PATTERN.test(evidence.visible) && !NO_VISIBLE_CHANGE_PATTERN.test(evidence.visible)) {
      missing.push(`La sección «${EVIDENCE}» no trae una imagen ni una línea «Sin cambio visible: <motivo>».`);
    }
    requireSection(
      body,
      RED_GREEN,
      (heading) => /\bred\s*(?:→|->|=>)\s*green\b/.test(heading),
      missing,
      ' con la salida de las pruebas en rojo y en verde',
    );
  }

  return { ok: missing.length === 0, exempt: false, type, missing };
}

export function formatPrEvidenceReport(result: PrEvidenceResult): string {
  if (result.exempt) return 'PR de Dependabot: no se revisa el cuerpo.';
  if (result.ok) return `La evidencia del PR está completa (tipo «${result.type}»).`;
  const kind = result.type === null ? '' : ` Tipo de cambio: «${result.type}».`;
  return [
    `Falta evidencia en el PR.${kind}`,
    '',
    ...result.missing.map((line) => `- ${line}`),
    '',
    'Edita el cuerpo del PR (no hace falta un commit): el check se vuelve a correr solo.',
  ].join('\n');
}
