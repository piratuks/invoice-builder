---
slug: /changelog
title: Changelog
---

## [DATE], version 3.5.0

New features & improvements

- Added an optional business setting to share suggested invoice numbers across that business's clients, including duplicates and quote conversions. Quotes keep their own sequence; existing businesses retain per-client numbering by default, existing invoices are not renumbered, and manually entered numbers are not checked for duplicates across clients.
- Added PDF receipt downloads for fully paid invoices. The receipt uses the invoice's selected language and PDF styling, shows the invoice items and totals, lists recorded payments and methods, and excludes attachments and custom layout sections.

## 2026-12-21, version 3.4.0

New features & improvements

- Check for newer releases after a database is selected without downloading; show a dismissible notice once per release, with desktop downloads started from Settings and web/Docker updates left to the administrator.
- Added an optional client purchase order number, or Order number, to invoices. The field appears on PDFs, is preserved when duplicating invoices or converting quotes to invoices, and is exported as EN 16931 BT-13 (`cac:OrderReference`) in UBL/PEPPOL and XRechnung XML.
- Updated e-invoice reference validation so PEPPOL can use either the buyer reference (BT-10) or the order number (BT-13), while XRechnung continues to require the buyer reference (Leitweg-ID).
- Added an Aged receivables table to Reports, grouped by currency and due-date age, including outstanding balances outside the selected report period.
- Kept the selected report currency when filters change and included currencies that contain debts outside the selected period.

Bug fixes

- Fixed reopening partly paid invoices or turning off the paid status to change them to paid instead of partially paid, including invoices with surcharges.
- Fixed item descriptions missing from UBL/PEPPOL and XRechnung XML exports. Saved item descriptions are now emitted as XML-escaped `cbc:Description` elements in each invoice line.

Additional

Help shape the future of Invoice Builder

With this release, I'm launching a short user survey
to better understand how Invoice Builder is used
in real business workflows.

I'm also exploring an optional Professional Edition
focused on invoicing automation.

- [User survey](https://tally.so/r/M1OjbA?source=release)
- [Invoice Builder Pro interest](https://tally.so/r/q5B8bG?source=release)

The existing Community Edition will remain free and open source.

Thank you for your continued support!

## 2026-12-10, version 3.3.1

Bug fixes

- Fixed UBL/PEPPOL quantity export for fractional item quantities, preserving four decimal places so quantities remain consistent with line amounts and price precision.
- Fixed UBL/PEPPOL bank details emitting an empty `FinancialInstitutionBranch` element when no SWIFT/BIC code was provided.
- Fixed PostgreSQL date reads shifting invoice, due, and payment dates in non-UTC process time zones. PostgreSQL sessions and `TIMESTAMP` columns now use UTC consistently, preventing repeated backup and restore operations from moving dates.
- Fixed UBL/PEPPOL/XRechnung rounding for invoice discounts and tax-inclusive lines, ensuring line shares, allowances, totals, and per-VAT amounts add up consistently and that zero-value line totals can still represent a fixed discount correctly.
- Fixed Reports counting paid and closed invoices as overdue; only open invoices past their due date are now included in the overdue count.
- Fixed stale web/Docker sessions blocking database selection after a browser restart. The app now lets you choose a database without reusing the previous workspace.
- Improved XLSX import type handling based on downloaded templates, including numeric values for text fields and numeric or textual boolean values; clarified that legacy `.xls` files are not supported.

## 2026-11-13, version 3.3.0

New features & improvements

- Added optional text alignment controls for business information and invoice metadata in V1/V2 layouts and the V2 Visual Builder.
- Added optional item descriptions below invoice and quote item names, disabled by default. Descriptions are saved with each item line, supported by style profiles and presets, and can continue across PDF pages when a row exceeds one page.

Bug fixes

- Fixed UBL/PEPPOL/XRechnung document totals rounding independently and producing amounts that failed validation; totals are now derived consistently from rounded line, allowance, tax, and prepaid amounts.

## 2026-10-26, version 3.2.1

Bug Fixes

- Fixed Linux updater manifests to match the final repacked AppImage checksum and size, without advertising a discarded embedded blockmap.
- Added the macOS ZIP archive required for in-app updates alongside the DMG installer.
- Display localized updater failures instead of leaving update checks or downloads silently stuck.

## 2026-10-26, version 3.2.0

New features & improvements

- Added Czech language support.
- Allowed forward slashes in bank account numbers to support Czech domestic formats such as `273195763/0300`.

## 2026-10-02, version 3.1.2

New features & improvements

- Reorganized the renderer, desktop, webserver, core, and shared contracts into dedicated workspaces.
- Published a public documentation website (Docusaurus) at [piratuks.github.io/invoice-builder](https://piratuks.github.io/invoice-builder/), auto-built and deployed to GitHub Pages on every push to `main`, with guide pages reorganized into flat per-screen docs and dedicated screenshot/example asset folders.

Bug fixes

- Fixed the packaged Windows/Linux/macOS desktop app failing to start with "Cannot find module 'sqlite3'", caused by the packager silently excluding all `node_modules` from the build and the native `sqlite3` binary not being unpacked from the app archive.

## 2026-09-30, version 3.0.4

Bug fixes

- Fixed PDF item-table columns reserving excessive space for short item names by dynamically allocating flexible width based on item and custom-field content.

## 2026-09-29, version 3.0.3

New features & improvements

- Added AppImageUpdate-compatible update metadata to Linux AppImages and publish the matching `.zsync` files with each release.

Bug fixes

- Lowered the Linux AppImage glibc requirement by building native dependencies against Ubuntu 20.04.

## 2026-09-29, version 3.0.2

:::warning[Upgrade note]

Version 3.0.2 initializes new databases from a consolidated schema and no longer includes the historical migration chain. Existing databases must already have completed migrations through version 2.10.0. Back up databases before upgrading; databases with incomplete migrations are not upgraded by this release.

:::

New features & improvements

- Migrated the renderer data layer to Redux Toolkit Query for shared caching, loading states, error handling, and cache invalidation.
- Added quick client creation directly from the invoice and quote client selector, with automatic selection of the newly created client.
- Centralized Electron, webserver, Docker, and frontend environment configuration, documented supported variables, and exposed PostgreSQL pool and webserver session lifecycle overrides in Docker Compose.

Bug fixes

- Fixed AppImage compatibility with older supported Linux distributions by using a static runtime and compiling native dependencies against Ubuntu 22.04, preventing blank startup caused by an incompatible `sqlite3` glibc requirement.

## 2026-09-22, version 2.10.0

New features & improvements

- Added automated test coverage reaching at least 80% overall.
- Added isolated multi-session database contexts for web/Docker mode, including server-issued `HttpOnly` cookie sessions, per-database session/workspace metadata, automatic session cleanup, and PostgreSQL pool lifecycle management.

Bug fixes

- Fixed the PDF preview flickering/remounting on every invoice or customization change by dropping the per-render `key` on `PDFViewer` and keeping the current preview visible until newly loaded assets are ready.
- Fixed a `Buffer is not defined` error from `@react-pdf/layout` in the renderer by adding a minimal `Buffer.isBuffer` polyfill, relaxed the CSP `script-src` to `wasm-unsafe-eval` to support it, and fixed a browser console warning ("Blocked aria-hidden on an element because its descendant retained focus") shown when opening the image crop dialog or the filter drawer by blurring the triggering button/input before the modal opens.
- Fixed an intermittent "database not initialized" / "failed to initialize" error when opening a database in web/Docker mode, caused by overlapping database initialization requests racing on the shared connection; initialization is now serialized on the backend and duplicate open requests are ignored on the frontend while one is in progress.
- Fixed web session security by rate-limiting authorization attempts and preventing session tokens or PostgreSQL connection data from being stored in browser-accessible storage.

## 2026-09-16, version 2.9.0

New features & improvements

- Added receipt printing for invoices in web/Docker mode via the browser's own print dialog (e.g. "Save as PDF"), previously available only in the Electron desktop app.
- Added the V3 Visual Layout Builder for V1 and V2 layouts with visual editing, nested regions/rows/columns/grids, drag-and-drop, keyboard/menu fallbacks, undo/redo, schema limits, and embedded PDF preview.

## 2026-09-14, version 2.8.0

New features & improvements

- Added customizable V2 JSON layout schemas for page-level invoice composition with independent regions, sidebars, landscape orientation, recursive rows/columns/grids, configured sections, and controlled region overflow.
- Added V2 PDF pagination support for long item tables, repeated table headers, non-splitting item rows, and preserved layout snapshots for historical invoices and quotes.
- Added validation and documentation for customizable V2 layout schemas, plus PDF regression coverage and web/Electron smoke tests while retaining V1 layout schema compatibility.

Bug fixes

- Fixed the invoice layouts migration failing on re-run when the `layouts` table already existed but the `invoices.layoutId` column had not yet been added.
- Hid the "Print receipt" action in web mode, where native receipt printing is unavailable.
- Fixed the receipt print action showing for quotes; it is now restricted to invoices only.

## 2026-09-03, version 2.7.1

Bug fixes

- Fixed Monaco Editor workers failing to load in Electron and self-hosted production builds by allowing blob: and data: worker scripts in the Content Security Policy. This prevents the editor from displaying the raw Microsoft license header and restores layout editor functionality.

## 2026-09-03, version 2.7.0

New features & improvements

- Added Portuguese language support.
- Added a Layouts page for managing JSON-defined invoice and quote PDF compositions.
- Added validated layout JSON upload with support for section ordering, visibility, nested header rows and columns, spacing, block placement, payment sources, totals rows, watermark order, and item-table sizing.
- Added Classic, Modern, and Compact layouts as built-in layouts, with archived legacy-compatible layouts for existing documents.
- Added layout selection to invoice and quote page setup, with layout snapshots preserving the structure of historical documents.
- Added individual layout JSON export for reusing and transferring saved layouts.
- Added [LAYOUT.md](guides/layout-json.md), documenting the layout JSON structure, supported variations, usage, and limitations.

Bug fixes

- Fixed PostgreSQL migrations that previously failed.

## 2026-08-31, version 2.6.1

Bug fixes

- Fixed invoice item row numbers always showing "1" instead of incrementing per row.

## 2026-08-31, version 2.6.0

New features & improvements

- Added native receipt printing for invoices and quotes in Electron desktop mode, with compact 80mm paper rendering for retail checkout and POS-style printing.
- Allowing to clear the bank on an invoice/quote/style profiles.
- Added a "Log out" option in the sidebar to return to the database selection screen and switch databases without restarting the app.

Bug fixes

- Fixed uploaded signature images being stretched instead of preserving their original aspect ratio.

## 2026-08-26, version 2.5.6

New features & improvements

- Added AppImage support
- Added support for invoice surcharge (fixed amount or percentage-based).
  Surcharge behaves as a price adjustment, similar to discount:
  - Percentage surcharge is calculated from the subtotal after discounts.
  - Fixed surcharge is added directly to the subtotal.
  - Surcharge does not increase the taxable base (subtotal), as it acts like a shipping/handling/payment fee.
  - VAT is calculated only from the taxable line items, not from the surcharge amount.

Bug fixes

- Invoice number must be unique per (businessId, clientId, invoiceType).

## 2026-08-10, version 2.5.5

Bug fixes

- Invoice number must be unique per (businessId, clientId).

## 2026-07-02, version 2.5.4

New features & improvements

- Preserve leading-zero invoice number width when auto-generating the next sequence (including duplicate flow), so exported filenames sort predictably in alphabetical order

## 2026-07-02, version 2.5.3

Bug Fixes

- Fixed invoice sequence handling to stay scoped per business and client, including correct fallback sequencing when duplicating invoices without an existing sequence row
- Fixed phone number length limits for businesses and clients.
- Fixed validation helper messages for PEPPOL endpoint fields and country code fields in businesses and clients.

## 2026-06-15, version 2.5.2

New features & improvements

- Allowing brackets ( and ) in phone number validation
- Allowing spaces in phone numbers
- Visual improvement for invoice sidebar (showing invoice number and changed how archived represented)
- Taxes percentage now allows decimal/float value
- Add ability to filter invoice via paidAt date for reporting. However this applied only for new invoices. Invoices created/updated from 2.5.2 version

Bug Fixes

- Fixed Logo/Watermarks for invoices. Previously it was breaking layout. The issue was only via web/docker.

## 2026-03-31, version 2.5.1

Bug Fixes

- Fixed issue which prevented to toggle off XRechnung (UBL 2.1) XML support feature

## 2026-03-04, version 2.5.0

New features & improvements

- Dynamic allocation of price to individual items, including the ability to change item prices when creating an invoice
- XRechnung (UBL 2.1) XML support: download standalone XML file

Bug Fixes

- Fixed an issue where the dirty confirmation appeared incorrectly on small screens
- Fixed an issue where invoices with custom fields were incorrectly marked as dirty

## 2026-03-04, version 2.4.2

Bug Fixes

- Fix for dirty confirmation after saves. It was still not stable as not always log the state of dirty
- Fix for PDF table columns. The sizes of columns will be more dynamic

## 2026-03-03, version 2.4.1

Bug Fixes

- Hotfix for dirty confirmation

## 2026-03-03, version 2.4.0

New features & improvements

- Improved creation from presets. Showing searchable presets right away instead of opening new modal
- Implemented confirmation for dirty records before leaving the page and before selecting a different item
- Implemented persistent filters / search / sort

## 2026-03-02, version 2.3.0

New features & improvements

- Official Docker prebuilt image published
- UBL Peppol XML support: download embedded XML alongside the PDF, or as a standalone XML file

Bug Fixes

- Fixed an issue where incorrect financial totals were shown when using both discounts and per-item taxes. Previously, taxes were calculated before applying the discount in this scenario. The system now correctly allocates the discount first and then calculates taxes on the adjusted item amounts

## 2026-03-01, version 2.2.2

Bug Fixes

- Fixed an issue that could prevent invoice creation when using docker and not providing "Bank"

## 2026-02-28, version 2.2.1

Bug Fixes

- Fixed an issue that could prevent invoice creation when using presets that include a style profile without a default font family set

## 2026-02-23, version 2.2.0

New features & improvements

- Updated signature representation and added a customizable "Authorised signatory" label
- Loosened bank "Account number" validation to support various international formats
- Added "Account Holder" and "Sort Code / Sort Order" fields, which are now included in the PDF if provided.
- Introduced a new Presets menu item, allowing users to predefine Invoice/Quote data
- Reorganized navigation: Presets and Style Profiles are now grouped under a new Templates section

## 2026-02-19, version 2.1.1

Bug Fixes

- Hotfix for customization dropdown. Removing visible overlay when dropdown is open
- Fixing "Bordered" table layout. Some borders were overlapping

## 2026-02-19, version 2.1.0

New features & improvements

- Automatically prefill issue date
- Automatically prefill invoice numbers
- Font family selection added. Supported fonts: Helvetica, Times-Roman, Courier, Roboto, Inter
- Ability to customize invoice / quote labels to custom text

## 2026-02-13, version 2.0.2

Bug Fixes

- Fixed an issue where invoice modals could render behind other UI elements due to an incorrect `z-index`

## 2026-02-12, version 2.0.0

New features & improvements

- Added dedicated VAT fields for both businesses and clients
- Introduced validations for custom header sections (now visible in the UI)
- Implemented pre‑filling of custom header section data from the last used configuration when selecting an existing one (including sort order and alignment)
- Added a tooltip explaining why the Save button is disabled when an invoice or quote is invalid
- Added a visual "\*" indicator to highlight required fields in invoices and quotes
- Added collapsible sections to the main menu, allowing related items to be grouped for a cleaner and more organized navigation experience
- Introduced Banks as the new source of payment information - breaking change:
  - The previous Business → PaymentInformation field is now considered legacy and becomes read‑only
  - Invoices and quotes created prior to this release will continue using the legacy field to preserve existing data; these documents will also retain the legacy Classic, Modern, Compact layouts
  - All newly created invoices and quotes must use the new Banks payment information structure

Bug Fixes

- Fixed an issue where the Save button appeared active for empty invoices/quotes

## 2026-02-09, version 1.7.0

New features & improvements

- PostgreSQL support added. Users can now choose between a local SQLite database file or connecting to a PostgreSQL server.
- Custom header sections are reused per invoices/quotes
- Added the ability to reorder invoice item table columns, including custom fields, via drag-and-drop. Users can now fully customize the column order in the invoice table, and the changes are reflected in both the UI and exported PDFs.
- Customization layout improvements

Bug Fixes

- Fixed an issue that prevented the “Forget recent databases” action from clearing the full list. Previously, it would forget entries only up to the last one, leaving the final database entry undeleted.
- Fixed a problem that caused invoice creation to fail when a custom field was included during creation.
- Corrected styling inconsistencies where custom field values were incorrectly using table header formatting.

## 2026-02-04, version 1.6.0

New features & improvements

- Added Docker support for seamless self‑hosting and deployment flexibility
- Separated snapshot data into dedicated tables to reduce invoice‑table complexity and improve maintainability
- Added the ability to show quantity, unit, and row number in the PDF item table
- Added support for custom header sections and custom values in the PDF item table

Bug Fixes

- Resolved an issue where style profiles created from the PDF live preview were not being populated correctly

## 2026-01-29, version 1.5.0

New features & improvements

- Technical depth has been removed to simplify the customization workflow
- Style profiles are now available for invoices and quotes, enabling quick, consistent theming.

## 2026-01-28, version 1.4.0

New features & improvements

- Signature can be either uploaded or drawn. Previously it was only possible to draw.
- Simplified DataURL generation by replacing fromUint8Array with the unified uint8ArrayToDataUrl API.

Bug Fixes

- Fixed issues with report filters where some presets (e.g. This Year, This Quarter) were limited to the current date instead of the full period.
- Fixed a potential error when resizing the invoice builder inside the signature modal.
- Fixed an issue where very large image attachments were being cut off during upload, even when scrolling was enabled.

## 2026-01-22, version 1.3.0

New features & improvements

- Added German language support
- Improved Reporting UI (currency selection dropdown instead of listing all currencies)
- Added the ability to apply a handwritten signature to PDF invoices

Bug Fixes

- Fixed an issue with Invoice Excel export

## 2026-01-12, version 1.2.1

Bug Fixes

- Fixed macOS build.

## 2026-01-08, version 1.2.0

Bug Fixes

- Fixed incorrect translations under the Invoice Status filter.
- Fixed Quantity field error not showing the correct value.
- Fixed Shipping Fees field error not showing the correct value.
- Fixed Closed state incorrectly showing overdue status.
- Fixed Normal watermark not appearing on attachments.
- Fixed Legend in reporting: vertical layout now fits when there are many items.
- Fixed Attachments layout to wrap correctly.
- Fixed Date fields: allow removing value if not required; delete keyboard button no longer triggers errors.
- Fixed Import/Export JSON functionality.
- Fixed Report aggregation to respect date filter.
- Fixed layout issue for invoices on smaller screens.

UX / Interaction Improvements

- Delete now deselects the previous item and shows the correct selection.
- Add New immediately selects the new item after saving.
- Duplicate invoices/quotes now select the newly created item automatically.
- Reports: custom dates are now required.
- Add new items appear at the top instead of the bottom of the list.
- Delete shows a confirmation prompt.
- First screen scroll style is now consistent across all pages.
- Date fields now allow selecting month, similar to year selection.

Functional Updates

- Invoice uniqueness now enforced on: (business ID, and invoice number combined with suffix and prefix).
- Renamed Invoice Number Suffix and Prefix Snapshot columns to clarify they are not snapshots.
- Ghost data cleanup.
- Invoice/Quote translations now allow selecting a language, instead of always using settings language.

Performance / Reporting

- Reports performance improved.

## 2026-01-07, version 1.1.4

Bug Fixes

- Fixed the More Actions dropdown so it hides after an action is selected
- Fixed the Delete action to deselect the previously selected (deleted) item

## 2026-01-07, version 1.1.3

Bug Fixes

- Fixed attachment URL issue.
- Fixed image remove icon visibility over the crop modal (z-index issue).
- Fixed crop modal to allow changing the aspect ratio.
- Stabilized pdf preview to ensure consistent attachment display in PDFs.

## 2026-01-07, version 1.1.2

Bug Fixes

- Export pdf which is empty contained undefined parts in the file name
- Overdue showed always even on paid
- Duplicating was setting issuedAt as current date instead of copying it
- Corrected reporting calculations to properly respect selected date range filters

## 2026-01-06, version 1.1.1

PDF Preview Bug Fixes

- Fixed a UI issue that caused a break when adding a new invoice in preview mode with a logo present.

## 2026-01-06, version 1.1.0

New features & improvements

- Added French language support (translations provided by the community)
- Quantity now supports decimal values (up to 3 decimal places)
- macOS support
- Partial payment status fix - invoices and quotes no longer remain marked as “partial” after all payments are removed.

## 2026-01-02, version 1.0.7

PDF Preview Bug Fixes & Improvements

- Fixed an issue where the Payment Information label did not respond correctly to the upper/lower case toggle
- Added missing translations for the Lithuanian (LTU) language
- Improved the look and feel of layout options for a more consistent user experience
- Watermark, Paid Watermark, Attachments, and Business Logo are now correctly included in the generated PDF files. (Previously, these elements were visible only in the live preview)

## 2025-12-30, version 1.0.5

Initial release with the following functionality

- Create and manage Invoices and Quotes
- Full offline-first operation with local SQLite database
- Business, Client, Item, Category, Unit, and Currency management
- Multi-currency support per invoice/quote
- Discounts (fixed & percentage), shipping fees, and flexible tax options
- Partial payments and balance tracking
- PDF generation with live preview and customization (layout, colors, fonts, logo size)
- Attachments support in PDFs
- XLSX import/export for most entities
- Full database backup & restore
- Export all data to JSON
- Reports with aggregated data and charts
- Light & dark mode
- Language support: English & Lithuanian
- Customizable numbering, formatting, and file naming
- Windows & Linux builds
- Invoice/Quote state tracking (unpaid, partially paid, paid, closed; quote open/closed)
- Automatic snapshotting of business, client, item, and currency data for historical accuracy
