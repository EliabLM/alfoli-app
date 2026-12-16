import { NoAnswerError, onNextAnswer, REQUEST_LIMIT } from './answer-limit';
import { pageComing } from './page-arrival';

type Fetch = typeof fetch;

const bringsPage = (answer: Response) => (answer.headers.get('x-action-revalidated') ?? '[[],0,0]') !== '[[],0,0]';

export function limitActions(ask: Fetch): Fetch {
  return async (input, init) => {
    if (!new Headers(init?.headers).has('next-action')) return ask(input, init);
    const cut = new AbortController();
    const timer = setTimeout(() => cut.abort(new NoAnswerError()), REQUEST_LIMIT);
    const answer = await ask(input, { ...init, signal: cut.signal });
    if (bringsPage(answer)) {
      onNextAnswer(() => clearTimeout(timer));
      pageComing();
    }
    return answer;
  };
}
