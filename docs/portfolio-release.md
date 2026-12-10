# NIGHT SIGNAL portfolio release candidate

## Source and deployment

- Started from PR #1 at `bdf353f3eb8c4989b9dcc1e72098933bceacae11`. The public hostname was still on `dpl_DgughetU4dudEYyioixaj5o23wGG` and served the earlier hero. The original Vercel deployment did not expose a Git SHA.
- Release application commit `09d7900c83a5e8524e59548cd50045440a2ad4c0`. Candidate Vercel deployment `dpl_5o1DzxF79S4t6kE4vh35aLZUCNai`. [Protected preview](https://frame-audit-git-portfolio-night-s-989902-aahana-ahir-s-projects.vercel.app/) · [PR #1](https://github.com/aahanaahir22/frame-audit/pull/1).
- The production release gate still requires the deployed authenticated marketer and reviewer to complete the flow on isolated preview data. The local two-account suite passed. The hosted public-route checks verify the guest entry and evidence endpoints. No production promotion was performed.

## Verified locally

- Node 24.22.3. `npm ci`, `npm test` (15/15), `npm run check`, `npm run build`, `npm run evaluate`, and `npm run review:verify` passed. The evaluation matched 72/72 synthetic verdicts and 24/24 held-out verdicts. All 24 repairable cases passed after applying the suggestion.
- Chromium and Firefox exercised five viewport widths from 320 to 1440 CSS px. The guest entry works from the home and team sign-in pages. The workflow covers upload, reload persistence, HTML report export, crop comparison, undo, both fixes, sample approval, changed-artwork comparison, and sample reset without losing a separate upload. Cases also exercised reduced motion and rapid placement changes. Physical iOS Safari, VoiceOver, and unaided sessions with three first-time visitors were not available.
- The browser evidence JSON for the initial and ready stages matched the CLI. The CLI returned exit 1 on the initial fixture and exit 0 on the ready fixture. The signed sample bundle verified using revision `night-signal-fixture-1`. The isolated review suite accepted the approved receipt and rejected the wrong revision and modified artwork.
- Two local browser sessions with disposable PostgreSQL verified blocked submission, approvals, signed receipt checks, workspace isolation, stale changes, and idempotent retries. A reviewer cannot read the new draft's private artwork. The previous approval keeps its original evidence.
- The six NIGHT SIGNAL guides are simulated. Official Google image dimensions are cited in the product. Platform overlay geometry remains unverified.

## Performance

Five interleaved Lighthouse 13.8.0 runs per build used local production-mode servers, 150 ms RTT, approximately 1.6 Mbps throughput, and 4× CPU slowdown on the same Linux host.

| Metric | Starting preview median | Release candidate median | Target |
| --- | ---: | ---: | ---: |
| Mobile Largest Contentful Paint | 2.86 s | 1.59 s | ≤2.50 s |
| Cumulative Layout Shift | 0.067 | 0.066 | ≤0.10 |

The hero uses a 25 KiB display derivative of the 104 KiB original. The inspector and verifier still use the original bytes. Apply Crop measured **57.4 ms p95** across 20 Chromium samples at 390 CSS px and 4× CPU slowdown. That measure starts at the dispatched click handler, observes the five-ready verdict, and waits two animation frames. It excludes input queueing before the handler and does not represent field INP.

## Résumé bullet

- Built Frame Audit, a Next.js and TypeScript creative QA tool that audits six ad formats and binds approval to immutable PostgreSQL revisions. Matched 72/72 synthetic verdicts and reduced median mobile lab LCP from 2.86 s to 1.59 s.
