import { describe, expect, it } from 'vitest';
import { repeatRejection, submissionContent } from './submission';

describe('submissionContent', () => {
  it('is the same for the same data, in any order', () => {
    expect(submissionContent('income', { amount: '5.000', concept: 'Ofrenda' })).toBe(
      submissionContent('income', { concept: 'Ofrenda', amount: '5.000' }),
    );
  });

  it('changes with any field and with the kind of form', () => {
    const sent = submissionContent('income', { amount: '5.000', anonymous: false });

    expect(submissionContent('income', { amount: '6.000', anonymous: false })).not.toBe(sent);
    expect(submissionContent('income', { amount: '5.000', anonymous: true })).not.toBe(sent);
    expect(submissionContent('expense', { amount: '5.000', anonymous: false })).not.toBe(sent);
  });
});

describe('repeatRejection', () => {
  it('does not reject the same data of an entry that is still there', () => {
    expect(repeatRejection(true, true)).toBeNull();
  });

  it('says the earlier send was saved when the data changed', () => {
    expect(repeatRejection(false, true)).toBe(
      'El envío anterior sí quedó guardado, así que este no se registró. Revíselo antes de guardar de nuevo.',
    );
  });

  it('says the earlier send was saved and then deleted', () => {
    const deleted = 'El envío anterior sí quedó guardado y después se borró, así que este no se registró. Guarde de nuevo si hace falta.';

    expect(repeatRejection(true, false)).toBe(deleted);
    expect(repeatRejection(false, false)).toBe(deleted);
  });
});
