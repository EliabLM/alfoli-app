import { Building2, User, Users, type LucideIcon } from 'lucide-react';
import type { MemberType } from '@/domain/members';

export const MEMBER_TYPE_ICONS: Record<MemberType, LucideIcon> = {
  PERSON: User,
  FAMILY: Users,
  COMPANY: Building2,
};
