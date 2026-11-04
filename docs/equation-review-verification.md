# Visual equations and garden review verification

## Failure evidence and limits

Earlier authenticated read-only production inspection found the garden explanation unavailable with `invalid_output`, `non_exact_quote` at `evidence.2.quote`. Recent failed-request diagnostics also identified `repair_changed_assessment`; earlier requests had failed quote checks after repair.

The app discarded historical raw model responses, and no genuine private capture was found. Therefore the original response could not be replayed and its exact characters cannot be diagnosed from a path alone. The evidence does not establish that mathematical symbols caused the mismatch. Inference records are not directly linked to explanation IDs, so recent rows must not all be attributed to the garden solely by timing.

The assigned implementation session could not re-read production data: the database service required an authenticated user. The user then supplied the actual garden problem and full explanation in chat. That source was used for verification, with a manually checked reference derived from the supplied worked solution. No production data was changed.

## Fix

The older repair prompt asked the provider to regenerate an entire assessment while keeping judgments identical. That allowed non-quote drift, correctly rejected by validation. Repair now accepts only a strict array of allowed quote-path replacements. Server reconstruction keeps the original scores, material errors, strengths, comments, flags and ordering. All quotes are validated again against the original source; raw LaTeX delimiters and escapes are preserved. Missing/duplicate/unknown paths and extra fields are rejected. The one-repair bound, independent repair reservation, free-only routing/preflight, rate limits and publication gate remain.

## Deterministic checks

- Review/quote regressions pass: strict repair schema, original assessment immutability, unchanged scores and error blocks, exact LaTeX source evidence, symbol-preserving normalization, failed output persistence, and revision races.
- Core persistence/publication checks pass.
- Budget regression checks pass: failed attempts still count, rolling cooldown and daily/global caps, correct retry timing and cache exemptions.
- Equation insertion tests pass for selected-range replacement, display/inline wrapping, clamped selection, empty/length refusal and Python preservation.
- Renderer checks pass for fractions, roots, powers, derivatives, integrals, code boundaries, invalid math fallback and HTML/trust safety.

These are test fixtures, not real AI approvals.

## Authorized live garden check

One live review flow was run against the configured `nvidia/nemotron-3.5-super-vl:free` model. It used the exact user-supplied explanation from “Let w be the width…” onward, retaining its display delimiters and LaTeX backslashes. The reference verifies two widths plus one length total 120 m, the strictly concave area quadratic, the feasible stationary point, and dimensions 30 m width / 60 m length / 1800 m² area.

The initial response needed quotation repair. One replacements-only repair succeeded; there was no model fallback or further retry.

Actual validated result:

- Correctness 5/5; reasoning 5/5; clarity 5/5; combined 100/100.
- Zero material errors, no uncertainty and no reference issue.
- Eligible under the existing gate; **nothing published**.
- Two completion responses total (one initial assessment, one bounded repair), with verified zero-price routing. Initial response usage: 1,343 prompt / 374 completion / 1,717 total tokens; provider-reported initial cost 0. Repair usage is not included in these initial-response token counts.

Raw outputs stayed in memory, not public logs. The local source fixture was temporary and excluded from version control. This live check did not replay the discarded historical failure, authenticate to production, or modify an existing account/draft.

## Browser and build verification

One authenticated development browser pass used a fresh isolated test account. It verified clickable fraction/power/root/inequality templates, selection replacement, restored caret, the rendered live preview, exact saved source after UI save/reload, unchanged fenced Python with literal dollars/backslashes, and unchanged text on Cancel. No AI/publish actions were triggered from the browser test.

That pass found slight programming-page horizontal overflow and keyboard overlap of the dialog footer on a 390×844 viewport. A focused follow-up over only those two fixes passed: document/body widths were 375/375 with the normal page scrollbar, and the open-keyboard dialog/footer remained reachable above the keyboard with local scrolling. Tapping Insert and Cancel with the keyboard open both closed the keyboard correctly. No app runtime error was observed; only normal development messages. Test-created SQL explanations, revisions and learner rows were removed. The isolated Clerk test identity may remain in the development auth tenant; its credentials/session were not exposed or committed.

Workspace typechecks and the final frontend production build passed. The build retains non-fatal large-chunk warnings; MathLive is lazy-loaded when the composer opens. Development health and a same-origin MathLive font returned HTTP 200. No database migration or new secret is required. Republish the existing app to apply these changes to the public deployment.
