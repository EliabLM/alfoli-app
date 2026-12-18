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

const OPERATOR_MAX = 60;

export function isDeclared<R extends FlagRegistry>(registry: R, key: string): key is FlagKeyOf<R> {
  return Object.hasOwn(registry, key);
}

export function resolveFlag(registry: FlagRegistry, key: string, values: FlagValues): boolean {
  if (!isDeclared(registry, key)) return false;
  const church = registry[key].scope === 'church' ? values.church : null;
  return church ?? values.general ?? false;
}

export function planFlagChange(registry: FlagRegistry, input: FlagChangeInput): FlagChangeResult {
  const errors: string[] = [];
  const operator = input.operator.trim();
  const churchId = input.churchId ?? null;
  if (!operator) errors.push('Falta quién hace el cambio.');
  else if (operator.length > OPERATOR_MAX) errors.push(`Quién hace el cambio no puede pasar de ${OPERATOR_MAX} caracteres.`);
  if (!isDeclared(registry, input.key)) {
    const keys = Object.keys(registry);
    const known = keys.length ? `Las que hay: ${keys.join(', ')}.` : 'Todavía no hay funciones declaradas.';
    errors.push(`La función «${input.key}» no existe. ${known}`);
  } else if (churchId && registry[input.key].scope === 'public') {
    errors.push(`La función «${input.key}» es pública: no tiene iglesia, solo valor general.`);
  }
  if (errors.length) return { ok: false, errors };
  return { ok: true, change: { key: input.key, enabled: input.enabled, churchId, operator } };
}

export function visibleByFlag<T extends { flag?: string }>(items: readonly T[], enabled: ReadonlySet<string>): T[] {
  return items.filter((item) => item.flag === undefined || enabled.has(item.flag));
}
