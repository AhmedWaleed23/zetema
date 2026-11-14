# Public missing-root lesson

This is ExplainIt v2 milestone 1: a checked browser-only activity, not an AI tutor or a research study. The existing authenticated app is unchanged in behavior.

## Run and build

From the repository root, use Node.js 24 and pnpm:

```sh
pnpm install --frozen-lockfile
pnpm demo
```

Open `http://localhost:4173/demo/missing-root`. The standalone entry in `artifacts/explainit/demo` reuses `MathContent`, the logo, and the extracted math-display stylesheet. It uses its own local styles, system fonts, and Vite configuration, without importing the main app, Clerk, the API client, Replit plugins, or database modules. It does not load `.env` files. KaTeX assets are bundled locally.

The preinstalled Cloud workspace uses pnpm 11 with dependency metadata from different provisioning settings. Its tested launch command is `pnpm --config.verify-deps-before-run=false demo`. This skips pnpm's automatic dependency refresh; it does not supply missing packages. The same flag can precede `demo:check`, `demo:build`, or `demo:preview` in that environment.

`pnpm demo:build` writes only `artifacts/explainit/dist/demo`; `pnpm demo:preview` serves that build locally. Override either server's port with `--port 4174`. A static deployment must fall back to `index.html` for `/demo/missing-root`. The app's normal Vite configuration, HTML entry, routes, and output remain separate.

## Learning flow and input

1. Read the checked `x² = x` example, including both roots and the zero-product principle.
2. Complete the set for `x² = 3x`. Feedback distinguishes a complete set, a missing root, a value that does not satisfy the equation, empty input, and unsupported notation. Missing-root feedback does not infer how the learner solved it.
3. Request up to two increasingly specific hints, or reveal the complete checked solution. A complete answer or an explicit reveal allows continuation.
4. Write a sentence explaining why division by `x` can lose a solution. Reveal a checked model explanation, compare it, and revise the original sentence. The app does not assess the sentence automatically.
5. Attempt `x² + 2x = 6x` independently. Earlier stages, hints, worked steps, and correctness feedback stay unavailable until a recognized numeric set is submitted. Empty/unsupported input gets formatting feedback only and remains editable. Incorrect and incomplete numeric sets are legitimate submissions; they reveal review material afterward. The first answer and optional working are then read-only.

Supported examples: `{0, 3}`, `3, 0`, `x = 0 or x = 3`, `x ∈ {0, 3}`, decimals, and fractions. Duplicate values have set semantics. Exact rational arithmetic prevents near-values such as `3.0000000000000001` from being rounded into a correct answer. Symbolic expressions, scientific notation, intervals, malformed sets, and undefined numbers are unsupported. Submitted text is never evaluated as code.

Progress navigation retains drafts within the current run. During the independent attempt, earlier-stage buttons are disabled until submission. **Restart lesson** or **Start again** clears inputs, feedback, hints, reveals, draft explanations, navigation progress, and the submitted attempt. Reloading also clears the local state; nothing is written to storage or sent to a server. Because content and keys are client-side, this is an educational demo rather than a secure test.

## Why this helps

Self-explanation can help learners connect steps to principles, and gradually completing worked solutions can support the transition to independent problem solving. These findings motivate the activity; they do not demonstrate that ExplainIt improves learning.

- [Chi et al. (1994), Eliciting Self-Explanations Improves Understanding](https://doi.org/10.1207/s15516709cog1803_3): a small primary study of explanations while studying a biology passage; evidence for the method, not AI feedback or this algebra lesson.
- [Renkl et al. (2002), From Example Study to Problem Solving](https://doi.org/10.1080/00220970209599510): experiments on gradually removing worked steps, with benefits particularly for near transfer. This lesson is a minimal adaptation, not a replication.
- [Bastani et al. (2025), Generative AI without guardrails can harm learning](https://doi.org/10.1073/pnas.2422633122): assisted practice performance and later unaided learning can differ, motivating the separate independent attempt.

## Verification

`pnpm demo:check` type-checks the standalone graph independently of the backend and runs exact solution-set checks, including alternate orders/notation, partial and extra roots, malformed input, precision edge cases, and the independent submission boundary.

Browser verification should exercise the whole lesson with the keyboard, compare/revise an explanation, confirm that unsupported independent input does not reveal a solution, submit correct and incorrect sets, check disabled navigation during independence, and reset from a partially completed and finished lesson. Check at 320px, 390px, and desktop widths for overflow and reachable controls. Confirm that all requests are local assets and that no answer data enters persistent browser storage.

### Milestone verification, 14 November 2026

- Standalone type check, 49 exact root-set cases, and production build passed.
- Existing equation-insertion and math-rendering checks passed. The shared math stylesheet was verified identical to its original rules; the original frontend still builds to its separate `dist/public` directory.
- Headless Chromium/Playwright completed the flow in both development and production preview with Clerk/database/model environment variables removed. It checked complete sets in both orders, incomplete/incorrect sets, unsupported/empty input, both hints, explicit solution reveal, explanation comparison/revision, draft retention, independent navigation/help gating, first-submission preservation, reset before/after completion, and reload.
- A separate keyboard-only pass used Tab, Shift+Tab, typing, and Enter through the entire lesson. A touch-enabled 390px Chromium context also completed the flow.
- Screenshots and geometry checks covered study, practice/hints, explanation, and independent practice at 320, 390, 768, and 1280px. Controls fit without horizontal overflow and buttons retained at least 44px target height. No KaTeX rendering errors or browser runtime errors were observed.
- The browser made only local GET requests; no answers were posted, no cookies were set, and local/session storage remained empty.
- The workspace-wide `pnpm run typecheck` still fails in the unchanged `artifacts/explainit-pitch` project (including missing DOM types). The lesson's standalone check and the existing frontend/API type checks pass. No pitch-video files, shared TypeScript settings, dependencies, or lockfile were changed for this milestone.
