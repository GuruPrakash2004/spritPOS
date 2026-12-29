# Report check: vLQMS.exe against the web app (29 Dec 2026)

Database `vLQMSLHOUSE`, read only. Web side: each report run on screen in Chrome. Windows side: the SQL and logic decompiled from
`App/vLQMS.exe`, with the same figures taken from the database. The exe's own screen was not opened.

## Mistakes found and fixed
| # | Where | Was | Now | Cause |
|---|---|---|---|---|
| 1 | Litres: Day-wise Litres, Daily Sales, Brand-wise litres, bills loaded from the database | 1-18 Nov sales: 106.5 L (every bottle counted as 750 ml) | 58.54 L | `db_store.py` read the volume from the package's name ("180 ML" did not parse); it now uses the package's Litres per bottle. Purchase bills used a fixed 0.75. |
| 2 | Daily Summary tiles | 12 Nov: Liquor Basic 0.00, Non-Liquor 33,260.00, while the grid below said the opposite | Liquor 33,260.00, Non-Liquor 0.00 | Tiles used the item group's Liquor flag; the desktop grid uses the item's LiqType |
| 3 | Profit Margin | No Item Group, Sales Rate, Profit % or group totals | Added (`reports/profit_margin.py`) | Columns of frmRptProMrg not built |
| 4 | Customised Reports, "Filter on" | Offered Exp Date, Bill Date, Ledger Name, Supplier Name, Item Group on every report; Ledger Name was silently ignored | Only filters the report can apply; hidden when it has none | Fixed list in `ReportsDashboard.jsx` |
| 5 | Report tables | Dates as 2026-11-12 | 12/11/2026 | `ReportShell.jsx` |

## Result per report
| Report | Verdict | Figures (web) | Period |
|---|---|---|---|
| Daily Summary | Fixed (2) | 5 bills, 33,260; opening 22,546, closing 22,516 bottles | 12 Nov |
| Stock Balance (Closing Balance Only) | OK | opening 22,609, issued 140, closing 22,469 | 1-18 Nov |
| Stock Ledger (100 Pipers 750 ml) | OK | opening 48, out 38, closing 10 | 1-18 Nov |
| Profit Margin | Fixed (3) | 142 bottles, purchase 1,67,626.71, sales 1,84,280.00 | 1-18 Nov |
| Stock Ageing (age ranges) | OK, same as desktop | 907 items, 22,479 bottles | 18 Nov |
| Stock Level (min / re-order / max) | OK | 2 items (26) / 1 item (10) / none | 18 Nov |
| Brand Wise | OK | purchased 2,89,254, sold 2,90,908 | 1 Apr - 18 Nov |
| Customised Reports (only Sales - Day Wise figures checked) | Fixed (4) | 2,04,333.00 | 1-18 Nov |
| Hourly Sales | OK | 5 bills, 30 bottles, 33,260 | 12 Nov |
| Daily Sales | Fixed (1, 5) | 29 bills, 142 bottles, 1,84,402 | 1-18 Nov |
| Day-wise Litres | Fixed (1) | 58.54 L | 1-18 Nov |
| Stock in Litres, Excise Stock | OK | 22,479 bottles, 6,897.604 L | 18 Nov |
| Drops Sales Summary | OK, same rule as desktop (see data notes) | 30 bottles, 33,260 | 12 Nov |
| Loyalty Report | Cannot check | no points recorded | 1-18 Nov |

## Not checked
Stock Balance's other three views and its rate options; other Customised Reports' figures; Package-wise Sales / Purchase; Loyalty Detail;
Item Rate History; Audit Trail; Drops Purchase, Petty Cash, Consolidated; General Ledger, Outstanding, Ageing; print (.rpt) layouts.

## Windows app behaviour that looks wrong (not copied, not changed)
- Profit Margin counts cancelled and deleted bills: 1-18 Nov it would give 153 bottles and 2,00,305.00 instead of 142 and 1,84,280.00.
- Sales - Day Wise (database definition, no condition) also counts them; the web follows the definition.
- Stock Ageing does not take sales off the age ranges, so the ranges add up to more than the closing quantity.
- Loyalty reads the view `vwRedeem`, which this database does not have.

## Data notes for the shop
- Only the group "NOT USED" is flagged as Liquor in Item Group Master, so Drops shows LIQUOR 0 and lists Whisky, Wine etc. separately.
- The stock rate table (`UtlStockRate`) is empty, so Stock Ageing values are 0.00.
- Litres stored in the stock list disagree with the package sizes (2.24 L for the 142 bottles sold 1-18 Nov). Reports that read them
  (Daily Summary closing litres, Stock Level in litres) may be off; not changed.

## Still open in the web app
- Loyalty: bills loaded from the database carry 0 points earned / redeemed, so the report would stay empty even with points recorded.
