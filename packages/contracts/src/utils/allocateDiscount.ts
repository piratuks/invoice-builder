/**
 * Splits an invoice-level discount (in minor units) across line amounts in
 * proportion to each amount. The discount is rounded to a whole minor unit and
 * the shares are whole minor units that always add up to it (largest remainder).
 * When the amounts add up to zero the discount is split evenly instead.
 */
export const allocateDiscount = (amounts: number[], discount: number): number[] => {
  const total = amounts.reduce((sum, amount) => sum + amount, 0);
  const target = Math.round(discount);
  const weights = total ? amounts : amounts.map(() => 1);
  const weightTotal = total || amounts.length;

  if (!weightTotal || !target) return amounts.map(() => 0);

  const exact = weights.map(weight => (weight * target) / weightTotal);
  const shares = exact.map(share => Math.floor(share));
  const remainder = target - shares.reduce((sum, share) => sum + share, 0);

  exact
    .map((share, index) => ({ index, fraction: share - shares[index] }))
    .sort((a, b) => b.fraction - a.fraction)
    .slice(0, remainder)
    .forEach(({ index }) => {
      shares[index] += 1;
    });

  return shares;
};
