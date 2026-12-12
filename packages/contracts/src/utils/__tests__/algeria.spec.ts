import { describe, expect, it } from 'vitest';
import { amountInAlgerianFrenchWords, calculateAlgerianFiscalStamp } from '../algeria';

describe('Algerian fiscal stamp', () => {
  it('applies the exemption threshold, minimum, and progressive rates', () => {
    expect(calculateAlgerianFiscalStamp(300)).toBe(0);
    expect(calculateAlgerianFiscalStamp(301)).toBe(5);
    expect(calculateAlgerianFiscalStamp(30_001)).toBe(451.5);
    expect(calculateAlgerianFiscalStamp(100_001)).toBe(2_020);
  });

  it('rounds the stamp base up to the next hundred dinars', () => {
    expect(calculateAlgerianFiscalStamp(10_001)).toBe(101);
  });
});

describe('Algerian amount in French words', () => {
  it.each([
    [0, 'Zéro dinar algérien'],
    [1, 'Un dinar algérien'],
    [71.01, 'Soixante et onze dinars algériens et un centime'],
    [80, 'Quatre-vingts dinars algériens'],
    [1_191.99, 'Mille cent quatre-vingt-douze dinars algériens']
  ])('converts %s DZD', (amount, expected) => {
    expect(amountInAlgerianFrenchWords(amount)).toBe(expected);
  });
});
