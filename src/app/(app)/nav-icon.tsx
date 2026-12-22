import { Banknote, BookOpen, Church, ClipboardCheck, CloudOff, History, FileText, House, Landmark, Printer, ScrollText, Tags, Users, UsersRound, Wallet, type LucideIcon } from 'lucide-react';
import type { NavIcon } from './navigation';

const ICONS: Record<NavIcon, LucideIcon> = {
  home: House,
  ledger: BookOpen,
  reconcile: ClipboardCheck,
  minutes: FileText,
  members: Users,
  funds: Wallet,
  accounts: Banknote,
  ministries: Landmark,
  'line-items': Tags,
  team: UsersRound,
  audit: History,
  church: Church,
  legal: ScrollText,
  envelope: Printer,
  unsent: CloudOff,
};

export function NavIconOf({ icon, className }: { icon: NavIcon; className?: string }) {
  const Icon = ICONS[icon];
  return <Icon aria-hidden="true" className={className} />;
}
