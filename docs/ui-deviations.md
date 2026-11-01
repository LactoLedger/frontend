# UI deviations from docs/ui_design.html

The prototype is a design reference, not a contract. Where the built screen differs on purpose, it is listed here.

## Aggregator dashboard (REQ-FUNC-AUTH.4, `/aggregator/dashboard`)

- **Four KPIs, but not the prototype's four.** No "Registered Farmers" card (it would need a Farmer count the aggregate contract does not offer). The Collection Center count is only the table caption ("N Collection Centers", the server's `meta.total`). The cards are: Total volume (litres), Average Fat% / SNF%, Payout earned, Disbursed (with a "Reversed" line; paid and reversed are never netted).
- **Per Collection Center, not per region.** The bar chart and the table have one row per Collection Center. Region is a plain column; there is no region grouping (that would need client sums).
- **System font.** The prototype's inline Manrope is not used (no web fonts).
- **No abbreviations and no currency.** The prototype's "218,4K L" and "LKR 32.6M" become full values padded to two places ("4461.50"); no currency symbol (open question #20).
- **No icon.** The prototype's drill-down note is replaced by a footnote: "No per-Farmer record is available on this dashboard by design. Figures are totals per Collection Center."
- **Added:** a Period select, the resolved period text, pagination, and the loading, error, offline and empty states.
