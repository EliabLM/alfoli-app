import { describe, expect, it } from 'vitest';
import { checkPrEvidence, formatPrEvidenceReport } from './pr-evidence';

const IMAGE = '![después laptop](https://github.com/EliabLM/alfoli-app/blob/evidencia/x/despues/libro.png?raw=true)';

function body(sections: { tested?: string; evidence?: string; redGreen?: string; extra?: string }) {
  const parts: string[] = ['## Resumen', '', 'Cambia algo.', ''];
  if (sections.tested !== undefined) parts.push('## Cómo se probó', '', sections.tested, '');
  if (sections.redGreen !== undefined) parts.push('## RED → GREEN', '', sections.redGreen, '');
  if (sections.evidence !== undefined) parts.push('## Evidencia', '', sections.evidence, '');
  if (sections.extra !== undefined) parts.push(sections.extra);
  return parts.join('\n');
}

const COMPLETE = body({
  tested: '- Pruebas: 12 de 12.',
  redGreen: '| prueba | RED | GREEN |\n| --- | --- | --- |\n| a | 1 falla | 1 de 1 |',
  evidence: IMAGE,
});

const check = (title: string, text: string, author = 'EliabLM') => checkPrEvidence({ title, body: text, author });

describe('checkPrEvidence: PR que pide todo', () => {
  it.each(['feat', 'fix', 'hotfix', 'refactor', 'perf'])('%s con todo pasa', (type) => {
    const result = check(`${type}: algo`, COMPLETE);
    expect(result).toEqual({ ok: true, exempt: false, type, missing: [] });
  });

  it('acepta un ámbito y el signo de cambio incompatible en el título', () => {
    expect(check('feat(libro): algo', COMPLETE).ok).toBe(true);
    expect(check('fix!: algo', COMPLETE).ok).toBe(true);
    expect(check('refactor(domain)!: algo', COMPLETE)).toMatchObject({ ok: true, type: 'refactor' });
  });

  it('el tipo no distingue mayúsculas', () => {
    expect(check('Feat: algo', COMPLETE)).toMatchObject({ ok: true, type: 'feat' });
  });

  it('falla sin «Cómo se probó»', () => {
    const result = check('feat: algo', body({ redGreen: 'x', evidence: IMAGE }));
    expect(result.ok).toBe(false);
    expect(result.missing).toEqual(['Falta la sección «Cómo se probó».']);
  });

  it('falla sin «Evidencia»', () => {
    const result = check('fix: algo', body({ tested: 'x', redGreen: 'x' }));
    expect(result.missing).toEqual(['Falta la sección «Evidencia» con una imagen o una línea «Sin cambio visible: <motivo>».']);
  });

  it('falla sin RED → GREEN', () => {
    const result = check('perf: algo', body({ tested: 'x', evidence: IMAGE }));
    expect(result.missing).toEqual(['Falta la sección «RED → GREEN» con la salida de las pruebas en rojo y en verde.']);
  });

  it('lista todo lo que falta, sección por sección', () => {
    const result = check('feat: algo', '## Resumen\n\nSolo eso.');
    expect(result.ok).toBe(false);
    expect(result.missing).toHaveLength(3);
    expect(result.missing[0]).toContain('Cómo se probó');
    expect(result.missing[1]).toContain('Evidencia');
    expect(result.missing[2]).toContain('RED → GREEN');
  });

  it('una sección vacía cuenta como faltante', () => {
    const result = check('feat: algo', body({ tested: '   ', redGreen: '', evidence: IMAGE }));
    expect(result.missing).toEqual([
      'La sección «Cómo se probó» está vacía.',
      'La sección «RED → GREEN» está vacía.',
    ]);
  });

  it('un comentario HTML de la plantilla no cuenta como contenido', () => {
    const result = check('feat: algo', body({ tested: '<!-- qué corriste -->', redGreen: 'x', evidence: IMAGE }));
    expect(result.missing).toEqual(['La sección «Cómo se probó» está vacía.']);
  });

  it('un encabezado dentro de un bloque de código no cuenta', () => {
    const text = '```md\n## Cómo se probó\n\nx\n```\n\n## RED → GREEN\n\nx\n\n## Evidencia\n\n' + IMAGE;
    expect(check('feat: algo', text).missing).toEqual(['Falta la sección «Cómo se probó».']);
  });

  it('acepta los encabezados sin tildes, con otro nivel y con dos puntos', () => {
    const text = ['### Como se probo:', '', 'x', '', '# red -> green', '', 'x', '', '#### EVIDENCIA', '', IMAGE].join('\n');
    expect(check('feat: algo', text).ok).toBe(true);
  });

  it('una sección termina en el siguiente encabezado del mismo nivel o mayor', () => {
    const text = '## Cómo se probó\n\n## RED → GREEN\n\nx\n\n## Evidencia\n\n' + IMAGE;
    expect(check('feat: algo', text).missing).toEqual(['La sección «Cómo se probó» está vacía.']);
  });

  it('los subtítulos son parte de su sección', () => {
    const text = ['## Cómo se probó', '', 'x', '', '## RED → GREEN', '', 'x', '', '## Evidencia', '', '### Después, laptop', '', IMAGE].join('\n');
    expect(check('feat: algo', text).ok).toBe(true);
  });
});

describe('checkPrEvidence: la sección Evidencia', () => {
  it('acepta una imagen de Markdown', () => {
    expect(check('feat: a', body({ tested: 'x', redGreen: 'x', evidence: IMAGE })).ok).toBe(true);
  });

  it('acepta una etiqueta img', () => {
    const evidence = '<img src="https://example.com/a.png" width="300">';
    expect(check('feat: a', body({ tested: 'x', redGreen: 'x', evidence })).ok).toBe(true);
  });

  it('acepta «Sin cambio visible:» con motivo', () => {
    const evidence = 'Sin cambio visible: es una regla del dominio.';
    expect(check('feat: a', body({ tested: 'x', redGreen: 'x', evidence })).ok).toBe(true);
  });

  it('acepta «Sin cambio visible:» dentro de una lista y sin distinguir mayúsculas', () => {
    const evidence = '- sin cambio visible: la consulta no tiene pantalla';
    expect(check('feat: a', body({ tested: 'x', redGreen: 'x', evidence })).ok).toBe(true);
  });

  it('rechaza «Sin cambio visible:» sin motivo', () => {
    const evidence = 'Sin cambio visible:   ';
    const result = check('feat: a', body({ tested: 'x', redGreen: 'x', evidence }));
    expect(result.missing).toEqual(['La sección «Evidencia» no trae una imagen ni una línea «Sin cambio visible: <motivo>».']);
  });

  it('rechaza texto sin imagen', () => {
    const result = check('fix: a', body({ tested: 'x', redGreen: 'x', evidence: 'Se ve bien, créanme.' }));
    expect(result.missing).toEqual(['La sección «Evidencia» no trae una imagen ni una línea «Sin cambio visible: <motivo>».']);
  });

  it('rechaza una imagen sin dirección', () => {
    const result = check('fix: a', body({ tested: 'x', redGreen: 'x', evidence: '![captura]()' }));
    expect(result.ok).toBe(false);
  });

  it('no toma una imagen de otra sección como evidencia', () => {
    const result = check('fix: a', body({ tested: IMAGE, redGreen: 'x', evidence: 'texto' }));
    expect(result.ok).toBe(false);
  });

  it('no toma la imagen de un bloque de código', () => {
    const result = check('fix: a', body({ tested: 'x', redGreen: 'x', evidence: '```\n' + IMAGE + '\n```' }));
    expect(result.ok).toBe(false);
  });
});

describe('checkPrEvidence: PR que solo pide «Cómo se probó»', () => {
  it.each(['chore', 'docs', 'ci', 'test', 'build'])('%s con «Cómo se probó» pasa', (type) => {
    expect(check(`${type}: algo`, body({ tested: 'Corrí lint.' }))).toEqual({ ok: true, exempt: false, type, missing: [] });
  });

  it('con ámbito y signo de cambio incompatible', () => {
    expect(check('chore(ci)!: algo', body({ tested: 'x' })).ok).toBe(true);
  });

  it('falla sin «Cómo se probó»', () => {
    const result = check('docs: algo', 'Solo texto.');
    expect(result.ok).toBe(false);
    expect(result.missing).toEqual(['Falta la sección «Cómo se probó».']);
  });

  it('no exige Evidencia ni RED → GREEN', () => {
    expect(check('test: algo', body({ tested: 'x' })).missing).toEqual([]);
  });

  it('un tipo conocido que no es de código también solo pide «Cómo se probó»', () => {
    expect(check('style: algo', body({ tested: 'x' })).ok).toBe(true);
    expect(check('revert: algo', body({ tested: 'x' })).ok).toBe(true);
  });
});

describe('checkPrEvidence: el título', () => {
  it.each(['Arreglar el libro', 'feat algo', 'feat:algo', ': algo', '', 'feat(): algo'])('«%s» no trae un tipo válido', (title) => {
    const result = check(title, COMPLETE);
    expect(result.ok).toBe(false);
    expect(result.type).toBeNull();
    expect(result.missing).toEqual(['El título debe empezar con un tipo de Conventional Commits, como «feat: …» o «fix(ámbito): …».']);
  });

  it('un título inválido no deja pasar un cuerpo vacío', () => {
    expect(check('algo', '').ok).toBe(false);
  });
});

describe('checkPrEvidence: Dependabot', () => {
  it('pasa sin revisar el cuerpo', () => {
    expect(check('build(deps): bump next', '', 'dependabot[bot]')).toEqual({ ok: true, exempt: true, type: null, missing: [] });
  });

  it('pasa aunque el título no tenga el tipo', () => {
    expect(check('Bump next from 15.5.28 to 15.5.29', '', 'dependabot[bot]').ok).toBe(true);
  });

  it('otro usuario con el título de Dependabot no queda exento', () => {
    expect(check('build(deps): bump next', '', 'dependabot-fan').ok).toBe(false);
    expect(check('build(deps): bump next', '', 'someone[bot]').ok).toBe(false);
  });
});

describe('formatPrEvidenceReport', () => {
  it('lista cada faltante y dice cómo corregirlo', () => {
    const result = check('feat: algo', 'nada');
    const report = formatPrEvidenceReport(result);
    for (const line of result.missing) expect(report).toContain(`- ${line}`);
    expect(report).toContain('feat');
    expect(report).toContain('Edita el cuerpo del PR');
  });

  it('cuando todo está bien, lo dice', () => {
    const report = formatPrEvidenceReport(check('feat: algo', COMPLETE));
    expect(report).toContain('La evidencia del PR está completa');
    expect(report).not.toContain('- ');
  });

  it('cuando es Dependabot, dice que no se revisa', () => {
    const report = formatPrEvidenceReport(check('build(deps): x', '', 'dependabot[bot]'));
    expect(report).toContain('Dependabot');
  });
});
