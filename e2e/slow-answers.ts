import { createServer, request } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Page } from '@playwright/test';

type Hold = 'answer' | 'page';

const RESULT_ROW = /^1:.*\n/m;

export async function slowAnswers(page: Page) {
  const target = new URL(process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3000');
  let held: Hold | null = null;
  const server = createServer((incoming, outgoing) => {
    const hold = incoming.headers['next-action'] ? held : null;
    if (hold) held = null;
    const headers = { ...incoming.headers, 'accept-encoding': 'identity' };
    const upstream = request(
      { hostname: target.hostname, port: target.port, path: incoming.url, method: incoming.method, headers },
      async (answer) => {
        if (hold === 'answer') {
          answer.resume();
          return;
        }
        outgoing.writeHead(answer.statusCode ?? 502, answer.headers);
        if (hold === 'page') {
          const chunks: Buffer[] = [];
          for await (const chunk of answer) chunks.push(chunk);
          const text = Buffer.concat(chunks).toString('latin1');
          const result = RESULT_ROW.exec(text);
          if (!result) throw new Error('The answer has no result row.');
          outgoing.write(Buffer.from(text.slice(0, result.index + result[0].length), 'latin1'));
          return;
        }
        answer.pipe(outgoing);
      },
    );
    upstream.on('error', () => outgoing.destroy());
    outgoing.on('error', () => upstream.destroy());
    incoming.pipe(upstream);
  });
  await new Promise<void>((ready) => server.listen(0, target.hostname, ready));
  const origin = `http://${target.hostname}:${(server.address() as AddressInfo).port}`;

  return {
    open: (path: string) => page.goto(`${origin}${path}`),
    holdNext: (what: Hold) => {
      held = what;
    },
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}
