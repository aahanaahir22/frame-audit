# NIGHT SIGNAL portfolio release verification

- Application commit `7d5f2bf2728f8744a20c7fc16217085efc83f944`, based on `f5afdcf5005a5a01e4cb62a53164c066ed11dfed`.
- [Preview](https://frame-audit-git-portfolio-night-s-989902-aahana-ahir-s-projects.vercel.app/) · [Draft pull request](https://github.com/aahanaahir22/frame-audit/pull/1) · [Release verifier](release-operations.md#launch-gate).
- Vercel deployment `dpl_BrmXgRVGU8oneoDvJpNaVBJ2z2A1` reached Ready. Its landing page, guided review and evaluation routes returned HTTP 200. A request for private revisions without an app session returned the expected application HTTP 401. The preview uses a separate empty-at-setup PostgreSQL database and preview-scoped authentication and signing keys. The deployed two-account mutation workflow still needs verification through authorized Vercel access. The canonical production hostname continued serving its prior deployment.
- The local production build passed with Node 24.22.3. `npm ci`, `npm test` (15/15), `npm run check`, `npm run build`, `npm run evaluate` and `npm run review:verify` completed. The synthetic audited fixture matched 72/72 expected placement verdicts and 24/24 held-out verdicts. These results cover engine fixtures under controlled geometry.
- Local Chromium and Firefox passed 320, 390, 768, 1024 and 1440 CSS px widths. The tests exercised the shorter 320×600 viewport, keyboard comparison controls, reduced motion, rapid placement switching, the 4 → 5 → 6 ready progression, the browser-local handoff, simulated approval and revision comparison, and the demo reset. At those sizes the inspector and review showed no page-level horizontal overflow. Playwright WebKit was unavailable because the host lacks its GTK 4 dependencies. Physical iOS and VoiceOver checks remain open.
- The authenticated integration suite used separate Chromium sessions and disposable PostgreSQL. It covered blocked submission, role checks, reviewer approval, immutable previous evidence, restricted drafts, a new draft with changed artwork and pinned guide, stale saves, competing decisions, and retry behavior. The offline receipt check accepted the original revision and bytes and rejected a different revision ID or changed artwork. The HTML audit's embedded JSON matched the CLI for the seed fixture.
- A separate simulated receipt bundle was signed with a sample key and verified offline against the public NIGHT SIGNAL artwork. Its fixture ID is `night-signal-fixture-1`.

## Lab performance

Both versions ran on the same Linux host and local production servers. Lighthouse 13.8.0 used its default mobile simulation, with 150 ms RTT, approximately 1.6 Mbps throughput and 4× CPU slowdown. Five runs per version were interleaved. These are lab results.

| Metric | Baseline median | Updated median | Target |
| --- | ---: | ---: | ---: |
| Largest Contentful Paint | 2.57 s | 2.86 s | ≤2.50 s |
| Cumulative Layout Shift | 0.077 | 0.034 | ≤0.10 |

The updated layout improved CLS. LCP increased and remains above budget. In a separate Chromium lab run at 390 CSS px with 4× CPU slowdown, 15 samples per interaction measured event timing through two animation frames. The observed p95 was 119 ms for placement selection, 33 ms for a drag update, 30 ms for comparison input, and 385 ms for Apply. The Apply measurement includes the visible transition and exceeds the 200 ms target. The values are interaction proxies, with no field INP claim.

Reproduce the public browser checks with `node scripts/portfolio-smoke.mjs` against a running production build. Set `FRAME_TEST_ORIGIN` to the test origin and `FRAME_BROWSER` to `chromium`, `firefox` or `webkit`. Set `FRAME_PORTFOLIO_EVIDENCE` to an output directory for browser screenshots. The signed-in checks use the disposable database setup documented in [release operations](release-operations.md).
