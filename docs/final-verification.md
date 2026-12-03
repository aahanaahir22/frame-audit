# Frame Audit final verification

## Production

- Canonical deployment [frame-audit.vercel.app](https://frame-audit.vercel.app/).
- Vercel deployment ID `dpl_DgughetU4dudEYyioixaj5o23wGG`.
- Designated test workspace `release-qa`. Revision 1 is `9b3c7e47-edb9-4f6f-ab24-a470a6d89a22`.
- Checked on 3 December 2026. The marketer submitted at 15:01:58 UTC. A separately authenticated reviewer inspected both crop views and approved at 15:02:12 UTC. The revision link required sign-in after the first session ended.
- The approved page exposed both receipt formats and completed the JSON download. PostgreSQL retained all 12 previews. The temporary test credentials were disabled and their sessions expired after the check.
- The public NIGHT SIGNAL demo and guided simulated review were reachable without authentication.

## Local production build and disposable PostgreSQL

| Check | Observed |
| --- | --- |
| Public audit and export | HTML report JSON matched the CLI output field for field. |
| Named workflow | Independent Chromium sessions submitted and approved Revision 1. The reviewer used a 390 px viewport in reduced motion and invoked approval with the keyboard. |
| Access checks | Anonymous, wrong-role, cross-workspace, revoked, and draft-only requests returned the expected 401, 403 or 404. A shared evidence or receipt URL did not grant access. |
| Invitation | New named member accepted an invitation once. Its replay was denied. Revoking membership removed private access while the session could still operate in its other workspace. |
| Concurrent and stale operations | Duplicate submit returned the submitted revision. Stale draft save returned the current hash. An author promoted to reviewer still could not approve their submission. Two competing decisions produced one success and one conflict. Retrying the winner returned the original outcome. |
| Revisions and rule versions | Replacing disclaimer artwork produced a draft Revision 2. Revision 1 still had its approval, identical preview bytes, and Square Feed v1.0 after v1.1 was adopted in the draft. |
| Launch handoff | The signed JSON receipt verified against original bytes, the trusted public key and the exact revision ID. The command failed when the revision changed or a source asset was altered. The standalone HTML included 12 before/after previews. |
| Recovery | A test-only logical backup and restore copied a workspace into a fresh PostgreSQL database. The approved decision, original artwork hashes, and all 12 preview bytes were verified. |
| Build and code checks | TypeScript and the Next.js production build passed. All 15 unit tests passed. |

## Evaluation

| Metric | All 72 | Held-out 24 |
| --- | ---: | ---: |
| Passing cases incorrectly flagged | 0/24 | 0/8 |
| Required-content failures missed | 0/48 | 0/16 |
| Repairable cases fixed and re-audited | 24/24 | 8/8 |
| Proven impossible cases correctly blocked | 12/12 | 4/4 |
| Uncertain cases sent to manual review | 12/12 | 4/4 |
| Expected verdicts matched | 72/72 | 24/24 |

The published run measured 1,440 single-placement engine executions on Node 24.22.3, Linux x64, AMD EPYC 9V74. Median was 0.0124 ms and p95 was 0.1443 ms. The scope covers input validation, geometry, search and summaries. Storage, browser, network, upload and report generation are outside that measurement.

NIGHT SIGNAL uses simulated guides. The Google dimension checks use official documentation. Authenticated Google Ads preview geometry remains unverified.
