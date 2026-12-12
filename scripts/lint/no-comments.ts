import type { Rule } from 'eslint';

export const RULE_ID = 'alfoli/no-comments';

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
  create({ report, sourceCode }) {
    return {
      Program() {
        for (const { loc } of sourceCode.getAllComments()) {
          if (loc) report({ loc, messageId: 'comment' });
        }
      },
    };
  },
};
