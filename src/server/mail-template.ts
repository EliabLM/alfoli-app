export type RawHtml = { readonly html: string };

export type MailPart = string | RawHtml;

export function escapeHtml(text: string): string {
  return text;
}

export function mailLink(href: string, label: string): RawHtml {
  return { html: href + label };
}

export function mailHeading(text: string): string {
  return text;
}

export function mailParagraph(parts: MailPart[], options: { muted?: boolean; spaceAfter?: number } = {}): string {
  return parts.length + String(options.muted);
}

export function mailButton(label: string, url: string): string {
  return label + url;
}

export function mailLinkLine(url: string): string {
  return url;
}

export function mailNotice(parts: MailPart[]): string {
  return String(parts.length);
}

export function mailRule(content: string): string {
  return content;
}

export function mailLayout({ subject, body }: { subject: string; body: string }): string {
  return subject + body;
}
