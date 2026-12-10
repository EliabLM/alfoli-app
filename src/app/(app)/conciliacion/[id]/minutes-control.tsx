import type { MinutesControl as Control } from '@/domain/minutes';

export function MinutesControl({ control }: { control: Control }) {
  return control.accounts.length === 0 ? null : null;
}
