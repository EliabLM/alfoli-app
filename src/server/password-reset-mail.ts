import type { Mail } from '@/domain/password-reset';
import { clockLabel, localDate, longDayLabel } from '@/domain/time';
import {
  mailButton,
  mailHeading,
  mailLayout,
  mailLink,
  mailLinkLine,
  mailNotice,
  mailParagraph,
  mailRule,
} from './mail-template';

function greeting(name: string): string {
  const first = name.trim().split(/\s+/)[0];
  return first ? `Hola, ${first}.` : 'Hola.';
}

export function resetLinkMail({ to, name, url }: { to: string; name: string; url: string }): Mail {
  const subject = 'Ponga una clave nueva en Alfolí';
  const hello = greeting(name);
  const opening = 'Alguien pidió cambiar la clave de su cuenta en Alfolí. Si fue usted, abra este enlace en la próxima hora:';
  const closing = 'Si no lo pidió, ignore este correo: su clave sigue igual.';
  const body = [
    mailHeading(subject),
    mailParagraph([`${hello} ${opening}`]),
    mailButton('Poner clave nueva', url),
    mailParagraph(['Si el botón no abre, copie este enlace en su navegador:'], { muted: true, spaceAfter: 6 }),
    mailLinkLine(url),
    mailRule(mailParagraph([closing], { muted: true, spaceAfter: 0 })),
  ].join('');
  return {
    to,
    subject,
    text: `${hello} ${opening}\n\nPoner clave nueva: ${url}\n\n${closing}`,
    html: mailLayout({ subject, body }),
  };
}

export function passwordChangedMail({
  to,
  name,
  at,
  contactEmail,
}: {
  to: string;
  name: string;
  at: Date;
  contactEmail: string | null;
}): Mail {
  const subject = 'Su clave de Alfolí cambió';
  const time = clockLabel(at);
  const article = time.startsWith('1:') ? 'a la' : 'a las';
  const notice =
    `${greeting(name)} La clave de su cuenta en Alfolí cambió el ${longDayLabel(localDate(at))} ${article} ${time} (hora de Colombia) ` +
    'y se cerraron sus sesiones abiertas.';
  const contact = contactEmail
    ? `<div style="height:16px;line-height:16px">&nbsp;</div>${mailParagraph(['Si no fue usted, escriba a ', mailLink(`mailto:${contactEmail}`, contactEmail), '.'], { spaceAfter: 0 })}`
    : '';
  const body = mailHeading(subject) + mailNotice([notice]) + contact;
  return {
    to,
    subject,
    text: contactEmail ? `${notice} Si no fue usted, escriba a ${contactEmail}.` : notice,
    html: mailLayout({ subject, body }),
  };
}
