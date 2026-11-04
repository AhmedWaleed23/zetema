# ExplainIt verification and owner handoff

## Live inference evidence — 2026-11-04

No paid inference, fake approval, manual score, or model-benchmark loop was used.

1. Read-only `GET https://openrouter.ai/api/v1/key`: HTTP 200; free requests used 1, limit 50, remaining 49; effective remaining budget 100. This disproved the earlier assumption of exhausted daily quota at that time. Counters change; it is not a promise of future availability.
2. The configured `google/gemma-4-31b-it:free` returned HTTP 429 with provider-specific throttling evidence. No successful assessment resulted. No account-wide daily exhaustion was confirmed.
3. Exactly one alternative model was chosen from the live catalog: `nvidia/nemotron-3.5-super-vl:free`, with zero prices, image input, `response_format` and `structured_outputs` support. An initial JSON-object-mode response failed review validation; that attempt's precise schema/quotation defect was not recorded, so it remains unknown. It did not approve anything.
4. After sending the supported strict reviewer JSON schema with capability-required routing, the explicit live-review script completed:

| Supplied explanation | Correctness | Reasoning | Clarity | Server combined | Material errors | Eligible |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Correct x²=x maths | 5 | 5 | 5 | 100 | 0 | Yes |
| Divide by x, lose x=0 | 1 | 0 | 2 | 18 | 1 | No |
| Correct recursive accumulation | 5 | 5 | 5 | 100 | 0 | Yes |

All three reported the actual model above, no uncertainty/reference issue, and zero reasoning tokens. Provider-supplied usage respectively: 1007, 988, 1104 total tokens; cost 0 on these actual responses. This does not turn missing cost data on other records into zero.

5. `verify-live-photo` uploaded a PNG recursion problem directly to private App Storage. The server checked size, signature and full decode, then performed real vision transcription (explicit confirmation required, no ambiguities, 134 characters). The script explicitly confirmed that text, generated a private, unchecked AI draft with 10 numbered steps and `total(4)=10`, then called generation again and verified the same saved problem ID with no additional inference.
   - Transcription: actual free model above, 621 total tokens, 0 reasoning tokens, provider cost 0.
   - Solution: actual free model above, 818 total tokens, 0 reasoning tokens, provider cost 0.
   - Temporary diagnostic SQL records and image were removed. No publication, vote or XP was created.

The smoke scripts are opt-in; do not run them repeatedly against a failing provider. The application itself performs no automatic retry or model fallback.

## Static, SQL and API checks

- OpenAPI code generation succeeded. The contract remains the source of generated hooks and request/response validation.
- `pnpm run typecheck` passed across shared libraries and all artifacts/scripts.
- `pnpm --filter @workspace/api-server run verify-core` passed score thresholds, exact quotes, strict schema, ownership, persistence, revision conflicts, explicit publication, duplicate publication, stale solution/revision rejection and preservation of old public snapshots.
- `pnpm --filter @workspace/api-server run verify-community` passed:
  - unknown 429 vs provider throttling vs daily quota vs account/key limit and unsupported output-format classifications;
  - null-assessment legacy uncertain records presented as unavailable;
  - PNG safe decode, corrupt/truncated/disguised/oversized and over-pixel-limit rejection;
  - private defaults and exact-duplicate non-disclosure across accounts;
  - confirmation persistence and explicit Share-before-Publish;
  - concurrent publish/vote idempotency, database self-vote and author-identity constraints, stale-version rejection;
  - 20 publication XP, vote-derived 20-XP cap, undo, distinct helper badges, revision-safe rewards and old snapshot retention;
  - a simulated provider **failure only** persisted Review unavailable, null scores, retry timing, retained draft and prior public snapshot, with publication blocked;
  - report exclusion, replacement revision votes, no repeated-publication XP, reference flags.
- Isolated SQL policy fixtures were cleaned. These tests do not substitute for the separate real provider evidence.
- Proxied API health returned HTTP 200; unsigned problem access returned HTTP 401.
- Existing API and frontend managed workflows restarted and came up cleanly. The storage SDK emits a deprecation warning for the prescribed Replit sidecar credential setup; no credential value is logged.
- Development schema was updated without truncating existing explanations. The post-merge helper adds the necessarily unique composite identity without accepting Drizzle's optional truncate prompt, then runs development schema push. It refuses production execution.

## Signed-in browser pass

One consolidated development-browser pass used two programmatically authenticated Clerk test accounts and one real review (no provider retry):

- Search found the existing checked maths problem.
- Revision 1 draft persisted after refresh and appeared in My contributions.
- Real review returned 5/5 for each criterion and 100 combined, followed by explicit Publish.
- Publication plus another account's helpful vote produced 22 XP; vote removal returned 20 XP. Repeated vote requests stayed at one vote; self-vote returned HTTP 400.
- A private revision 2 stayed separate from public revision 1. The second account saw the original approved text, not the private edit or feedback.
- A private explanation report excluded the snapshot from Recommended; Newest showed Under review.
- The leaderboard showed genuine test activity with First Explanation, not placeholders. Both nonowners received diagnostics HTTP 403.
- Signed-in Submit UI and explicit confirmation checkbox rendered.

No application bug was confirmed in the completed browser checks. The pass did not exercise a new typed submission/confirmation/generation, invalid uploads, 390px overflow, unsaved text during a public refetch, or clicking the short-lived Undo toast (it used the active Helpful toggle instead). Those are explicit browser verification gaps, not claimed passes. Photo/confirmation/solution persistence and invalid-image rejection were independently verified by the live and SQL/API service checks above. The test-created database contribution, reports, rewards and learner records were cleaned; existing owner drafts and checked problems were not changed.

## Usage and privacy

Set server-only `EXPLAINIT_OWNER_ID` to the owner's verified Clerk ID for each environment. Owner aggregate diagnostics appear on Leaderboard. Other accounts receive 403. The endpoint contains request/failure groups, classifications, actual model where supplied, token usage and cache hits; no submitted content, learner IDs, credentials or feedback.

The Database pane's `inference_requests` contains individual operational records. Costs absent from provider responses remain unknown. App inference is separate from Replit build, Agent and deployment usage.

No public image route exists. Share problem exposes problem/solution text and eligible published contributions only to signed-in readers, never raw bytes or private transcription/upload metadata. Error reports are private; an under-review snapshot can be viewed under Newest but is held from recommendations and new votes. Its author can request a fresh assessment and explicitly republish; stale cached feedback cannot clear a newer report. Administrative moderation is not implemented.

## Publishing — owner action required

The deployment service reported **not published**. Nothing was deployed on the owner's behalf, and production authentication has not been tested.

After merge:

1. Let post-merge install/setup run. Do not run development schema helpers against production.
2. In Publishing, verify production OpenRouter secret, both verified-free model settings, private App Storage configuration and managed Clerk production configuration. Optionally configure production `EXPLAINIT_OWNER_ID` after obtaining the correct production Clerk identity.
3. Use Replit Publish and inspect/apply its managed development-to-production schema comparison. No startup-time DDL is used.
4. On the real published URL, verify sign-in/refresh with two accounts, private isolation, upload/confirmation, review/share/publish, helpful/undo and rewards. Production Clerk users and sessions are separate from development. Recheck storage upload CORS and ownership in that environment.

Production end-to-end checks are a known verification gap until those owner-controlled actions occur. Provider capacity can change independently of the app.
