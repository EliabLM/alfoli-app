import type { FlagKeyOf, FlagRegistry, ChurchKeyOf, PublicKeyOf } from './flags';

export const FLAGS = {} as const satisfies FlagRegistry;

export type FlagKey = FlagKeyOf<typeof FLAGS>;
export type ChurchFlagKey = ChurchKeyOf<typeof FLAGS>;
export type PublicFlagKey = PublicKeyOf<typeof FLAGS>;
