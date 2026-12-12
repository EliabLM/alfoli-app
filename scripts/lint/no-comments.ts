import type { Rule, SourceCode } from 'eslint';

export const RULE_ID = 'alfoli/no-comments';

type Comment = ReturnType<SourceCode['getAllComments']>[number];
type DisableDirectives = { getDisableDirectives(): { directives: { type: string; node: Comment; value: string }[] } };

const JAVASCRIPT_FILE = /\.[cm]?jsx?$/;
const RULE_NAME = /^@?[\w-]+(\/[\w-]+)*$/;
const LINE_DIRECTIVES = [/^\/?\s*@ts-expect-error\b/, /^\/\s*<reference\s[^>]*\/>\s*$/];
const BLOCK_DIRECTIVES = [/^\**\s*@ts-expect-error\b.*$/, /^\s*#__PURE__\s*$/];
const JAVASCRIPT_TYPE = /^\*[\s*]*@type\s*\{[\s\S]+\}[\s*]*$/;

const listedRules = (value: string) =>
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
      bypass: 'Nombre la regla que quiere apagar en un eslint-disable. {{ruleId}} no se puede apagar.',
    },
  },
  create({ filename, id: ruleId, report, sourceCode }) {
    const isInlineConfig = ({ type, value }: Comment) =>
      type === 'Block' && /^\s*eslint\s/.test(value) && value.includes(ruleId);

    return {
      Program() {
        const { directives } = (sourceCode as SourceCode & DisableDirectives).getDisableDirectives();
        const disables = new Map(
          directives
            .filter(({ type }) => type.startsWith('disable'))
            .map(({ node, value }) => [node, listedRules(value)]),
        );

        const problemIn = (comment: Comment) => {
          const rules = disables.get(comment);
          if (rules?.length === 0 || rules?.includes(ruleId) || isInlineConfig(comment)) return 'bypass';
          const allowed = rules ? rules.every((name) => RULE_NAME.test(name)) : isToolDirective(comment, filename);
          return allowed ? null : 'comment';
        };

        for (const comment of sourceCode.getAllComments()) {
          const messageId = problemIn(comment);
          if (messageId && comment.loc) report({ loc: comment.loc, messageId, data: { ruleId } });
        }
      },
    };
  },
};
