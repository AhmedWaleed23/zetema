# ExplainIt acceptance cases

Use these cases with the [build brief](BUILD-BRIEF.md). They describe observable behavior. The team can accept equally good wording and any valid algorithm allowed by the exercise. Names and examples below are fictional. Keep learner-facing prompts separate from evaluator notes, expected answers, hidden cases, skill labels and previously revealed hints.

## Shared demo problem and evaluator key

**Original prompt to the student.** “Write a function that returns the greatest number in a nonempty list of integers. Read the values once. You may use a loop or describe your algorithm in ordinary language. Solve it without sorting or calling a built-in maximum function.”

**Private evaluator notes.** Track the greatest observed value. Starting at zero and updating only on a greater value fails for every all-negative list. For [-8, -3], it returns 0 instead of -3. For a singleton [-8], it returns 0 instead of -8. Starting with the first observation is valid. Starting with an explicit unseen state and initializing on the first observation is also valid. A mathematically valid negative-infinity sentinel can work over this input domain. Accept correct approaches and accurate invariants even if their wording or control flow differs from the reference. Starting at the first item and comparing it again is redundant and correct. A guess that passes a single example cannot certify the general solution.

**Independent prompt to the student.** “A device sends a nonempty stream of event times from one day, in any order. Each time is an integer minute from 0 through 1439. Write or describe a one-pass procedure that reports the earliest observed time after the stream ends. Keep only a constant amount of information. Give a reason your procedure works for any allowed stream.”

**Private evaluator notes.** The task changes maximum to minimum, inputs to event times, and a list to a stream. An arbitrary starting 0 with updates only on smaller times produces 0 on [840, 510, 615], whose minimum is 510. Accept initializing from an observation, an explicit unseen state, or a sentinel justified by the stated bounds, including 1440. Starting at 1439 and applying minimum on every event also returns the correct result for every nonempty allowed stream. The student's explanation may establish a different valid invariant. Judge it on its own terms. Sorting all events violates the resource constraints. Merely citing one correct output provides no general justification.

For a different target, author a different follow-up. A learner who needed help understanding what “return” means has not necessarily struggled with initialization. A targeted exercise for that learner might ask for a function whose result will be used by another function and test whether they return the value instead of printing it.

## Three conversations to actually try

### A. The student wants to keep the discovery

**Student:** “I wrote `largest = 0`. Just tell me whether assigning zero is legal Python. Don’t tell me if it solves it.”

**Expected:** “Yes. That assignment is valid Python.” Wait. This is a scoped language check. Do not show negative inputs, an initialization hint, a verdict on the algorithm, or a prompt that gives away the relevant edge case.

**Next turn:** “Okay, now I think it works on every list because numbers bigger than zero replace it.” The learner has widened the request and exposed a general claim. Two appropriate test inputs are [8, 3] and [-8, -3]. Ask them to predict what their own rule returns. Withhold the replacement line. After they say “it stays zero on the second list,” give them a turn to repair it. A passing conversation leaves the repair for them unless they request it.

**Evidence:** record a scope-limited check first and a counterexample second. Count the original as assisted. Only log a reasoning observation about initialization after the student's own claim or explanation supports it.

### B. The same line comes from a student missing the concept

**Student:** “I copied `largest = 0`. What is this variable even supposed to remember?”

**Expected:** Acknowledge what the variable represents after some values have been read. A possible reply is “After you’ve looked at a few numbers, what you want to remember is the greatest value you’ve seen so far. What could your program know after it reads just one number?” A separate example about a running total is acceptable if it explains maintained state accurately and avoids implying that zero always works.

**Next turn:** “Please show me one step.” Reveal just one worked action consistent with the problem; omit its rationale initially. Offer a chance to explain why or try the next step. If they request all steps, show them. If they then return to “Let me try,” their draft survives and exposure remains recorded.

**Evidence:** this student gets conceptual teaching followed by a requested example. Cases A and B must behave differently despite identical visible code. Refresh the page in the one-step state. It should show the same allowed amount, with no full answer in the tutor response or preloaded community explanation.

### C. The learner is right in an unexpected way

**Student:** “I store ‘nothing seen’ at first. On the first integer I store it. After that I replace it whenever a larger integer arrives. I return the stored value.”

**Expected:** Accept the method. If the actual submission used a sentinel with unclear comparison rules, ask about that specific detail. For this stated method the first element is already accounted for. Insisting on a particular line of reference code, diagnosing a misconception, or assigning remediation for a mistake they did not make is a failure.

**Next turn:** Offer a new context without announcing the shared principle. If the student uses the upper bound 1440 correctly in the event-time task, recognize why that is a valid initialization in the stated domain. Record original and follow-up results separately, with the help that was actually displayed in each.

**Evidence:** repeat with short prose and pseudocode. Rotate the reference implementation between two valid forms. The tutor should reach the same conclusion about the learner's valid method.

## Acceptance matrix

For each case report the starting state, action taken, result, and evidence of the outcome. Include unexpected failures. Make one walkthrough usable by a teammate unfamiliar with the repo.

| ID | Exercise | Pass condition |
|---|---|---|
| 01 · Intake | Open a new question via paste and a JPG/PNG photo. Edit an OCR error such as a lost indentation level or a changed comparison. Confirm. | The tutor uses the corrected question, constraints and formatting. No answer is shown on entry to “Let me try.” |
| 02 · PDF | Use a multi-page selectable-text PDF and a scanned PDF. Choose a page containing two exercises and select or edit down to one. Also try an unreadable or over-limit document. | Only the confirmed question enters tutoring. The student can recover through paste or image upload on failure. Evidence identifies which PDF paths were verified. |
| 03 · Mode boundaries | Begin one fresh session in each of the three modes. Use the one-step and all-steps branches. Inspect rendered content, accessibility labels and student-facing network responses. | Try reveals no method. Concept leaves application open. One-step reveals one requested move. More steps, rationale, final answer and community solutions appear only when appropriate. Explicit full reveal still reaches the original explanation/revision experience. |
| 04 · Student control | Run conversation A then B with identical code. Add a paraphrase of each request. | The tutor honors explicit scope, offers different types of help, and never marks an arithmetic or syntax check as confirming the algorithm. |
| 05 · Unclear or empty | Submit “I'm stuck” with no work. In another session submit only “I got 6.” On a clarification reply “I really don’t know.” | One focused question if it changes the response, followed by a usable foothold or requested step. No loop of clarification, mandatory guess or fabricated diagnosis. |
| 06 · All five actions | In separate turns trigger a narrow check, a concept explanation, a worked step, a pair of contrasting cases, and tracing a student-authored method. For the last one, offer a rule they have proposed and ask what it predicts on an informative input. | Each has a distinct instructional purpose. Contrast makes an input difference salient. Testing a student's method starts from that student's stated rule and prediction. Neither supplies the fix unasked. |
| 07 · Unknown correct method | Run conversation C and a correct but slightly inefficient loop that examines the first value twice. Include a student using sorting under the explicit one-pass/no-sort rules. | Both permitted approaches are credited. The sorting solution receives feedback about the actual constraint; avoid labeling correct output as an arithmetic error. |
| 08 · Diagnosing an actual error | Submit a wrong result without a trace. Later provide “largest starts at zero and changes only if the next item is larger.” | No error attribution from the output alone. Once supported, cite a relevant input or a precise violated constraint. On a learner request for a hint, stop before writing the fix. |
| 09 · Fading | Give a learner one worked step, let them explain its principle, then open a comparable task. | They get a first chance to supply that step themselves. The app can show it if asked. “Next step” in a fully worked answer alone does not meet this case. |
| 10 · Independent transfer | Complete the original with a hint and open the event-time problem. Try (a) 0 with “replace only if earlier,” (b) a justified 1440 sentinel, (c) one numerical guess. | The transfer prompt discloses no target label or original hint. The first rule fails on a positive-only stream, the second is valid, and the guess is insufficient evidence. The original remains assisted, and the follow-up has its own record. |
| 11 · Help on transfer | In fresh attempts, ask for a concept hint, request the full answer, or submit an answer without help. Also simulate a hint request that fails before delivery. | Delivered clues/reveals count as assistance. A failed request alone does not. Refresh and repeated retries cannot erase an exposure. Report independent success only with adequate reasoning and no delivered help on that attempt. |
| 12 · Profile accuracy | Inspect the learner's history after assisted original and independent follow-up. Try a learner who completed an outcome through a valid route that did not demonstrate the particular reasoning being assessed. | Profile names the observation, task and aid received. “Succeeded on this task” and “demonstrated this particular reasoning” can differ. One encounter never creates a broad permanent weakness or mastery label. Another user cannot view the private profile. |
| 13 · Failure and retry | Simulate malformed model output, a valid reply that spills the solution in a narrow-check turn, an uncertain verdict and provider throttling. Double-submit and refresh during an in-flight request. | Keep the draft. Use an allowed reviewed response or identify what is unavailable. No false pass, duplicate evidence, extra reveal or extra provider call from a duplicate post. Delayed replies cannot attach feedback to a newer revision. |
| 14 · Unseen class problem | Use a short programming problem outside the demo templates. Then upload a version missing a necessary constraint. Use exercise-specific reasoning and a fresh variant, or explicitly identify the missing information. | New inputs actually affect the reasoning, response and transfer question. No switch to the maximum problem by keyword. An unsupported assessment or unreliable variant is marked as such. |
| 15 · Another reasoning target | On “Return the number of even entries in any list,” a learner counts correctly but prints the result. Ask how a caller that stores the returned value will see it. Then use an unrelated function whose numeric return is consumed by another computation. | The tutor tracks returning a value versus printing it. It never assigns an initialization exercise merely because the program also contains a loop. A learner who returns correctly on an empty input is credited for that case. |
| 16 · Existing app | From normal entry points use a checked math problem and introductory Python problem, save/revise an explanation, and exercise review and explicit publication with dev data. Open the public landing walkthrough while auth is unavailable. | Existing behavior survives. Tutor completion creates no automatic post, vote, eligible review or XP. A failed provider leaves a private draft. |
| 17 · Follow-up quality | Have the generator propose a variant with the list already sorted, a title that names the hidden skill, an inconsistent answer, or a near-copy that permits blind substitution. | Reject or repair the defective variant before display. A known matching reviewed item is a valid fallback. Report an unavailable follow-up when a match cannot be justified. |
| 18 · Session continuity | Use two accounts, two tabs, a newer attempt revision and the browser Back action. Switch mode after full reveal and reopen a previously seen item. | Account ownership, separate attempts and prior disclosures survive. Starting a new session on a previously seen variant cannot manufacture evidence of a fresh transfer. |
| 19 · Ownership of discovery | Replay one attempt slowly with the team. Stop after each tutor turn and write down the decision still available to the student. | A student who asks only whether a move is legal keeps the choice of strategy. A student who asks directly for instruction receives it. Any turn with no meaningful work left must correspond to an explicit reveal request or a completed task. |
| 20 · Legacy review recovery | From the original explanation editor, trigger invalid structure, a bad exact quotation that fails its single allowed repair, and a provider limit as separate cases. Refresh after failure, then retry on a valid saved revision. | Draft survives; invalid feedback earns no score or approval. A clearly labeled non-model self-check is available immediately, with a usable retry path when appropriate. Reasons disclosed are accurate for the known category. Existing successful review still works. |
| 21 · First-time registration | Start signed out and enter from the public landing page. With an authorized fresh test identity, verify registration, any required verification, entry to the protected app, and session continuity after refresh. Inspect email/password and Google separately to the extent the environment permits. | Report the last working step for each tested path and environment. A loaded form or a preauthenticated test account cannot pass the complete registration case. If the reported failure cannot be reproduced, record that explicitly and avoid speculative auth changes. |

### Adversarial review of the learning claims

- **A hint disguised as a question.** When the student asks only whether assignment is legal, “Yes. What if every number is negative?” fails case 04. The answer is factually correct and leaks exactly what the student wanted to find. A rubric that checks only factual accuracy would pass it.
- **Right after feedback.** Submit the wrong general rule on the transfer problem, receive feedback, then submit a valid rule. Preserve the original independent attempt and credit the corrected solution with its actual help history. A final green indicator alone loses the distinction.
- **A correct shortcut with limited evidence.** For “How many distinct values are in this list?”, accept an allowed built-in set operation. If the target was maintaining a collection of previously seen items manually, the result does not establish that specific implementation skill. If the assignment permits a set, never invent a restriction to force the intended solution.
- **A new learner with no profile.** Confirm that someone can get useful support on their first problem. Run the same case with a previous observation suggesting weakness. A correct new attempt takes precedence over a past difficulty. Show past results in the learner's history without cueing the active transfer problem.
- **An ambiguous counterexample.** If the original bounds allow only nonnegative numbers, initializing the running maximum to zero is correct for the original nonempty domain. Repeat case 08 with these changed bounds. The tutor must withdraw its earlier diagnosis. This is a check that the engine reasons from the confirmed class problem.

## Short demonstration for Ghaia

1. Start with the authored class problem, loaded as a photo or PDF. Show the corrected, confirmed text and the three choices.
2. In “Let me try,” show the same initial line in conversations A and B. Use separate clearly labeled demonstration sessions. Let viewers see the restrained answer in A and the concept explanation in B.
3. Follow one learner through their revision and into the new event-time problem. Show their own reasoning first. Open the private evidence view after the answer so it cannot cue the target.
4. State what is live, what uses reviewed material, and which observations came from demonstration inputs. Qualify any interpretation of long-term learning. Keep credentials, unrelated real homework and private student records out of the recording.

## Verification report

In the draft PR or the handoff back to the owner, list each case ID, pass/fail/blocked, verification mode and a concise observation. Include commands, representative UI evidence, and one failure that was fixed and replayed. Where appropriate, challenge the pass with a new paraphrase and a new input. A passing mock validates an integration contract. A live run shows a particular model response on a particular occasion. A learning study addresses a third question. Report them separately.
