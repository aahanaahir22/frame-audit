# Frame Audit

**Creative QA and revision-specific release approvals** · TypeScript, Next.js, PostgreSQL and Playwright.

Audit six ad placements, repair cropped or obscured content, and approve the exact artwork revision that will launch. The same audit engine powers the browser inspector and CLI release gate.

**[Try the demo](https://frame-audit.vercel.app/)** · [Watch the walkthrough](docs/media/frame-audit-walkthrough.mp4) · [See the engineering case study](https://frame-audit.vercel.app/case-study) · [Architecture](docs/architecture.md) · [Evaluation](https://frame-audit.vercel.app/review/evaluation) · [CI](https://github.com/aahanaahir22/frame-audit/actions/workflows/frame-audit.yml)

| Verified on labeled synthetic fixtures | Result |
|---|---:|
| Expected placement verdicts matched | 72/72 |
| Held-out placement verdicts matched | 24/24 |
| Repairable crops fixed and re-audited | 24/24 |
| Required-content failures missed | 0/48 |

[Reproduce the evaluation](docs/final-verification.md) · The public artwork and placement guides are fictional/simulated, not a live ad-platform launch.

[![NIGHT SIGNAL sample poster](public/night-signal.webp)](https://frame-audit.vercel.app/)

## Try it in 90 seconds

1. Select **Try the sample campaign**. Vertical Story clips required content, and Wide Pre-roll cannot fit the offer and disclaimer together.
2. For **Vertical Story**, select **Compare the Story fix**, compare the crops, and apply the suggestion. Select **Preview the wide fix** and assign the alternate artwork to **Wide Pre-roll**. All six placements are now ready under the simulated guides.
3. Select **Continue to simulated review** to carry the repaired artwork and crops across. Approve the simulated revision, then replace the disclaimer and inspect the comparison with Revision 1. You can also open the [guided approval demo](https://frame-audit.vercel.app/review?demo=1) directly with the repaired fixture.

Anyone can run the public demo without an account. The live review workspace uses named accounts, workspace membership, and protected evidence.

The two failures have different fixes. Smart Crop finds a crop that restores the required regions in Vertical Story. In Wide Pre-roll, the offer and disclaimer span more vertical space than the safe area can fit, so the demo needs alternate artwork. When the search finds no viable crop and geometry cannot prove a conflict, the engine requests a human review.

[Crop engine](lib/batch.ts) · [CLI gate](scripts/frame-audit.ts) · [Labeled fixtures](fixtures/review-evaluation.json) · [Approval and restore evidence](docs/final-verification.md)

## What it demonstrates

| Capability | Implementation |
| --- | --- |
| Placement QA | The same TypeScript engine powers the interactive inspector and CLI. It measures required region visibility against crops, safe areas, and overlapping masks. |
| Smart Crop | Ranks crop candidates, re-audits applied repairs, distinguishes provably impossible layouts from cases that need manual review, and supports alternative artwork. |
| Revision approvals | PostgreSQL snapshots pin artwork hashes, crop geometry, placement rules, and preview evidence. Decisions apply to one immutable revision. Reviewers can compare two authorized snapshots and inspect changed artwork, crop settings, region thresholds, pinned rules, and verdicts. |
| Release handoff | Standalone HTML reports and signed JSON receipts. The verifier checks approval, the pinned audit, and original artwork hashes. |

**Stack** · Next.js, TypeScript, React, Motion, PostgreSQL, Better Auth, Playwright, and Vercel.

## Measured results

| Synthetic evaluation | Result |
| --- | ---: |
| Expected placement verdict matched | 72/72 |
| Held-out verdict matched | 24/24 |
| Repairable crop fixed and re-audited | 24/24 |
| Required-content failures missed | 0/48 |
| Engine latency, median / p95 | 0.0203 ms / 0.1400 ms |

Latency covers a single-placement audit on the recorded test host. See the [labeled fixtures](fixtures/review-evaluation.json), [raw results](public/frame-audit-evaluation.json), and [release verification](docs/final-verification.md). NIGHT SIGNAL uses simulated guides. Google Responsive Display image dimensions are sourced from official documentation, and live overlay geometry remains unverified.

## Run locally

Use Node.js 24.

```sh
npm ci
npm run develop
npm test
npm run check
npm run build
npm run evaluate
```

Open the URL shown by Next.js. The production build uses the Next.js server runtime. Artwork in the anonymous workspace is decoded and stored locally in the browser. Accepted formats are PNG, JPEG and WebP, up to 15 MB, 12,000 px per side and 48 megapixels. Use **Upload creative** for a fresh campaign and **Upload variant** to replace the selected placement with a new asset. Use the placement selector to assign variants already in the campaign or leave a placement unassigned.

Draw normalized source regions, then use the lower-right handle to resize a selected region. An alternative is **Add centered region**, followed by pointer resizing. Mark each region required or optional and adjust any non-default required visibility threshold. Focus the crop and use arrows to pan or Plus and Minus to zoom. Shift increases the arrow step. All six placements rerun when an assignment, region or applied crop changes.

## Measure and repair

- A crop has the rule's aspect ratio and stays within its allowed source rectangle and zoom interval. Visibility uses the intersection of the region, crop and projected safe area, minus the union of occluding masks. Threshold comparisons use the numeric fraction. Display percentages are formatted separately.
- Smart Crop checks deterministic edge-aligned, centered and current-offset candidates at the current zoom and nine evenly spaced zoom values. For full-visibility required regions, it narrows candidate origins by intersecting their allowed safe-area intervals. It validates every candidate, ranks by total optional visibility, then less zoom and movement. It selects the best candidate in this bounded search.
- A placement is proven **Blocked** when the combined horizontal or vertical span of its full-visibility required regions exceeds the largest possible safe-area span on that axis. The proof is valid regardless of overlay positions. Other failed searches are **Review required**. For example, overlay-only conflicts can exceed the proof model.
- Rules and reported snapshots are versioned. Adding Square Feed 1.1 leaves version 1.0 available. The CLI validates supplied snapshots against the pinned registry entry. The default six NIGHT SIGNAL placements are authored simulations. The selectable Google rules document dimensions separately from unverified overlay geometry.
- **Export campaign report** downloads a standalone HTML report containing every applied preview, a preview of each available recommendation, failures, original dimensions, rules, normalized regions and machine-readable JSON. Download the embedded JSON directly from the report.

## CLI and release automation

```sh
npm run --silent audit -- --fixture initial > initial.json
npm run --silent audit -- --fixture repair > repair.json
npm run --silent audit -- --fixture ready > ready.json
npm run --silent audit -- --input campaign.json
npm run --silent benchmark -- 100
```

The exit codes are **0** for ready for review, **1** for a gate failure, and **2** for invalid input or execution errors. Input JSON matches the `Campaign` type in `lib/batch.ts`. Include the source dimensions and normalized regions for each asset, a pinned rule snapshot for each placement, the asset ID, and the normalized crop origin and zoom. The CLI can audit coordinates without loading the artwork. `lib/fixture.ts` is a complete input example, and the GitHub workflow in `.github/workflows/frame-audit.yml` demonstrates a gate and result artifact.

## Verified release

| Workflow step | Ready | Needs edit | Blocked | CLI exit |
| --- | ---: | ---: | ---: | ---: |
| Initial NIGHT SIGNAL | 4 | 1 | 1 | 1 |
| Apply the recommended Vertical Story crop | 5 | 0 | 1 | 1 |
| Assign the wide redesign | 6 | 0 | 0 | 0 |

Invalid fixture input returned exit 2. `npm test` covers the threshold boundary, overlapping masks, distinct clipping and occlusion, deterministic recommendations, bounded-search uncertainty, the geometric proof, version pinning, variants, validation and CLI parity. The production build and type check passed. The benchmark uses one six-placement fixture with four passing, one repairable and one impossible case. It measures validation, geometry, bounded search and summary only. The run count, environment and raw timings are in [benchmark.json](docs/benchmark.json).

Chromium checks exercised the browser workflow at desktop and mobile widths, crop animation and comparison, the optional redesign, malformed and valid uploads, region labeling and refresh persistence. The browser-generated report contained six applied previews, and its embedded audit JSON matched the CLI repair fixture field for field.

## Artwork

The current backdrop at `artwork/night-signal-background.webp` is a concert photograph supplied for the demo. NIGHT SIGNAL is a fictional campaign. `artwork/make-poster.py` crops the photo to a square and renders the poster, wide redesign, disclosure revision, and optimized hero image using the installed Fontsource packages. Run it after `npm ci` with Pillow and fontTools to recreate the artwork. Historical walkthroughs show the earlier artwork.

## Campaign approvals

The Vercel app uses Next.js route handlers and PostgreSQL for the shared review workspace. The anonymous NIGHT SIGNAL demo remains browser-local. Its guided review is explicitly simulated and writes no decisions to the server. Open `/review` for the authenticated campaign. Open a submitted revision's protected link in a second session as the reviewer.

Sign in as the marketer, use the existing crop inspector, and save a shared draft or submit when the gate says **Ready for review**. Later changes in a loaded shared editor autosave to the current draft or create the next numbered draft. A conflicting save directs the marketer to load the latest revision. Approved history and evidence stay linked to the submitted ID.

- **Immutable evidence.** The submitted row pins content-addressed original artwork, dimensions, geometry, audit JSON and rules. The database prevents updating or deleting a submitted row. Original artwork is retained in PostgreSQL. The editor serves a display-sized rendition, and submission stores centered-or-fixture-original and applied JPEG evidence. A reviewer can fetch artwork referenced by submitted history. Assets unique to a draft are inaccessible to that role.
- **Permissions.** Named accounts use Better Auth sessions. Workspace administrators issue single-use invitations, assign marketer and reviewer roles, and revoke membership. Every private API request checks the current membership. Mutation routes check Origin, sign-in is rate limited and a submitter cannot decide on their own revision.
- **Concurrency.** The campaign lock serializes draft numbering and submission. Re-submitting the same hash returns the existing result. A unique decision row and revision lock allow one decision per submission. Retrying the same decision ID returns the accepted decision. A competing submission or decision returns the current state where relevant.
- **Rule evidence.** Google Responsive Display horizontal and square image rules cite the dimensions in [Google Ads Help](https://support.google.com/google-ads/answer/17090561). Both have unverified overlay geometry. The auditor uses a full-canvas assumption and shows the distinction in the inspector, review UI and audit exports. No Google Ads account preview was captured. NIGHT SIGNAL guides are simulated.

### Reproduce integration checks

Use an empty disposable PostgreSQL database and the named test accounts described in [release operations](docs/release-operations.md). Install Chromium with `npx playwright install chromium`, start the built application on port 4174, and run `npm run review:verify`. Set `FRAME_TEST_ORIGIN`, account email/password variables and `FRAME_CHROMIUM_PATH` to override the test defaults. Set `FRAME_RECORD_DIR` and `FRAME_RECEIPT_TEST_PUBLIC` to save screenshots and a reproducible receipt bundle.

## Final release

The public demo remains available without an account. The review workspace uses named Better Auth identities, campaign-scoped memberships and immutable approved revisions. Approved revisions export a standalone HTML receipt and signed JSON, with an independent command for the launch gate.

- [Architecture](docs/architecture.md)
- [Setup, deployment, recovery and release receipt](docs/release-operations.md)
- [90-second walkthrough](docs/final-walkthrough.md)
- [Release acceptance results](docs/final-verification.md)
- [Evaluation inputs and labels](fixtures/review-evaluation.json)
- [Raw evaluation results](public/frame-audit-evaluation.json)

Run `npm run evaluate` to reproduce the scoring from the committed labels. Regenerate synthetic inputs with `npm run evaluate -- --write-fixtures` and artwork with `node scripts/render-fixtures.ts`. The dataset contains 48 development cases and a 24-case held-out split from the same synthetic generator. These measurements describe the fixtures only.
