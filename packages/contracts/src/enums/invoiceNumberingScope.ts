/** Which invoices share one number sequence. */
export enum InvoiceNumberingScope {
  /** Each client of a business has its own sequence (the original behaviour). */
  client = 'client',
  /** All clients of a business share one sequence. */
  business = 'business'
}
