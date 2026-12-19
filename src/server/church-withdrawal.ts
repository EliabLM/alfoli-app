import { once } from 'node:events';
import { createWriteStream } from 'node:fs';
import { chmod, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { finished } from 'node:stream/promises';
import { purgeDate } from '@/domain/church-details';
import { purgeIsDue, reactivationIsOpen } from '@/domain/church-withdrawal';
import { localDate, longDayLabel } from '@/domain/time';
import { writeAuditLog, writeSystemAuditLog } from './audit';
import { writeChurchWorkbook } from './church-export';
import type { Db } from './db';
import { ensureSystemUser, SYSTEM_USER_ID } from './flags';
import { enterChurch, type Tx } from './tenancy';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_CHURCH = 'No hay una iglesia con ese id.';
const TRANSACTION_LIMIT = 5 * 60 * 1000;

export class ChurchWithdrawalError extends Error {
  constructor(readonly errors: string[]) {
    super(errors.join(' '));
    this.name = 'ChurchWithdrawalError';
  }
}

export const WITHDRAWAL_DIR_VARIABLE = 'ALFOLI_WITHDRAWAL_DIR';

export function withdrawalDirectoryFrom(env: Record<string, string | undefined>): string {
  const directory = env[WITHDRAWAL_DIR_VARIABLE]?.trim();
  if (!directory) throw new ChurchWithdrawalError([`Falta ${WITHDRAWAL_DIR_VARIABLE}: la carpeta del servidor donde queda el Excel de la iglesia retirada.`]);
  return directory;
}

function checkRequest(churchId: string, operator: string): string {
  const who = operator.trim();
  if (!who) throw new ChurchWithdrawalError(['Falta decir quién lo hace.']);
  if (!UUID.test(churchId)) throw new ChurchWithdrawalError([NO_CHURCH]);
  return who;
}

function checkDirectory(directory: string): string {
  if (!path.isAbsolute(directory)) throw new ChurchWithdrawalError(['La carpeta de los Excel del retiro debe ser una ruta absoluta.']);
  const resolved = path.resolve(directory);
  const fromRepository = path.relative(process.cwd(), resolved);
  if (!fromRepository.startsWith('..') && !path.isAbsolute(fromRepository)) {
    throw new ChurchWithdrawalError(['La carpeta de los Excel del retiro no puede estar dentro del repositorio.']);
  }
  return resolved;
}

async function usersOnlyIn(tx: Tx, churchId: string): Promise<string[]> {
  const members = (await tx.membership.findMany({ where: { churchId }, select: { userId: true } })).map((row) => row.userId);
  const candidates = members.filter((id) => id !== SYSTEM_USER_ID);
  if (candidates.length === 0) return [];
  await enterChurch(tx, '');
  const others = (await tx.church.findMany({ where: { id: { not: churchId } }, select: { id: true } })).map((row) => row.id);
  const kept = new Set<string>();
  for (const otherId of others) {
    await enterChurch(tx, otherId);
    for (const row of await tx.membership.findMany({ where: { churchId: otherId, userId: { in: candidates } }, select: { userId: true } })) {
      kept.add(row.userId);
    }
  }
  await enterChurch(tx, churchId);
  return candidates.filter((id) => !kept.has(id));
}

async function writeWorkbookFile(tx: Tx, churchId: string, directory: string, now: Date, onCreated: (filePath: string) => void): Promise<string> {
  try {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    await chmod(directory, 0o700);
  } catch {
    throw new ChurchWithdrawalError(['No se pudo preparar la carpeta de los Excel del retiro.']);
  }
  const filePath = path.join(directory, `${churchId}-${localDate(now)}.xlsx`);
  const sink = createWriteStream(filePath, { flags: 'wx', mode: 0o600 });
  try {
    await once(sink, 'open');
  } catch {
    throw new ChurchWithdrawalError(['No se pudo crear el archivo Excel del retiro: ya existe o la carpeta no deja escribir.']);
  }
  onCreated(filePath);
  await chmod(filePath, 0o600);
  await writeChurchWorkbook(tx, churchId, sink);
  await finished(sink);
  return filePath;
}

export type WithdrawRequest = { churchId: string; operator: string; directory: string; now?: Date };
export type Withdrawal = { filePath: string; purgeOn: string };

export async function withdrawChurch(owner: Db, request: WithdrawRequest): Promise<Withdrawal> {
  const { churchId } = request;
  const operator = checkRequest(churchId, request.operator);
  const directory = checkDirectory(request.directory);
  const now = request.now ?? new Date();
  let created: string | null = null;

  try {
    return await owner.$transaction(
      async (tx) => {
        await enterChurch(tx, churchId);
        const church = await tx.church.findUnique({ where: { id: churchId }, select: { status: true } });
        if (!church) throw new ChurchWithdrawalError([NO_CHURCH]);
        if (church.status === 'WITHDRAWN') throw new ChurchWithdrawalError(['La iglesia ya está retirada.']);
        if (church.status === 'PENDING') throw new ChurchWithdrawalError(['La iglesia está en revisión: no ha empezado a usar Alfolí, no se retira.']);

        await tx.church.update({ where: { id: churchId }, data: { status: 'WITHDRAWN', withdrawnAt: now } });
        await ensureSystemUser(tx);
        await writeAuditLog(tx, {
          churchId,
          userId: SYSTEM_USER_ID,
          action: 'church.withdrawn',
          entity: 'Church',
          entityId: churchId,
          before: { status: 'ACTIVE' },
          after: { status: 'WITHDRAWN', operator },
        });
        await writeSystemAuditLog(tx, {
          operator,
          action: 'church.withdrawn',
          entity: 'Church',
          entityId: churchId,
          before: { status: 'ACTIVE' },
          after: { status: 'WITHDRAWN', churchId },
        });
        await tx.session.deleteMany({ where: { userId: { in: await usersOnlyIn(tx, churchId) } } });

        const filePath = await writeWorkbookFile(tx, churchId, directory, now, (file) => {
          created = file;
        });
        return { filePath, purgeOn: purgeDate(now) };
      },
      { timeout: TRANSACTION_LIMIT },
    );
  } catch (error) {
    if (created) await rm(created, { force: true });
    throw error;
  }
}

export type ReactivateRequest = { churchId: string; operator: string; now?: Date };

async function lockWithdrawn(tx: Tx, churchId: string): Promise<{ withdrawnAt: Date | null }> {
  await enterChurch(tx, churchId);
  const church = await tx.church.findUnique({ where: { id: churchId }, select: { status: true, withdrawnAt: true } });
  if (!church) throw new ChurchWithdrawalError([NO_CHURCH]);
  if (church.status !== 'WITHDRAWN') throw new ChurchWithdrawalError(['La iglesia no está retirada.']);
  return { withdrawnAt: church.withdrawnAt };
}

export async function reactivateChurch(owner: Db, request: ReactivateRequest): Promise<void> {
  const { churchId } = request;
  const operator = checkRequest(churchId, request.operator);
  const now = request.now ?? new Date();

  await owner.$transaction(async (tx) => {
    const { withdrawnAt } = await lockWithdrawn(tx, churchId);
    if (withdrawnAt && !reactivationIsOpen(withdrawnAt, now)) {
      throw new ChurchWithdrawalError([`Ya pasaron 30 días del retiro: los datos se podían borrar desde el ${longDayLabel(purgeDate(withdrawnAt))} y la iglesia no se reactiva.`]);
    }
    await tx.church.update({ where: { id: churchId }, data: { status: 'ACTIVE', withdrawnAt: null } });
    await ensureSystemUser(tx);
    await writeAuditLog(tx, {
      churchId,
      userId: SYSTEM_USER_ID,
      action: 'church.reactivated',
      entity: 'Church',
      entityId: churchId,
      before: { status: 'WITHDRAWN' },
      after: { status: 'ACTIVE', operator },
    });
    await writeSystemAuditLog(tx, {
      operator,
      action: 'church.reactivated',
      entity: 'Church',
      entityId: churchId,
      before: { status: 'WITHDRAWN' },
      after: { status: 'ACTIVE', churchId },
    });
  });
}

export const PURGED_TABLES: readonly string[] = [];

export type PurgeRequest = { churchId: string; operator: string; now?: Date };
export type Purge = { rows: Record<string, number>; users: number };

export async function purgeChurch(owner: Db, request: PurgeRequest): Promise<Purge> {
  const { churchId } = request;
  const operator = checkRequest(churchId, request.operator);
  const now = request.now ?? new Date();
  void operator;

  return owner.$transaction(async (tx) => {
    const { withdrawnAt } = await lockWithdrawn(tx, churchId);
    if (!withdrawnAt) throw new ChurchWithdrawalError(['La iglesia retirada no tiene fecha de retiro: no se sabe desde cuándo se puede borrar.']);
    if (!purgeIsDue(withdrawnAt, now)) {
      throw new ChurchWithdrawalError([`Todavía no pasan 30 días del retiro: los datos se pueden borrar desde el ${longDayLabel(purgeDate(withdrawnAt))}.`]);
    }
    throw new Error('not implemented');
  });
}
