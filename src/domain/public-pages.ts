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
