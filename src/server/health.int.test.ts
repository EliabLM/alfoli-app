import { afterAll, describe, expect, it } from 'vitest';
import { createDb } from './db';
import { checkHealth, pingDatabase } from './health';

const dbUp = createDb(process.env.DATABASE_URL_APP!);
// Nothing listens on port 1: the same as a database that is down.
const dbDown = createDb('postgresql://nobody:nothing@127.0.0.1:1/none');

afterAll(() => Promise.all([dbUp.$disconnect(), dbDown.$disconnect()]));

describe('health check against PostgreSQL', () => {
  it('is ok with the database up', async () => {
    expect(await checkHealth(() => pingDatabase(dbUp))).toEqual({ ok: true, database: 'up' });
  });

  it('is an error with the database down', async () => {
    expect(await checkHealth(() => pingDatabase(dbDown), 3_000)).toEqual({ ok: false, database: 'down' });
  });
});
