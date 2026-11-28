# UI deviations from docs/ui_design.html

The prototype is a design reference, not a contract. Where the built screen differs on purpose, it is listed here.

## Aggregator dashboard (REQ-FUNC-AUTH.4, `/aggregator/dashboard`)

- **Four KPIs, but not the prototype's four.** No "Registered Farmers" card (it would need a Farmer count the aggregate contract does not offer). The Collection Center count is only the table caption ("N Collection Centers", the server's `meta.total`). The cards are: Total volume (litres), Average Fat% / SNF%, Payout earned, Disbursed (with a "Reversed" line; paid and reversed are never netted).
- **Per Collection Center, not per region.** The bar chart and the table have one row per Collection Center. Region is a plain column; there is no region grouping (that would need client sums).
- **System font.** The prototype's inline Manrope is not used (no web fonts).
- **No abbreviations and no currency.** The prototype's "218,4K L" and "LKR 32.6M" become full values padded to two places ("4461.50"); no currency symbol (open question #20).
- **No icon.** The prototype's drill-down note is replaced by a footnote: "No per-Farmer record is available on this dashboard by design. Figures are totals per Collection Center."
- **Added:** a Period select, the resolved period text, pagination, and the loading, error, offline and empty states.

## Staff shell, Intake form and Saved Intakes (REQ-NF-USAB-4.1, 4.2, 4.3, REQ-NF-RELY-5.1)

- **CSS cascade layers.** Element rules (`a`, `button`, `main`) live in `@layer base` and `.btn*`, `.card`, `.field-*` in `@layer components`, so Tailwind utilities override them (an unlayered rule beats every layer). Visible changes: the Log out / Sign out button is transparent in the dark sidebar from `md` up (it was a white button); the 403 and 404 buttons get their intended `px-6`; the Farmer and Aggregator login cards show the 4 px primary top border; children of `main` with an `mt-*` utility use it instead of the default 0.75rem gap. Other `btn`, `card` and `field-input` usages carry no conflicting utilities and look the same.
- **Fixed sidebar from `md` up.** The sidebar is `sticky` and viewport high; brand and Collection Center on top, nav in the middle (it alone scrolls on short screens), Online chip, queue badge and Log out at the bottom. The window stays the scroll container (the `#saved-intakes` link still works). The phone top bar and bottom nav are unchanged. The prototype has no fixed sidebar.
- **Intake form.** Card padding is `p-4` on phones, `p-6` from `sm`. Milk volume, LR and Fat % share one grid (two columns from `sm`), so Fat % is as wide as Milk volume. In the Farmer combobox the Change button stacks under the input below 26rem and the input never shrinks below its content. Record another Intake and the Saved Intakes buttons are full width on phones.
- **Saved Intakes pagination (not in the prototype).** Client-side only (the data is the IndexedDB queue). Page sizes 5, 10, 20 (default 5). Order: needs attention first, then other unsent (waiting, sending, held for another Collection Center), then sent; newest first in each group. Controls are hidden when 5 or fewer records exist. "Retry sync" still acts on every waiting record, not only the visible page.
