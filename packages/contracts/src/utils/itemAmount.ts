import { DiscountType } from '../enums/discountType';

interface ItemAmountSource {
  quantity: string;
  discountType?: DiscountType | null;
  discountAmountCents?: string | null;
  discountPercent?: number | null;
  invoiceItemSnapshot?: { unitPriceCents: string };
}

const getGrossAmount = (item: ItemAmountSource): number =>
  Number(item.invoiceItemSnapshot?.unitPriceCents ?? 0) * Number(item.quantity);

/**
 * The discount an item carries itself, in whole minor units, for the whole
 * quantity. It never exceeds what the item costs.
 */
export const getItemOwnDiscount = (item: ItemAmountSource): number => {
  const gross = getGrossAmount(item);
  if (!item.discountType || gross <= 0) return 0;

  const discount =
    item.discountType === DiscountType.fixed
      ? Number(item.discountAmountCents ?? 0)
      : (gross * (item.discountPercent ?? 0)) / 100;

  return Math.min(Math.round(discount), gross);
};

/**
 * What an item costs after its own discount and before the invoice discount.
 * Subtotals, taxes and the invoice discount are all calculated from it.
 */
export const getItemAmount = (item: ItemAmountSource): number => getGrossAmount(item) - getItemOwnDiscount(item);
