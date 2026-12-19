import { reactivateChurch } from '@/server/church-withdrawal';
import { exitWith, runChurchCommand } from './church-command';

exitWith(
  runChurchCommand({
    usage: 'Uso: pnpm church:reactivate --iglesia <id> --por <quién>',
    missingWho: 'Falta --por <quién reactiva la iglesia>.',
    run: async (owner, request) => {
      await reactivateChurch(owner, request);
      return [`La iglesia ${request.churchId} quedó activa otra vez.`];
    },
  }),
);
