# Installing and updating vLQMS web on a shop PC / server

## Quick guide for the support team
In the installed folder open `deployment`, double-click **`Install-vLQMS.cmd`**, click *Yes*, then type a number:

| Number | What it does |
|---|---|
| **1** Install / Repair | First time on a PC, or when something is wrong. |
| **2** Stop all, then start again | Stops the service and the print bridge, waits, starts them again when you press Enter. Use it when printing or the site hangs. |
| **3** Update | Stops everything, waits while you **copy the new .zip contents over the folder** (Yes to replace all), press Enter: it updates the Python packages, starts and checks. |
| **4** Uninstall | Removes the service and firewall rule (files, `.env`, data and logs stay). |
| **5** Check status | Service, port, health and database. |

Never empty the installed folder before copying: `backend\.env`, `backend\data` and `backend\uploads` are not in the zip.

## Make the package (development PC)
Stop the local backend if `RptBridge.exe` has to be rebuilt, then double-click `Make-Package.cmd`. The zip is written to `deployment\_package\`.

| Command | Zip |
|---|---|
| `Make-Package.cmd` | **UPDATE**: program, print programs, website, installer. No report files. |
| `Make-Package.cmd -RptFiles fmtQTN.rpt` | UPDATE plus the named report files. |
| `Make-Package.cmd -IncludeRpts` | UPDATE plus every report file (replaces the shop's own formats). |
| `Make-Package.cmd -Full` | **First install**: everything. |

`PACKAGE-INFO.txt` in the zip shows the source commit, report files and exe build times. The packager refuses development URLs, out-of-date exes and anything that looks like a secret.

## First install
1. Make the `-Full` zip and extract it on the server to a **local** disk, for example `C:\vLQMS`.
2. Run `C:\vLQMS\deployment\Install-vLQMS.cmd`, choose **1**. It installs Python 3.12, NSSM and the ODBC driver if missing, builds the environment, writes `backend\.env`, creates the `vLQMS` service and firewall rule, starts and checks it.
3. Double-click `backend\tools\preflight.cmd` (read only) and fix every FAIL line.
4. Open a printed address and finish **Database setup** on the sign-in page (back the shop database up first).

The SAP Crystal Reports 13 runtime (32-bit) is a manual install, needed to print the `.rpt` formats.

## Unattended
`Install-vLQMS.cmd -Mode Install -AppPath C:\vLQMS -Port 8001 -Unattended` (exit code 0 = healthy; `-DryRun` only reports). Modes: `Install`, `Restart`, `StopForUpdate`, `Update`, `Status`, `Uninstall`. `-Offline` uses `deployment\installers` and `deployment\wheels`; `-WithAiModel` adds the AI forecast packages. Logs: `backend\logs\`.

Manual steps and troubleshooting: `DEPLOYMENT.md`.
