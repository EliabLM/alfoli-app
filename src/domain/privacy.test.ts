import { describe, expect, it } from 'vitest';
import {
  PRIVACY_NOTICE,
  PRIVACY_NOTICE_VERSION,
  authorizationTemplate,
  mustAcceptPrivacyNotice,
} from './privacy';

describe('mustAcceptPrivacyNotice', () => {
  it('asks the treasurer who has not accepted anything', () => {
    expect(mustAcceptPrivacyNotice('TREASURER', null)).toBe(true);
  });

  it('does not ask the treasurer who accepted the current version', () => {
    expect(mustAcceptPrivacyNotice('TREASURER', PRIVACY_NOTICE_VERSION)).toBe(false);
  });

  it('asks again when the accepted version is an older one', () => {
    expect(mustAcceptPrivacyNotice('TREASURER', 'old-version')).toBe(true);
  });

  it('does not ask pastors, who only read', () => {
    expect(mustAcceptPrivacyNotice('PASTOR', null)).toBe(false);
  });
});

describe('PRIVACY_NOTICE', () => {
  const text = PRIVACY_NOTICE.sections.map((section) => `${section.title} ${section.body}`).join(' ');

  it('says the church is responsible for its members data', () => {
    expect(text).toMatch(/la iglesia es la responsable/i);
  });

  it('warns that member data in the audit log cannot be deleted', () => {
    expect(text).toMatch(/bitácora/i);
    expect(text).toMatch(/no se (pueden|podrán) (borrar|suprimir)/i);
  });

  it('is marked provisional until the legal text arrives', () => {
    expect(PRIVACY_NOTICE.provisional).toBe(true);
  });
});

describe('authorizationTemplate', () => {
  it('names the church and leaves blanks for the member to sign', () => {
    const template = authorizationTemplate('Iglesia Monte de Prueba');

    expect(template.fileName).toBe('autorizacion-tratamiento-datos.txt');
    expect(template.content).toContain('Iglesia Monte de Prueba');
    expect(template.content).toMatch(/Nombre completo: _+/);
    expect(template.content).toMatch(/Documento de identidad: _+/);
    expect(template.content).toMatch(/Firma: _+/);
    expect(template.content).toMatch(/Fecha: _+/);
  });

  it('carries the provisional mark', () => {
    expect(authorizationTemplate('Iglesia X').content).toMatch(/TEXTO PROVISIONAL/);
  });
});
