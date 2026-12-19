import { createServer, type Server } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { describeHolder, findPortHolder, parseListeningInodes } from './port-holder';

const TABLE = [
  '  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode',
  '   0: 0100007F:0C91 00000000:0000 0A 00000000:00000000 00:00000000 00000000  1000        0 111111 1 0000000000000000 100 0 0 10 0',
  '   1: 00000000:0C91 00000000:0000 0A 00000000:00000000 00:00000000 00000000  1000        0 222222 1 0000000000000000 100 0 0 10 0',
  '   2: 0100007F:0C91 0100007F:9C40 01 00000000:00000000 00:00000000 00000000  1000        0 333333 1 0000000000000000 100 0 0 10 0',
  '   3: 0100007F:1F90 00000000:0000 0A 00000000:00000000 00:00000000 00000000  1000        0 444444 1 0000000000000000 100 0 0 10 0',
].join('\n');

describe('parseListeningInodes', () => {
  it('returns the sockets that listen on the port and nothing else', () => {
    expect(parseListeningInodes(TABLE, 3217)).toEqual(['111111', '222222']);
  });

  it('is empty when nobody listens on the port', () => {
    expect(parseListeningInodes(TABLE, 3201)).toEqual([]);
  });
});

describe('findPortHolder', () => {
  let server: Server | undefined;

  afterEach(() => new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve())));

  it('is null when the port is free', () => {
    expect(findPortHolder(1)).toBeNull();
  });

  it('names the process that listens, with its directory and its worktree', async () => {
    server = createServer();
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as { port: number };

    const holder = findPortHolder(port);

    expect(holder).toMatchObject({ pid: process.pid, cwd: process.cwd(), worktree: process.cwd() });
    expect(holder?.command).toContain('node');
  });
});

describe('describeHolder', () => {
  it('says the port, the process and the worktree, and that it was left alone', () => {
    const text = describeHolder(3201, { pid: 4242, command: 'next-server (v15)', cwd: '/w/a/apps', worktree: '/w/a' });

    expect(text).toContain('3201');
    expect(text).toContain('4242');
    expect(text).toContain('next-server (v15)');
    expect(text).toContain('/w/a');
    expect(text).toMatch(/no lo apagu|no se apag|no lo mat/i);
  });
});
