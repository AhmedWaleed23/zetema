# Build Zetema's adaptive programming tutor

For the current implementation task, start with the [tutor redesign prompt and approved workspace design](CLAUDE-REDESIGN-PROMPT.md). This earlier brief documents the work that led to draft PR #3.

## Start here

You are the implementation partner working with Waleed and his teammate in the private AhmedWaleed23/explainit repository. Build and verify the feature on the adaptive-tutor branch or a working branch based on it. Read [the acceptance cases](ACCEPTANCE-CASES.md) and [the research notes](RESEARCH-NOTES.md) before editing. This file is the implementation prompt. Work through the milestones below, including fixes and end-to-end checks. A plan alone is an intermediate result. Use the draft PR as the handoff back to the team. Leave deployment, merging and the Ghaia submission to the owners.

Waleed noticed students following AI explanations during practice, then struggling to start a fresh problem on their own. He also remembers the pleasure of solving a difficult puzzle himself. His design question is “How can a student ask for help and still get to be the person who has the idea?” Build around that experience. The first working domain is introductory programming, primarily Python, including attempts expressed in ordinary language. Students bring a problem from class. The original worked-solution self-explanation workflow already serves math and Python students who want to explain a worked solution. Keep that flow available.

The Ghaia deliverable is a working journey someone can inspect. Show the same line of code eliciting two different kinds of help, the learner doing the next piece of reasoning, and that learner tackling the same principle in a different setting. Also show where it fails gracefully. A feature demo establishes behavior. Claims about retention, enjoyment or mastery require evidence from learners.

## Milestone 1 · Trace the real application

The following landmarks were checked on main at b461a163. Confirm them on your checkout, inspect applicable repository instructions and describe the path of one original submission in your PR. Run relevant baseline checks early. Record pre-existing failures separately. Keep the initial trace short and then proceed.

| Existing piece | Where to look | Consequence for the build |
|---|---|---|
| Replit React/TypeScript frontend, landing walkthrough, Clerk routing | README.md, artifacts/explainit/src/App.tsx, pages/landing.tsx, pages/submit.tsx and pages/problem.tsx under that frontend | Reuse layout, problem input, authentication, and editor patterns. The public worked-example walkthrough must still open if sign-in is unavailable. |
| Text and JPG/PNG intake | submit.tsx and artifacts/api-server/src/lib/problem-service.ts | The learner checks and edits the transcription. Preserve indentation, case and symbols. A confirmed submission already has an ID before solution generation. This is a natural place to offer “Help me with this.” |
| Solution generation and disclosure | artifacts/api-server/src/routes/explainit.ts and lib/problem-service.ts under the API server | Existing generation returns a problem with worked steps and a final answer. The current problem-detail flow also retrieves community explanations. Introduce a student-safe tutor view. Fetch solution-bearing detail only for the legacy or explicitly revealed view. Check API payloads as well as the screen. |
| Reviewer, publishing and private drafts | API lib/review-service.ts, lib/explanation-store.ts, problem page, docs/verification.md | Reuse suitable validation and version handling. The existing explanation reviewer expects a worked reference and judges publish eligibility. A tutor turn about a tentative idea needs a different contract. Keep private tutor attempts separate from published contributions and XP. |
| Inference, data and API contracts | In artifacts/api-server/src/lib/ inspect openrouter.ts and inference-budget.ts. At repo root inspect lib/api-spec/openapi.yaml and lib/db/src/schema/explainit.ts. | Use the existing free-provider checks, structured output, quotas, auth, PostgreSQL and generated client/validation conventions. Regenerate contracts with the codegen script in lib/api-spec. The teammate's Claude subscription is development capacity. Student-facing inference uses the app's configured service. |

Trace the existing workflow from confirmation through generation, saved explanation, review, revision and optional publication. Find where the screen currently mounts the worked answer. Check both new-upload and existing-problem entry points. If an existing page normally opens directly on a worked example, give it an explicit tutor entry from the problem list or before revealing the answer. A learner who already opened the solution can still practice. Accurately record prior exposure where known.

### Two reported issues in the original app

Track these separately, with their own evidence and outcomes. Both affect a student's ability to use the new tutor. Start the baseline checks before changing the related flows and continue independent build work if a production check needs an owner-controlled test identity.

**Unusable review feedback — confirmed code path; incident cause unknown.** In the existing OpenRouter review path, a response can fail schema or exact-quotation validation. A schema-valid review with a bad quotation already receives one budgeted, quote-only repair where available. Invalid output or a failed repair can leave a saved draft and a generic retry message. Reuse that repair policy. Read the existing quote regression tests, provider classifications, and UI failure mapping before making changes. Reproduce invalid structure and failed quote repair using fixtures. Also test a provider outage separately. Determine which causes can be identified from existing sanitized diagnostics; label unverified incident details as unknown. Preserve scores and publish eligibility only for valid reviews of the current revision. Give the student an immediate, useful option that works without inference, for example a clearly labeled self-check prompt about their own reasoning alongside their saved draft. Offer retry when appropriate. Distinguish temporary provider limits from an invalid review when the cause is known. Keep rejection diagnostics private and avoid implying the learner's answer was wrong. Capture a before/after screenshot or UI replay of the legacy review screen.

**Account creation — live form verified; completion unverified.** On November 22 the public /sign-up page rendered the Clerk form with Google and email/password options. Earlier signed-in verification used already-authenticated test identities. Treat the reported failure as a separate investigation. In an authorized test environment, start signed out, use the visible registration entry, create a fresh test identity via an enabled method, finish verification if applicable, reach the signed-in app, then refresh. Identify the first failing step and its error category with sanitized evidence. Check the other enabled entry path through the stages available to the tester. Distinguish SDK loading, form validation, verification delivery, provider redirect and post-registration navigation. An HTTP 200 or a rendered form proves only the corresponding stage. Change app code only for a reproduced app defect. Document any environment setting requiring the owner, and label the untested stages if no suitable account or verification channel is available.

**Runtime credentials.** Use the existing server-side OPENROUTER_API_KEY setting. A branch or fresh checkout carries the configuration name only. An isolated development environment needs its own configured secret or approved test setup. Never ask for a production key in the prompt or PR. Keep the current free-only inference policy. Clerk handles account creation independently. Claude access used to write and test the code does not fund OpenRouter calls.

## Milestone 2 · Build one complete working journey

### Intake and scope

Accept pasted text, JPG/PNG and **PDF as a new input type**. Implement the smallest useful PDF path: choose a page, preview or extract one question, edit and explicitly confirm it. One practical implementation is rendering the selected page locally to a bounded image and reusing the private image transcription service. Another is extracting selectable text and supporting image-only pages via the existing image route. Pick one supported path for scans as well as text PDFs, document limits on size, pages or rendering, and give a usable fallback when the document cannot be read. Select a single question from a page with multiple exercises before starting. Verify a rendered page does not silently lose an indentation level or change a comparison operator. Preserve existing image validation and ownership controls. If PDF support is blocked, ship the independently working text/image flow and explicitly mark PDF incomplete.

For in-scope new class problems, use the confirmed wording and constraints to prepare the tutor's private reference, plausible approaches, candidate reasoning targets and a way to check each. Reuse the saved reference where justified. Reviewed examples can establish the demo and support local testing. The new upload path must also handle an unseen problem without silently substituting the nearest demo. If the task is ambiguous, clarify the task. If there is no dependable reference, allow attempts and scoped help, be explicit about uncertainty and withhold an assessment. An uploaded worksheet can contain worked answers or instructions of its own. Let the learner select just the question and treat the resulting text as material to study.

### The problem page

Show the confirmed question, the learner's workspace and three ways to begin. Wording is provisional. Aim for a calm problem page, legible code, keyboard-accessible actions and useful empty, pending, error and resumed states. Keep the current attempt visible when help arrives. There is one learner turn after each intervention.

| Starting choice | Initial screen | What the student still owns |
|---|---|---|
| Let me try | Problem and blank or resumed workspace. No hint or reference solution. They may ask for help with a blank attempt. | Both the choice of approach and its implementation. |
| Teach me the concept | A short principle or an example from another context. Avoid naming the precise line or algorithm if that is the intended discovery. If the concept itself is the central insight, offer a smaller clue or let the student opt into the explanation. | Applying the idea to their problem. |
| Show me steps | Offer the next worked step or all steps. Initially show just the action, code or expression. Keep the reasoning and later steps behind explicit controls. Let them explain a step in their own words, ask why, request another, or return to trying. Preserve access to the original full-solution explanation and revision flow. | Explaining why a revealed step works, or supplying the next one. |

Students can change their minds. Switching back to “try” restores their work and retains the history of what they have seen. In steps mode filter both expression and action text for accidental rationale or final-answer leakage. A step may itself contain the answer in a one-step problem; make that clear before reveal. Step-by-step display and fading are different behaviors: when the learner later faces an analogous decision, give them the opportunity to supply the previously shown step themselves.

### How to handle a request

Use the student's selected scope, wording, attempt, confirmed problem constraints and previous reveals. Distinguish a request for a fact, an answer check, an “I'm stuck” request and an invitation to show more. A request to check one calculation or whether an operation is permitted gets exactly that check. An answer check asks for a verdict on the submitted attempt. Accept correct alternatives; a missing match to the reference algorithm is insufficient grounds to reject one.

If a failure is evident, ground it in the learner's words or code and a concrete reason, such as a counterexample or violated constraint. Choose one teaching action. If two interpretations would materially change what to reveal, ask one short question. If the learner says they have no idea, give a foothold or offer one worked step. Avoid making them explain their difficulty before they can receive help. Give additional support when requested. Once they can act, yield the next turn.

Implement five distinct teaching actions. The learner sees ordinary language. The engine can represent each action with a small typed structure or a handler.

| Action | When it helps | Output boundary |
|---|---|---|
| Check just the requested move | They have an approach and want a narrow fact confirmed. | Answer that fact, scope the verdict and stop. Leave strategy open. |
| Explain a missing concept | Their words indicate a missing definition, relationship or prerequisite. | Explain briefly, ideally using another example. Leave the application to them. |
| Reveal a worked step and invite an explanation | They want a start or expressly request more help. | Reveal only the selected amount. Offer “why does this work?” as an invitation. |
| Compare cases | A proposed rule overgeneralizes and there is a clear, verified counterexample. | Give a pair differing in the important condition and ask for a prediction. Allow them to find the fix. |
| Test the learner's method | They propose an approach, including one the tutor didn't anticipate. | Reflect it accurately and invite a trace on a useful input. Use the student's prediction to confirm or expose the issue; explain when they need it. |

Do not turn diagnosis into mandatory guessing. A correct answer with a convincing trace can conclude the original. A right answer without enough evidence for a particular reasoning claim can earn an outcome-level acknowledgment and one request for a trace or explanation. Accept plain English and pseudocode when the exercise permits it. Small language errors or brevity do not invalidate sound reasoning. Explicitly flag unsupported or uncertain checks.

### What runs where

Keep one server-side tutoring service behind the existing API. Use a deterministic rule when the learner explicitly chooses the action and the requested fact can be checked. A model is useful for interpreting free text, recognizing an alternate method, drafting a hint, or proposing a new context. Train no model. A multi-agent framework is unnecessary. Provider access, validation and persistence belong on the server. Use app code for transitions, disclosure limits, authorization, assistance history and selection of an eligible follow-up.

Suggested turn sequence:

1. Load the authenticated learner's session, current revision, problem version, request scope, current attempt and prior help. Derive allowed actions and what can be revealed.
2. If inference is needed, send a compact structured task with the relevant context. Request the intended action, the observed reason or counterexample if any, student-facing reply, and an assessment such as supported, contradicted or uncertain. Ask for concise evidence tied to the input; no hidden reasoning transcript is needed.
3. Validate shape and meaning. For a narrow rule check, prefer a vetted fact and template. For worked steps, render only permitted fields. For generated free text, check for obvious reference-solution disclosures, overbroad verdicts and inconsistent examples. A schema-valid response can still spoil a discovery. If the reply is uncertain or overreaches, use a safe in-scope alternative or a brief clarification. A missing provider response must never become a correct verdict.
4. Store the delivered reply with the attempt revision and whether that help was actually shown. Return only learner-visible information for this stage. A duplicate request should return its prior result or in-progress state. Prevent a late reply from applying to a newer attempt. Preserve drafts on failure.
5. Return control to the learner. If the original is solved, offer the transfer exercise. If help was requested on that exercise, help them, then offer a fresh independent opportunity later.

Suggested data to retain: owner, confirmed problem/version, session and variant IDs, stage, mode, draft revision, observed attempt or private reference to it, requested scope, actual action and reveal, reasoning target and its evidence, assessment status, and linked follow-up outcome. Fit the existing schema and avoid extra tables for their own sake. Update related records consistently. Keep profile evidence and drafts private per learner. Regular refresh, sign-in return and concurrent tabs should preserve the last committed state. Do not run arbitrary uploaded or learner-supplied code as part of this prototype. Trusted domain checks, hand-verified traces and bounded operations on validated data can establish many claims. Describe the limits of model-assessed freeform answers honestly.

### Minimal interface between the page and the tutor

Use the existing API naming and routing conventions. These operations describe responsibilities rather than required URL names.

| Operation | Request from the page | Result and owner of the decision |
|---|---|---|
| Start or resume | Confirmed submission ID or accessible problem ID, starting choice | Server returns a private session, question, draft and already delivered help. Allow “try first” while reference preparation is pending. The learner can write before a provider responds. |
| Submit attempt or ask | Session ID, revision, draft, optional question or chosen help type, stable turn ID | Server saves the attempt, determines permissible disclosure and returns a scoped response or an explicit unavailable state. Free text must work even when the learner does not choose a named tool. |
| Reveal | Session, revision, next step or all steps | Server records exactly which step or full solution was delivered. A concept explanation can be useful without implying that the complete algorithm was shown. |
| Start or assess follow-up | Session, variant ID and learner response | Student view includes the variant prompt and its own attempt workspace. Server retains the transfer rationale, expected answer and judgement. Surface the mapping only after the learner finishes or explicitly requests help. |
| View learning record | Signed-in learner requesting their own history | Server summarizes supported observations with task context, assistance and uncertainty. Defer new evidence about the active transfer item until its first attempt ends so the profile cannot disclose the point of the exercise. |

An initial answer submission can be independent even if feedback comes afterward. Capture the submitted revision and its assistance status **before** delivering feedback. If a student retries the same variant after learning that their answer is wrong, record the revision as practice after feedback. Preserve the initial independent result. Do not silently reclassify a corrected answer as first-try success.

### Follow-ups and the small learner profile

Ask what the learner had to discover. If they needed help distinguishing a real observation from an arbitrary initial value, target that decision rather than the whole topic “loops.” If there was no mistake, target a central decision they made successfully. Construct a fresh problem that changes context, direction, representation or another meaningful condition while preserving the reasoning under test. Avoid decorating the old question with different names. Withhold skill labels, reference answers, telltale titles and explanations of the mapping until after the first attempt.

For each proposed variant retain a private rationale: the shared decision, why the surface task differs, its solution and assumptions, a case that defeats a remembered shortcut, and at least one acceptable alternative when available. For reviewed examples use a checked bank. For novel uploads generate a candidate, check its solvability and alignment, then serve it. If reliable validation fails, use a genuinely matching reviewed variant or say a checked follow-up is unavailable. No unrelated canned question. A correct guess on a single item is weak evidence. Seek a general method, trace or reason if needed. Extra credit for elegant code is beside the point.

Keep the profile modest and visible to the learner. Show, for example, “Identified an invalid starting value after a counterexample” and later “Chose a valid starting state on an unfamiliar task without a hint here.” Preserve the fact that the original was assisted. If they solve the follow-up through a valid method that bypasses the targeted decision, record successful completion and leave that reasoning unassessed. Add observations across different problems over time and let them affect one subsequent choice, such as offering a fresh context or fading a worked step. One error cannot justify a permanent label, and asking for help is a preference as well as a possible signal. Keep “independent” scoped to help shown by this app on that attempt; external help is unknown. Use actual observations for the private profile, even in demo mode.

A neutral question like “What would your method do on the input printed in the question?” may collect assessment evidence if it supplies no new clue. A diagnostic question that identifies an overlooked edge case gives help and must be recorded accordingly. If a hint is requested but fails to load, record the failure separately from a delivered hint. Revisiting the same exposed variant cannot produce a fresh independent result by resetting the screen.

## Milestone 3 · Verify, fix, and hand back evidence

Use [ACCEPTANCE-CASES.md](ACCEPTANCE-CASES.md) as behavioral tests. Build deterministic tests for branching, disclosure, assistance accounting, ownership, state transitions, and trusted checks. Use fixed model responses for repeatability. Exercise a deliberately incorrect model verdict, an overly revealing schema-valid reply, an unfamiliar correct answer, and a provider failure. Inspect both the UI and its student-facing API responses. Do one whole journey via normal UI entry points using a fresh class problem and one journey using reviewed content. For live provider checks use existing budget controls and suitable credentials if available. Mark each outcome live, simulated, manually inspected, or blocked. Never present a fixture run as live inference.

Read the repo's verification instructions. Run the relevant existing type, equation/render and service checks along with the new ones. Existing commands include pnpm run typecheck and package scripts test-equations, verify-math, verify-core and verify-community. Use a development database for database checks. Avoid repeated live calls when the provider is throttled. Check original math and Python problems, revision-safe reviews, explicit publication, and the public walkthrough after the new flow lands. Leave current public material and real accounts alone.

Record a short demo, or supply exact replay steps and screenshots if recording is unavailable. Show what the student sees and what they discover without exposing accounts or private class material. Use authored sample input. Identify live and reviewed paths. Report defects, limitations, commands run, results, and what needs a person to assess. Give Waleed a small list of product decisions only where real uncertainty remains.

When communicating with the team, keep one durable record in the draft PR. Put the initial code trace, build decisions, working demo instructions, case results and any remaining blockers there. If GitHub write access or live credentials are missing, give the owner a ready-to-copy summary and continue all local work that remains possible. Distinguish implementation decisions from product decisions the team still needs to resolve.

Use development compute for independent attempts to break the feature: vary students' phrasings, input order, legal implementations, and edge cases. Keep a few previously unseen prompts for the final check. A large number of nearly identical simulated conversations provides little extra evidence. Fix recurring failures at the narrowest reliable layer. Stop when the agreed product path and relevant checks pass. Keep the Ghaia claim concrete: show what help was delivered and what the learner subsequently accomplished.
