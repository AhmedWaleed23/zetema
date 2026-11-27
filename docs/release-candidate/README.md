# Start the ExplainIt release candidate

You already have collaborator access to this private repository. Use your own GitHub login. The tested source, the Claude brief, and the development evidence are here.

## Start the build

1. This handoff is under owner review in [PR #8](https://github.com/AhmedWaleed23/explainit/pull/8). While it is open, use your own clean checkout and start from its branch with the commands below. The ancestry check should exit successfully. If #8 has already merged, substitute `origin/main` in both commands below that name the handoff branch. If resuming an existing candidate, return to that branch and PR.

   ```sh
   git fetch origin
   git merge-base --is-ancestor e577078b0bc28fe40d96f4681c514bd6c9aea941 origin/handoff/release-candidate
   git switch -c release/claude-candidate origin/handoff/release-candidate
   ```

2. Give Claude access to this checkout. The owner supplies the **Chapters** and **Assignments 1–10** ZIPs separately. Put them in a private directory outside the checkout and tell Claude their local paths. Assignment 11 stays with the owner until the candidate and scoring rules are frozen.

3. Start Claude with this instruction:

   > Read `docs/release-candidate/CLAUDE-RELEASE-CANDIDATE-MEGA-PROMPT.md` in full and execute it on the current candidate branch. Start with the evidence index below. Record the exact starting revision. Work through the available checks and return one draft PR for owner review. Use the course archives at the private paths I provide. Follow the budget and holdout rules in the brief.

4. Push the candidate branch using your collaborator access. While #8 is open, open your own **draft PR against `handoff/release-candidate`** so its diff shows just the new build. Once #8 merges, retarget your draft to `main`, integrate any intervening changes and retest. If #8 has already merged when you start, target `main` directly. Include the tested revision, results, limitations, and owner decisions. The owner handles final approval, deployment and the Ghaia submission.

**[Open the complete Claude prompt](CLAUDE-RELEASE-CANDIDATE-MEGA-PROMPT.md)**

## Live testing

Start Claude **once**. The brief asks it to build one candidate, test the free OpenRouter model first, then replay the same cases with paid Gemini through OpenRouter. Claude handles the server restart, fresh test sessions and side-by-side report.

1. Load a dedicated OpenRouter development key as `OPENROUTER_API_KEY` in the server's secret manager or a private environment file outside the checkout. One key works for both models. If the owner supplies two OpenRouter keys, use two private files and tell Claude which path goes with each pass. Keep credential values out of chat, Git, screenshots and logs.
2. Give Claude the allowed Gemini model (`google/gemini-3.1-flash-lite`) and the owner's written spending and request ceilings. Until authorized, Claude can finish the free and offline work and report the paid pass as pending.
3. Claude turns off ExplainIt's per-minute and daily request caps during both local model comparisons and restores them for the rate-limit tests and deployment rehearsal. OpenRouter's own limits and the owner's budget still apply. Use test accounts and revoke the development key after the rehearsal.

## Evidence

| Question | Read |
|---|---|
| What did earlier versions deliver, and what stayed open? | [Verification report](../adaptive-tutor/REDESIGN-VERIFICATION.md), [acceptance cases](../adaptive-tutor/ACCEPTANCE-CASES.md), [handoff decisions](evidence/NEXT-CLAUDE-HANDOFF-NOTES.md) |
| Why these teaching moves? | [Research notes](../adaptive-tutor/RESEARCH-NOTES.md), [original tutoring design](evidence/ExplainIt-research-and-tutoring-design.md) |
| How did the tutor behave before the fixes? | [Benchmark and transcripts](evidence/ExplainIt%20tutoring%20baseline.md), [development cases](evidence/pedagogy-cases.json) |
| What did the hint fixes demonstrate? | [Six live turns](evidence/hints-final-results.jsonl), [service checks](evidence/hints-release.log), [plan checks](evidence/hints-plan-release.log) |
| Which earlier successes and failures should the candidate reproduce? | [Independent browser journey](evidence/live-follow-final.log), [rejected follow-up](evidence/live-rle-final.log), [sparse plan](evidence/batch-final.log) |

The older build and redesign briefs document the project's history. The linked release-candidate prompt governs this run. Reviewers should be able to distinguish a scripted reply, a real Python execution, a live model turn, and a real learner's independent work.
