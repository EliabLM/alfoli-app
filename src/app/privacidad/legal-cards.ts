import {
  acceptanceLabel,
  legalTextCards,
  LEGAL_TEXT_VERSIONS,
  renderLegalText,
  type AlfoliContact,
} from '@/domain/legal-texts';
import { policyLinks } from '@/domain/public-pages';
import { localDate, longDayLabel } from '@/domain/time';
import type { LegalTextsView } from '@/server/legal-texts';
import type { LegalCardView } from './legal-texts-form';

export function legalCardsOf(view: LegalTextsView, alfoli: AlfoliContact, baseUrl: string): LegalCardView[] {
  const links = policyLinks({ baseUrl, publicId: view.publicId, enabled: view.publicPages });
  const typed = view.accepted.filter((text) => text.type !== null);
  return legalTextCards(view.church.name).map((card) => {
    const current = typed.find((text) => text.type === card.type && text.version === LEGAL_TEXT_VERSIONS[card.type]);
    return {
      ...card,
      accepted: view.role === 'PASTOR' || Boolean(current),
      isNew: view.role === 'TREASURER' && !current && typed.length > 0,
      acceptedOn: current ? longDayLabel(localDate(current.acceptedAt)) : null,
      label: acceptanceLabel(card.type, view.church),
      blocks: renderLegalText(card.type, { church: view.church, alfoli, links }),
    };
  });
}
