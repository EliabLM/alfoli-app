import type { Db } from '@/server/db';
import { appPool } from './db';

export type Outcome = { ok: true; value: unknown } | { ok: false; errors: string[] };

function gate() {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open, opened };
}

function pausingBefore<T extends object>(tx: T, at: string, pause: () => Promise<void>): T {
  const [model, method] = at.split('.') as [string, string];
  return new Proxy(tx, {
    get(target, property) {
      const value = Reflect.get(target, property) as object;
      if (property !== model) return value;
      return new Proxy(value, {
        get(delegate, name) {
          const call = Reflect.get(delegate, name) as (...args: unknown[]) => Promise<unknown>;
          if (name !== method) return call;
          return async (...args: unknown[]) => {
            await pause();
            return call.apply(delegate, args);
          };
        },
      });
    },
  });
}

const settle = (operation: Promise<unknown>): Promise<Outcome> =>
  operation.then(
    (value) => ({ ok: true as const, value }),
    (error: { errors?: string[] }) => {
      if (!error.errors) throw error;
      return { ok: false as const, errors: error.errors };
    },
  );

async function someoneIsWaitingForALock(): Promise<boolean> {
  const { rows } = await appPool.query(
    `SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`,
  );
  return rows.length > 0;
}

async function finishedOrBlocked(operation: Promise<unknown>): Promise<'finished' | 'blocked'> {
  let finished = false;
  void operation.finally(() => {
    finished = true;
  });
  for (;;) {
    if (finished) return 'finished';
    if (await someoneIsWaitingForALock()) return 'blocked';
    await new Promise((resolve) => setImmediate(resolve));
  }
}

export async function meanwhile(
  db: Db,
  at: string,
  first: (paused: Db) => Promise<unknown>,
  second: () => Promise<unknown>,
): Promise<{ first: Outcome; second: Outcome; secondWaited: boolean }> {
  const reached = gate();
  const resume = gate();
  let paused = false;
  const pause = async () => {
    if (paused) return;
    paused = true;
    reached.open();
    await resume.opened;
  };
  const pausedDb = {
    $transaction: <T>(fn: (tx: object) => Promise<T>) =>
      db.$transaction((tx) => fn(pausingBefore(tx, at, pause)), { timeout: 20_000 }),
  } as unknown as Db;

  const firstOutcome = settle(first(pausedDb));
  await Promise.race([
    reached.opened,
    firstOutcome.then((outcome) => {
      throw new Error(`The first operation never reached ${at}: ${JSON.stringify(outcome.ok || outcome.errors)}`);
    }),
  ]);
  const secondOutcome = settle(second());
  const state = await finishedOrBlocked(secondOutcome);
  resume.open();
  return { first: await firstOutcome, second: await secondOutcome, secondWaited: state === 'blocked' };
}
