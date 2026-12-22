---
title: Businesses
---

# Businesses screen

The **Businesses** screen allows you to **create, read, update, and delete (CRUD)** business data.

You can also:

- **Filter** businesses by various criteria
- **Import** and **export** businesses via XLSX

:::info
XLSX import/export does **not** include business logo data.
:::

This screen follows the shared [Common Screen Patterns](./common-patterns.md) for editing, filtering, sorting, and import/export. Only what's unique to Businesses is covered below.

## Adding a Business

Click the **Add** button at the bottom to open a modal where you can:

- Enter business information
- Upload a logo (crop and adjust as needed)

:::warning
Maximum file size: 2 MB
:::

![Businesses creation](images/business-creation.jpg)

### Invoice numbering

By default each client of a business has its own number sequence, so two clients can both receive invoice `1`. Turn on **One invoice number sequence for all clients** to use one invoice sequence across the clients of that business for suggested numbers, duplicates, and quote conversions. A number you type yourself is saved as entered and is not checked against other clients, so it can repeat a number another client already has. Quotes keep a sequence of their own in both modes, and each business has its own sequences.

- Turning it on continues after the highest number the business has used, so a suggested number never repeats one already in use.
- Turning it off again continues each client's sequence after that client's last number.
- Existing invoices keep their numbers. The setting only changes the number suggested for new invoices, duplicates and converted quotes.

## Editing / deleting a Business

Each business item also shows the number of invoices and quotes created with it (quotes count is hidden if the layout is disabled in settings).

![Businesses list](images/business-list.jpg)

## Filters

![Businesses filters](images/business-filters.jpg)

## Sorting

![Businesses sort](images/business-sort.jpg)

## Import & Export

![Businesses import/export](images/business-import-export.jpg)
