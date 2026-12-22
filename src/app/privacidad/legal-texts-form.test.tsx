import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { acceptanceLabel, legalTextCards, renderLegalText, type ChurchLegalData, type LegalTextType } from '@/domain/legal-texts';
import { LegalTextsForm, type LegalCardView, type LegalTextsFormProps } from './legal-texts-form';

const church: ChurchLegalData = {
  name: 'Iglesia Monte de Prueba',
  nit: null,
  city: 'Ciudad de Prueba',
  address: 'Calle 1 # 2-3',
  phone: '300 000 0000',
  email: 'iglesia@ejemplo.test',
  representative: 'Pastor Ejemplo',
  contact: null,
};

const alfoli = { address: 'Carrera 9 # 8-7', city: 'Villa Ejemplo', phone: '601 000 0000', email: 'alfoli@ejemplo.test' };

function cardsOf(accepted: LegalTextType[] = [], isNew = false): LegalCardView[] {
  return legalTextCards(church.name).map((card) => ({
    ...card,
    accepted: accepted.includes(card.type),
    isNew: isNew && !accepted.includes(card.type),
    acceptedOn: accepted.includes(card.type) ? '18 dic 2026' : null,
    label: acceptanceLabel(card.type, church),
    blocks: renderLegalText(card.type, { church, alfoli }),
  }));
}

function setup(props: Partial<LegalTextsFormProps> = {}) {
  const accept = vi.fn<LegalTextsFormProps['accept']>().mockResolvedValue(null);
  const understood = vi.fn<LegalTextsFormProps['understood']>().mockResolvedValue();
  render(
    <LegalTextsForm
      mode="accept"
      role="TREASURER"
      churchName={church.name}
      cards={cardsOf()}
      missingData={[]}
      accept={accept}
      understood={understood}
      {...props}
    />,
  );
  return { accept, understood };
}

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const card = (title: string | RegExp) => screen.getByRole('heading', { name: title }).closest('section')!;

afterEach(cleanup);

describe('the treasurer the first time', () => {
  it('sees a card per text, with its version, who accepts it and its own checkbox', () => {
    setup();

    expect(screen.getByRole('heading', { name: 'Antes de empezar' })).toBeTruthy();
    expect(screen.getAllByRole('checkbox')).toHaveLength(3);
    const terms = within(card('Términos de servicio y contrato de transmisión'));
    expect(terms.getByText(/Versión 1 · diciembre de 2026/)).toBeTruthy();
    expect(terms.getByText(/Lo acepta la iglesia/)).toBeTruthy();
    expect(
      terms.getByRole('checkbox', {
        name: 'Soy tesorero de Iglesia Monte de Prueba y actúo en nombre de Pastor Ejemplo. Acepto, en nombre de la iglesia, los términos de servicio y el contrato de transmisión de datos de Alfolí, versión 1.',
      }),
    ).toBeTruthy();
    expect(within(card('Aviso de privacidad de Alfolí')).getByText(/Lo acepta usted/)).toBeTruthy();
    expect(screen.queryByText('Versión nueva')).toBeNull();
    expect(screen.queryByText(/provisional/i)).toBeNull();
  });

  it('has the accept button always active', () => {
    setup();

    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Aceptar y continuar' }).disabled).toBe(false);
  });

  it('with something unmarked, does not send, paints the cards red and says what is missing', async () => {
    const { accept } = setup();
    fireEvent.click(screen.getByRole('checkbox', { name: /Leí este aviso/ }));
    press('Aceptar y continuar');

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Falta marcar: Términos de servicio y contrato de transmisión; Aviso de privacidad de la iglesia.',
    );
    expect(accept).not.toHaveBeenCalled();
    expect(card('Términos de servicio y contrato de transmisión').getAttribute('data-invalid')).toBe('true');
    expect(card('Aviso de privacidad de Iglesia Monte de Prueba').getAttribute('data-invalid')).toBe('true');
    expect(card('Aviso de privacidad de Alfolí').getAttribute('data-invalid')).toBeNull();
  });

  it('takes the red off a card as soon as it is marked', async () => {
    setup();
    press('Aceptar y continuar');
    await screen.findByRole('alert');

    fireEvent.click(within(card('Términos de servicio y contrato de transmisión')).getByRole('checkbox'));

    expect(card('Términos de servicio y contrato de transmisión').getAttribute('data-invalid')).toBeNull();
    expect(screen.getByRole('alert').textContent).not.toMatch(/Términos/);
  });

  it('sends the three texts when all are marked', async () => {
    const { accept } = setup();
    for (const box of screen.getAllByRole('checkbox')) fireEvent.click(box);
    press('Aceptar y continuar');

    await waitFor(() => expect(accept).toHaveBeenCalledWith(['TERMS', 'ALFOLI_NOTICE', 'CHURCH_NOTICE']));
  });

  it('shows what the server refuses', async () => {
    const { accept } = setup();
    accept.mockResolvedValue('Su iglesia está en revisión: todavía no puede registrar nada.');
    for (const box of screen.getAllByRole('checkbox')) fireEvent.click(box);
    press('Aceptar y continuar');

    expect((await screen.findByRole('alert')).textContent).toBe('Su iglesia está en revisión: todavía no puede registrar nada.');
  });

  it('says the church data that is missing, without blocking', () => {
    setup({ missingData: ['la ciudad', 'el correo'] });

    expect(screen.getByText(/Faltan datos de su iglesia: la ciudad, el correo\./)).toBeTruthy();
    expect(screen.getByText(/Más → Datos de la iglesia/)).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Aceptar y continuar' }).disabled).toBe(false);
  });
});

describe('the treasurer when one text changed', () => {
  it('asks only for that one and keeps the others as accepted', () => {
    setup({ cards: cardsOf(['TERMS', 'CHURCH_NOTICE'], true) });

    expect(screen.getByRole('heading', { name: 'Cambió un texto' })).toBeTruthy();
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    expect(within(card('Aviso de privacidad de Alfolí')).getByText('Versión nueva')).toBeTruthy();
    expect(within(card('Términos de servicio y contrato de transmisión')).getByText('Aceptado el 18 dic 2026 · versión 1')).toBeTruthy();
    expect(screen.getByText(/los otros dos siguen aceptados/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Aceptar la versión nueva' })).toBeTruthy();
  });

  it('sends only the pending text', async () => {
    const { accept } = setup({ cards: cardsOf(['TERMS', 'CHURCH_NOTICE'], true) });
    fireEvent.click(screen.getByRole('checkbox'));
    press('Aceptar la versión nueva');

    await waitFor(() => expect(accept).toHaveBeenCalledWith(['ALFOLI_NOTICE']));
  });
});

describe('the pastor', () => {
  it('reads the three texts without checkboxes and presses «Entendido»', async () => {
    const { understood } = setup({ mode: 'understood', role: 'PASTOR', cards: cardsOf() });

    expect(screen.getByRole('heading', { name: 'Textos de Alfolí y de su iglesia' })).toBeTruthy();
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(screen.getByText(/Usted no acepta nada/)).toBeTruthy();
    press('Entendido');

    await waitFor(() => expect(understood).toHaveBeenCalled());
  });
});

describe('reading', () => {
  it('shows no checkbox and no button, only what was accepted', () => {
    setup({ mode: 'read', cards: cardsOf(['TERMS', 'ALFOLI_NOTICE', 'CHURCH_NOTICE']) });

    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /Aceptar|Entendido/ })).toBeNull();
    expect(screen.getAllByText('Aceptado el 18 dic 2026 · versión 1')).toHaveLength(2);
    expect(screen.getAllByText('Aceptado el 18 dic 2026 · versión 2')).toHaveLength(1);
  });

  it('opens the full text with the church data marked, and closes it with «Volver»', () => {
    setup();
    fireEvent.click(within(card('Aviso de privacidad de Iglesia Monte de Prueba')).getByRole('button', { name: /Leer el texto completo/ }));

    const dialog = screen.getByRole('dialog', { name: 'Aviso de privacidad de Iglesia Monte de Prueba' });
    expect(within(dialog).getByText('Pastor Ejemplo').getAttribute('data-field')).toBe('church');
    expect(within(dialog).getByText('Son datos sensibles y darlos es voluntario.')).toBeTruthy();
    expect(within(dialog).getByText('[por completar: dónde consultar la política]').getAttribute('data-field')).toBe('gap');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Volver' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
