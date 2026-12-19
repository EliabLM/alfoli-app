import { purgeChurch } from '@/server/church-withdrawal';
import { exitWith, runChurchCommand } from './church-command';

exitWith(
  runChurchCommand({
    usage: 'Uso: pnpm church:purge --iglesia <id> --por <quién>',
    missingWho: 'Falta --por <quién borra los datos de la iglesia>.',
    run: async (owner, request) => {
      const { users } = await purgeChurch(owner, request);
      return [`Se borraron todos los datos de la iglesia ${request.churchId} y ${users} usuario(s) que no tenían otra iglesia.`];
    },
  }),
);
