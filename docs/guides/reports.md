---
title: Reports
---

# Reports screen

The **Reports** screen provides an overview of **aggregated financial data grouped by currency** for a selected period. It can be chosen to take into account either the issued date or the paid date for reporting.

![Reports currency 1](images/report-currency-view-1.jpg)
![Reports currency 2](images/report-currency-view-2.jpg)

## Aged receivables

The **Aged receivables** table shows what clients still owe **today** in the selected currency, by how late each invoice is. Clients with the oldest debt come first, so the top of the table is where to start chasing.

| Column                | What it contains                                             |
| --------------------- | ------------------------------------------------------------ |
| **Not yet due**       | The due date is today or later                               |
| **1–30 days late**    | The due date passed 1 to 30 days ago                         |
| **31–60 days late**   | The due date passed 31 to 60 days ago                        |
| **61–90 days late**   | The due date passed 61 to 90 days ago                        |
| **Over 90 days late** | The due date passed 91 or more days ago                      |
| **No due date**       | The invoice has no due date, so it cannot be counted as late |
| **Total**             | The sum of all the columns                                   |

- Each amount is the remaining balance: the invoice total minus the payments recorded on it.
- **Unpaid** and **Partially** paid invoices are included, also when they are archived. **Paid** and **Closed** invoices and quotes are not.
- An overpaid invoice is left out. It does not reduce what is owed on other invoices.
- The period and the issued/paid date filters do **not** apply to this table.

:::info
The total can differ from the **Outstanding** card. That card covers only the selected period and includes the unpaid part of closed invoices.
:::

## Filters

You can filter reports using:

- **Predefined periods** (e.g. this month, last year)
- **Custom date ranges**

![Reports predefined filters](images/report-filters-predefined.jpg)
![Reports custom filters](images/report-filters-custom.jpg)
