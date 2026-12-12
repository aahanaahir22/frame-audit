# Campaign QA walkthrough

The account-free NIGHT SIGNAL demo remains the first action on the homepage. The team workflow starts with a private draft and ends with the exact campaign files approved for release.

## From three creatives to a launch pack

1. Select **Audit your campaign**, then **Load three sample creatives**. The matrix shows a passing Square Feed, a repairable Vertical Story, and a blocked Wide Pre-roll. In a real campaign, import the images with **Add campaign images** and assign a variant to each placement.
2. Inspect Vertical Story. Compare Smart Crop against the original, apply the crop, then use Undo to see the original failure return. Apply the repair again. In Wide Pre-roll, assign the redesigned creative that keeps the offer and disclaimer inside the safe area.
3. In an invited marketer session, submit the passing draft. In a separate reviewer session, select the offer in the diagnostics or enter pin coordinates and add feedback. An open blocker prevents approval. Only a reviewer can add or resolve feedback. A reviewer may request changes while blockers are open, and a new submission also waits for them to be resolved.
4. Approve the exact revision and choose **Download launch pack**. The ZIP includes the prepared WebP files, checklist, signed manifest, and existing signed receipt. Replace an asset and inspect the new draft’s affected placements. The previous approval and files remain available in its revision.
5. Open **Campaign templates** as a marketer. Save the selected guide versions, required region types, visibility thresholds, and marking instructions. Preview a version before applying it. Start a new campaign with the current team and mark its new artwork. The template settings used in each submission stay in its snapshot.

## Delivery and verification

The pack generator renders the approved crop from the stored original after verifying its SHA-256. It rounds the source rectangle to whole pixels, then uses an aspect-ratio-preserving center fit to the delivery dimensions. Renditions may enlarge the source crop by up to 2×. Each WebP has a 600 KiB delivery cap. A placement that exceeds either limit blocks the complete export and identifies the failing placement. A successful archive is stored once per approved revision and format. Subsequent authorized requests return the original bytes.

Use Node.js 24 or newer and a trusted public key obtained from the deployment owner. Extract the archive, then run:

```sh
npm run launch:verify -- ./extracted-launch-pack <approved-revision-id> ./trusted-public-key.b64
```

The command validates the signed manifest, the signed receipt and its snapshot, and each delivered file’s hash and dimensions. The separate original-artwork verifier, `npm run receipt:verify`, still accepts the existing receipt format and the original bytes obtained through authorized routes. The launch pack includes neither source files nor reviewer notes.

## Placement evidence

Google’s horizontal responsive display asset specifies a 1.91:1 ratio, a 600 × 314 px minimum, and a recommended 1200 × 628 px image. The pinned v1.2 rule checks the minimum against usable source pixels. The safe-area and overlay geometry remain **Unverified** and require a check in the destination platform. NIGHT SIGNAL placements use simulated guides. [Google Ads specifications](https://support.google.com/google-ads/answer/17090561)

## Reproduce the checks

```sh
npm test
npm run check
npm run build
npm run evaluate
node scripts/batch-smoke.mjs
node scripts/portfolio-smoke.mjs
npm run review:verify
```

Run the browser checks against the built app, with an empty disposable PostgreSQL database and the two test identities described in [release operations](release-operations.md). Set `FRAME_RECORD_DIR` and `FRAME_RECEIPT_TEST_PUBLIC` to record browser screenshots and a complete signed sample launch pack. The checks modify an output, alter a manifest entry, supply a different revision ID, and assert each verification fails.
