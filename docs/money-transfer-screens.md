# Money transfer React screens

The Money Transfer entry under More Services now opens the supplied money-transfer design. The import contains 63 screens from `NukhbaPay_Kiosk_Design (2).zip`, including its More Services layout. React renders the SVG elements and owns navigation, forms, focus, session handling and state. There is no iframe, injected HTML, or execution of code bundled in the ZIP.

## Preview

From the workspace root:

```powershell
cd frontend
node node_modules/vite/bin/vite.js --configLoader native --host 127.0.0.1 --port 5173
```

- Kiosk: `http://127.0.0.1:5173/kiosk` → More Services → Money Transfer.
- All transfer screens: `http://127.0.0.1:5173/kiosk?preview=1&screen=mt_start`.

Sample preview is explicitly labelled as fictional. Use the screen selector to review every layout and the Simulate an outcome controls for external-result states. Sample fields are editable through native dialogs. The supplied sample quote uses India, INR, a sample rate of 22.5 and a sample AED 10 fee. These are design fixtures, never live prices. No backend requests, real identity approval, payment collection, transfer submission, printing or receipt delivery occur in sample preview. Ending a sample session clears edited values.

The normal kiosk flow uses the real sandbox API for configuration, customer session status, OAuth initiation and session end only. A missing backend no longer replaces the whole flow with an unavailable card: the supplied entry screens remain visible, and the UAE PASS action explains service availability. After a verified sandbox callback the UI stops at identity-confirmed/KYC-pending. Missing document dates and address are never filled from the design's sample values. Scanner and document sharing remain unconfigured. Payments and transfers remain disabled. Staff Auth0 is unchanged.

The callback remains `https://staging.nukhbapay.com/kiosk-api/remittance/verify`. Live UAE PASS browser approval must use the staging HTTPS origin; a local visual preview does not register a different callback or bypass backend origin checks.

## Validation

```powershell
npm.cmd run typecheck
npm.cmd run test:kiosk-transfer
node node_modules/vite/bin/vite.js build --mode kiosk --configLoader native
npm.cmd run test:kiosk-transfer:browser
```

The browser check uses a hidden installed Edge instance and a local synthetic HTTP server. It blocks external DNS, renders all 63 screens, checks new-customer navigation and editable fields, verifies the existing More Services entry and unavailable-backend behavior, and confirms that a verified identity cannot call quote/payment/transfer APIs. Screenshots and the result record are saved under `.local/transfer-browser/`. No external account is used.

The layout data is lazy-loaded when entering Money Transfer. Nine repeated images are deduplicated into flat `/kiosk-assets/mt-image-*` assets compatible with the existing backend asset loader. Asset license notices are retained alongside them. The source archive hash and imported assets are recorded in `src/kiosk/transfer-design-provenance.json`.

To regenerate data, run only the repository's importer with the archive path:

```powershell
python scripts/import-money-transfer-design.py "C:\Users\Admin\Downloads\NukhbaPay_Kiosk_Design (2).zip"
```

The importer treats the ZIP as data, validates SVG elements and image references, strips inline styles, rejects executable attributes and external image sources, and does not run any archive scripts. The sample layouts are imported separately from the existing non-transfer kiosk design.
