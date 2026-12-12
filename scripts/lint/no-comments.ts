import type { Rule, SourceCode } from 'eslint';

export const RULE_ID = 'alfoli/no-comments';

type Comment = ReturnType<SourceCode['getAllComments']>[number];
type DisableDirectives = { getDisableDirectives(): { directives: { type: string; node: Comment; value: string }[] } };

const JAVASCRIPT_FILE = /\.[cm]?jsx?$/;
const RULE_NAME = /^@?[\w-]+(\/[\w-]+)*$/;
const LINE_DIRECTIVES = [/^\/?\s*@ts-expect-error\b/, /^\/\s*<reference\s[^>]*\/>\s*$/];
const BLOCK_DIRECTIVES = [/^\**\s*@ts-expect-error\b.*$/, /^\s*#__PURE__\s*$/];
const JAVASCRIPT_TYPE = /^\*[\s*]*@type\s*\{[\s\S]+\}[\s*]*$/;

const disabledRules = (value: string) =>
  value
    .split(',')
    .map((name) => name.trim().replace(/^(['"])(.*)\1$/, '$2'))
    .filter(Boolean);

function isToolDirective({ type, value }: Comment, filename: string) {
  if (type === 'Line') return LINE_DIRECTIVES.some((pattern) => pattern.test(value));
  if (type === 'Block') {
    return (
      BLOCK_DIRECTIVES.some((pattern) => pattern.test(value)) ||
      (JAVASCRIPT_FILE.test(filename) && JAVASCRIPT_TYPE.test(value))
    );
  }
  return true;
}

export const noComments: Rule.RuleModule = {
  meta: {
    type: 'suggestion',
    docs: { description: 'El código va sin comentarios' },
    schema: [],
    messages: {
      comment:
        'El código va sin comentarios. Si es una decisión, va en un ADR (docs/adr/); si justifica algo a medias, va en un issue; si no, sobra.',
    },
  },
  create({ filename, report, sourceCode }) {
    return {
      Program() {
        const { directives } = (sourceCode as SourceCode & DisableDirectives).getDisableDirectives();
        const disables = new Map(
          directives
            .filter(({ type }) => type.startsWith('disable'))
            .map(({ node, value }) => [node, disabledRules(value)]),
        );

        for (const comment of sourceCode.getAllComments()) {
          const rules = disables.get(comment);
          const allowed = rules
            ? rules.length > 0 && rules.every((name) => RULE_NAME.test(name))
            : isToolDirective(comment, filename);
          if (!allowed && comment.loc) report({ loc: comment.loc, messageId: 'comment' });
        }
      },
    };
  },
};
