import { describe, expect, it } from 'vitest';
import { checkHealth } from './health';

describe('checkHealth', () => {
  it('reports ok when the database answers', async () => {
    expect(await checkHealth(async () => 1)).toEqual({ ok: true, database: 'up' });
  });

  it('reports an error when the database query fails', async () => {
    const ping = async () => {
      throw new Error('connection refused');
    };
    expect(await checkHealth(ping)).toEqual({ ok: false, database: 'down' });
  });

  it('reports an error when the database does not answer in time', async () => {
    const ping = () => new Promise<never>(() => {});
    expect(await checkHealth(ping, 20)).toEqual({ ok: false, database: 'down' });
  });
});
