# Verification record / 검증 기록

Date: 2026-10-10. This record describes the private selected six-game snapshot. It is a technical review, not a legal clearance certificate.

| Check | Result |
| --- | --- |
| Portal language selection at 360, 390 and 1280 px | English/Korean switch, reload persistence, accessible selector, no horizontal overflow |
| AI studio and member pages | Password/nickname and user-written text preserved; operator policy and product names preserved |
| Six selected game start screens at 390 and 1280 px | English UI loaded, no JavaScript errors or horizontal overflow |
| Studio modal at 360 and 1280 px | Selector remains accessible inside modal; unsaved field survives both language switches |
| Saved custom portal | UI module added when served; original file and typed input preserved |
| AI reply-language unit checks | English/Korean routing, limited correction, failed correction fallback, code/artifacts preserved |
| Native WinForms language checks | Controls/menu switch both ways, dynamic labels update, typed input preserved, preference reload and URL language tested |
| Installer UI compilation and English snapshots | License/options/progress/completion screens compile and display English |
| Authorized licensed installer build | Full build passed: 64 valid activation vectors and 128 cross-product rejection vectors; issuer source excluded; three default games |
| PowerShell syntax | Installer build, deployment and tray scripts parsed without errors |
| Installer default game verification | Ludo, Mahjong Solitaire and Block Puzzle remain the three default games |
| Help/privacy capture verification | Prepared release manual contains no captured personal data images |
| Bundled third-party content | Twelve three.js files matched official r170 content, allowing local import-path changes; Node.js notice matched v24.14.0 |
| File rights inventories and release selection | Checked by tools/verify-public-release.cjs |
| Secret scans | Prepared directory and new Git history scanned with redaction; no detected secrets in the selected release |

Browser regression commands:

~~~powershell
$env:ARCADE_PUPPETEER = 'C:\QA\node_modules\puppeteer-core'
$env:CHROME_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
$env:ARCADE_TEST_PORT = '18570'
$env:ARCADE_TEST_OUTPUT = 'C:\QA\BillionArcade-results'
node tests/i18n/browser.cjs
node tests/i18n/reply-language.cjs
~~~

Start a source development server with separate unused PORT, ADMIN_PORT and ACCOUNT_PORT values; the browser script expects administrator PORT + 1 and member PORT + 3. Keep generated results outside the release tree.

Limitations: these checks do not test real payment processing, a live LLM subscription, every game state, every OS locale or an installation on every clean PC. Current builds retain device activation and require the private authorized issuer environment. The original private repository intentionally keeps additional games and old history; the release selection audit does not apply to that full archive.

추후 공개 전에 [NEXT_PUBLIC_RELEASE.md](NEXT_PUBLIC_RELEASE.md)에 따라 라이선스 기능 제거와 재검증을 완료하세요.
