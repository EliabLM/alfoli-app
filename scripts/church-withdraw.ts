import { withdrawalDirectoryFrom, withdrawChurch } from '@/server/church-withdrawal';
import { longDayLabel } from '@/domain/time';
import { exitWith, runChurchCommand } from './church-command';

exitWith(
  runChurchCommand({
    usage: 'Uso: pnpm church:withdraw --iglesia <id> --por <quién>',
    missingWho: 'Falta --por <quién retira la iglesia>.',
    run: async (owner, request) => {
      const { filePath, purgeOn } = await withdrawChurch(owner, { ...request, directory: withdrawalDirectoryFrom(process.env) });
      return [`La iglesia ${request.churchId} quedó retirada.`, `Su Excel quedó en ${filePath}.`, `Sus datos se pueden borrar desde el ${longDayLabel(purgeOn)}.`];
    },
  }),
);
