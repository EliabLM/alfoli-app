export const PUBLIC_ID_LENGTH = 10;

export const PUBLIC_ID_ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz';

export const TERMS_PATH = '/terminos';

export const ALFOLI_NOTICE_PATH = '/aviso-de-privacidad';

const PUBLIC_ID = new RegExp(`^[${PUBLIC_ID_ALPHABET}]{${PUBLIC_ID_LENGTH}}$`);

export function isPublicChurchId(value: string): boolean {
  return PUBLIC_ID.test(value);
}

export function churchPolicyPath(publicId: string): string {
  return `/p/${publicId}`;
}

export function publicUrl(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/+$/, '')}${path}`;
}

export function shortUrl(url: string): string {
  return url.replace(/^https?:\/\//, '');
}

export type PolicyLinkInput = { baseUrl: string; publicId: string | null; enabled: boolean };

export function policyLinks(input: PolicyLinkInput): { churchPolicy: string | null; alfoliPolicy: string | null } {
  if (!input.enabled) return { churchPolicy: null, alfoliPolicy: null };
  return {
    churchPolicy: input.publicId ? publicUrl(input.baseUrl, churchPolicyPath(input.publicId)) : null,
    alfoliPolicy: publicUrl(input.baseUrl, ALFOLI_NOTICE_PATH),
  };
}
