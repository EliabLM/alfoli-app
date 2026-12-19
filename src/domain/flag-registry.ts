import type { FlagKeyOf, FlagRegistry, ChurchKeyOf, PublicKeyOf } from './flags';

export const FLAGS = {
  'church-details': { description: 'Datos de la iglesia', scope: 'church' },
  'member-claim': { description: 'Marca de reclamo en trámite en un miembro', scope: 'church' },
  'excel-export': { description: 'Copia de todo en Excel', scope: 'church' },
  'legal-texts': { description: 'Textos legales definitivos y su aceptación', scope: 'church' },
} as const satisfies FlagRegistry;

export type FlagKey = FlagKeyOf<typeof FLAGS>;
export type ChurchFlagKey = ChurchKeyOf<typeof FLAGS>;
export type PublicFlagKey = PublicKeyOf<typeof FLAGS>;
