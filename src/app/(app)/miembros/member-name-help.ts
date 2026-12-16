import type { MemberType } from '@/domain/members';

const PEOPLE_HELP =
  'Si es familia, solo los apellidos. Si es empresa, su nombre, como «Ferretería El Tornillo». Solo letras, espacios, guion y apóstrofo.';

export const MEMBER_NAME_HELP: Record<MemberType, string> = {
  PERSON: PEOPLE_HELP,
  FAMILY: PEOPLE_HELP,
  COMPANY: 'El nombre de la empresa, como «Ferretería El Tornillo S.A.S.». Puede llevar letras, números, espacios, punto, «&», guion y apóstrofo.',
};
