export type FlagScope = 'church' | 'public';
export type FlagDefinition = { readonly description: string; readonly scope: FlagScope };
export type FlagRegistry = Readonly<Record<string, FlagDefinition>>;

export type FlagKeyOf<R extends FlagRegistry> = keyof R & string;
export type ChurchKeyOf<R extends FlagRegistry> = {
  [K in FlagKeyOf<R>]: R[K]['scope'] extends 'church' ? K : never;
}[FlagKeyOf<R>];
export type PublicKeyOf<R extends FlagRegistry> = {
  [K in FlagKeyOf<R>]: R[K]['scope'] extends 'public' ? K : never;
}[FlagKeyOf<R>];

export type FlagValues = { general?: boolean | null; church?: boolean | null };

export type FlagChangeInput = { key: string; enabled: boolean; churchId?: string | null; operator: string };
export type FlagChange = { key: string; enabled: boolean; churchId: string | null; operator: string };
export type FlagChangeResult = { ok: true; change: FlagChange } | { ok: false; errors: string[] };

export function isDeclared<R extends FlagRegistry>(registry: R, key: string): key is FlagKeyOf<R> {
  void registry;
  void key;
  return false;
}

export function resolveFlag(registry: FlagRegistry, key: string, values: FlagValues): boolean {
  void registry;
  void key;
  void values;
  return false;
}

export function planFlagChange(registry: FlagRegistry, input: FlagChangeInput): FlagChangeResult {
  void registry;
  void input;
  return { ok: false, errors: [] };
}

export function visibleByFlag<T extends { flag?: string }>(items: readonly T[], enabled: ReadonlySet<string>): T[] {
  void enabled;
  return [...items];
}
