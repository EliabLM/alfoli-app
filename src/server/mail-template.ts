export type RawHtml = { readonly html: string };

export type MailPart = string | RawHtml;

const SERIF = "'Source Serif 4',Georgia,'Times New Roman',serif";
const SANS = "Inter,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const MONO = "ui-monospace,Menlo,Consolas,'Courier New',monospace";

const LIGHT = {
  page: '#FAFAF7',
  card: '#FFFFFF',
  fg: '#1C1A17',
  muted: '#605B52',
  border: '#E2DFD6',
  brand: '#1F5C45',
  onBrand: '#FFFFFF',
  link: '#1F5C45',
  soft: '#F2F1EC',
};

const DARK_STYLES = `@media (prefers-color-scheme: dark){
.a-page{background:#141311!important}.a-card{background:#1D1B18!important;border-color:#34312B!important}
.a-fg{color:#ECEAE4!important}.a-mut{color:#A8A296!important}.a-link{color:#9AD8B9!important}
.a-btn{background:#7BCBA5!important}.a-btn a{color:#0F2A1F!important}.a-box{background:#26241F!important;border-color:#7BCBA5!important}
.a-logo{background:#7BCBA5!important;color:#0F2A1F!important}.a-hr{border-color:#34312B!important}}
[data-ogsc] .a-fg{color:#ECEAE4!important}
@media (max-width:620px){.a-pad{padding-left:20px!important;padding-right:20px!important}.a-h1{font-size:24px!important;line-height:30px!important}}`;

export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function render(parts: MailPart[]): string {
  return parts.map((part) => (typeof part === 'string' ? escapeHtml(part) : part.html)).join('');
}

export function mailLink(href: string, label: string): RawHtml {
  return {
    html: `<a class="a-link" href="${escapeHtml(href)}" style="color:${LIGHT.link};text-decoration:underline">${escapeHtml(label)}</a>`,
  };
}

export function mailHeading(text: string): string {
  return `<h1 class="a-fg a-h1" style="margin:0 0 16px;font-family:${SERIF};font-weight:700;font-size:28px;line-height:34px;color:${LIGHT.fg}">${escapeHtml(text)}</h1>`;
}

export function mailParagraph(parts: MailPart[], { muted = false, spaceAfter = 16 }: { muted?: boolean; spaceAfter?: number } = {}): string {
  const color = muted ? LIGHT.muted : LIGHT.fg;
  const size = muted ? '15px;line-height:22px' : '16px;line-height:26px';
  return `<p class="${muted ? 'a-mut' : 'a-fg'}" style="margin:0 0 ${spaceAfter}px;font-family:${SANS};font-size:${size};color:${color}">${render(parts)}</p>`;
}

export function mailButton(label: string, url: string): string {
  const href = escapeHtml(url);
  const text = escapeHtml(label);
  return [
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 20px"><tr><td class="a-btn" align="center" bgcolor="${LIGHT.brand}" style="background:${LIGHT.brand};border-radius:8px">`,
    `<!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" href="${href}" style="height:48px;v-text-anchor:middle;width:240px" arcsize="17%" fillcolor="${LIGHT.brand}" stroke="f"><center style="color:#FFFFFF;font-family:Arial,sans-serif;font-size:16px;font-weight:bold">${text}</center></v:roundrect><![endif]-->`,
    `<!--[if !mso]><!--><a href="${href}" style="display:inline-block;padding:14px 28px;font-family:${SANS};font-size:16px;line-height:20px;font-weight:600;color:${LIGHT.onBrand};text-decoration:none;border-radius:8px">${text}</a><!--<![endif]-->`,
    '</td></tr></table>',
  ].join('');
}

export function mailLinkLine(url: string): string {
  const href = escapeHtml(url);
  return `<p style="margin:0 0 20px;font-family:${MONO};font-size:13px;line-height:20px;word-break:break-all"><a class="a-link" href="${href}" style="color:${LIGHT.link};text-decoration:underline">${href}</a></p>`;
}

export function mailNotice(parts: MailPart[]): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 4px"><tr><td class="a-box" style="background:${LIGHT.soft};border-left:4px solid ${LIGHT.brand};border-radius:0 8px 8px 0;padding:16px 18px">${mailParagraph(parts, { spaceAfter: 0 })}</td></tr></table>`;
}

export function mailRule(content: string): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td class="a-hr" style="border-top:1px solid ${LIGHT.border};padding-top:16px">${content}</td></tr></table>`;
}

const FOOTER = 'Alfolí · correo automático de su cuenta. No responda a este mensaje.';

export function mailLayout({ subject, body }: { subject: string; body: string }): string {
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${escapeHtml(subject)}</title><style>${DARK_STYLES}</style></head>
<body class="a-page" style="margin:0;padding:0;background:${LIGHT.page}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="a-page" style="background:${LIGHT.page}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px">
<tr><td style="padding:0 4px 16px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="36" height="36" align="center" valign="middle" class="a-logo" style="width:36px;height:36px;background:${LIGHT.brand};border-radius:9px;font-family:${SERIF};font-weight:700;font-size:22px;line-height:36px;color:${LIGHT.onBrand}">A</td>
<td class="a-fg" style="padding-left:10px;font-family:${SERIF};font-weight:700;font-size:20px;line-height:24px;color:${LIGHT.fg}">Alfolí</td></tr></table></td></tr>
<tr><td class="a-card" style="background:${LIGHT.card};border:1px solid ${LIGHT.border};border-radius:12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td class="a-pad" style="padding:32px 32px 28px">${body}</td></tr>
<tr><td class="a-hr a-pad" style="padding:20px 32px 28px;border-top:1px solid ${LIGHT.border}"><p class="a-mut" style="margin:0;font-family:${SANS};font-size:13px;line-height:20px;color:${LIGHT.muted}">${FOOTER}</p></td></tr>
</table></td></tr>
</table></td></tr></table></body></html>`;
}
