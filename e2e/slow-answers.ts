import { createServer, request } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Page } from '@playwright/test';

type Hold = 'answer' | 'page';

const FIRST_BYTES = 2000;

export async function slowAnswers(page: Page) {
  const target = new URL(process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3000');
  let held: Hold | null = null;
  const server = createServer((incoming, outgoing) => {
    const hold = incoming.headers['next-action'] ? held : null;
    if (hold) held = null;
    const upstream = request(
      { hostname: target.hostname, port: target.port, path: incoming.url, method: incoming.method, headers: incoming.headers },
      async (answer) => {
        if (hold === 'answer') {
          answer.resume();
          return;
        }
        outgoing.writeHead(answer.statusCode ?? 502, answer.headers);
        let sent = 0;
        for await (const chunk of answer) {
          if (hold === 'page') {
            if (sent < FIRST_BYTES) outgoing.write(chunk.subarray(0, FIRST_BYTES - sent));
            sent += chunk.length;
          } else outgoing.write(chunk);
        }
        if (hold !== 'page') outgoing.end();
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
