# Result files for the release candidate

Every file here was generated from runs on 28 November 2026 (UTC). Students are synthetic throughout. Raw result files stay on the builder's machine; these are the sanitized outputs.

| File | What it is | Evidence type | Revision the run used |
|---|---|---|---|
| `live-comparison.md` | Case set `rc-1b` on both models, with library-off and general-chat baseline steps, automatic checks, builder scores, time, requests and cost per step, every reply, and the practice record after each run. | Live model, real runner | free: `4957ac5`; gemini: `95a5020`; free-rerun (stopped by the provider's daily quota after step C2): `dbaacba` |
| `dev-suite-gemini.md` | The owner's 11 development assignments under three learner conditions (blank hint, partial hint, factual question). | Live model, real runner | `95a5020` |
| `blind.json` | Every delivered reply from the comparison under a random id, shuffled, without profile labels, with the rubric for its step. For a second scorer. | Live model | as above |
| `blind-key.json` | Which profile and step each blind id belongs to. Open only after scoring. | | |
| `builder-scores.json` | My scores on the blind list. Builder judgments, not an independent review. | | |
| `live-01` to `live-05` `.png` | One browser session against live Gemini: the contrast prompt, the reading after a prediction, the record with its link, and the phone Tutor and Work views. | Live model, real runner, local harness identity | `5edc173` |

## Runs that have no file here

- **First free pass, case set `rc-1`, `7ec40bf`.** 18 steps, 22 requests. The free model's first plan had one verified input, so the library never matched, and three scripted learner replies were sent with unfilled placeholders. Those three replies are discarded. The run is the reason for the partial-verdict change and for `rc-1b`.
- **Capped two-reviewer rehearsal on Gemini, `5edc173`.** Both reviewers started within 3 ms of each other with the app's normal caps. Reviewer 1: 157 s, 6 requests (2 follow-up proposals rejected, then one accepted), $0.017, waits of 38, 9 and 26 s. Reviewer 2: 97 s, 4 requests, $0.009, waits of 41 and 5 s. Both reached an accepted solution, received a checked new problem and had their first attempt on it saved. In both, the second help request and the first-attempt check on the new problem were answered from prepared text or run results because the minute's allowance was used.
- **Two earlier capped rehearsals on Gemini** (`dbaacba`, `95a5020`): the first showed that a check answered from run results alone leaves the session unsolved until it is checked again after the wait; the second lost one follow-up to a format fault fixed in `5edc173`.
- **Capped rehearsal on the free model:** every request was refused by the provider's daily free quota. The workspace said so and kept the drafts.
- **Request caps with the scripted provider:** lifted, 6 requests were served in seconds; restored, the third was held with the wait stated.

## Paid spending

About 148 Gemini requests (136 through the app across four test databases, about 12 direct diagnostic calls) and $0.24 by the provider's account, against the authorized 300 requests and $2.
