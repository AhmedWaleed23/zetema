# Pilot kit for an owner-led session with real learners

Nothing in this kit has been run with a person. It is a ready sheet for the owner. Results from it are evidence about those learners and those sessions only; they are kept separate from every scripted and live-model result in the candidate report.

## Before the session

1. Ask each learner for permission in plain words: what is saved (their problem text, drafts, questions, the tutor's replies and run results), who will read it (the owner), that they can stop at any time, and that nothing affects a grade. Do not record names; use P1, P2 and so on. Skip anyone under 18 unless the university's rules for that are met.
2. Use test accounts made for the pilot, not personal ones.
3. Pick one problem the learner has not solved before. The three synthetic problems in `artifacts/api-server/tests/live/cases.json` (`warmest`, `peak`, `within_budget`) are safe to use; a current course assignment is not, unless its instructor agrees.
4. Decide the hint order for this learner before they start (see "Fixed-order comparison").

## During the session (about 25 minutes)

The learner works alone in the workspace. The observer does not help with the problem and writes down only what is on the sheet.

| Time         | What the learner does                                                  | What the observer records                                                                                          |
| ------------ | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| 0 to 3 min   | Reads the problem and writes a first move without asking the tutor.    | The first move in the learner's words or code. Was it made before any help?                                        |
| 3 to 15 min  | Works, asking the tutor whenever they want.                            | Each request in order: what they asked for (a fact, a hint, a check, a step, the solution) and what they did next. |
| 15 to 22 min | Chooses **Try a new problem** and submits a first answer without help. | First move, whether help was opened before the first check, and the first check's result.                          |
| 22 to 25 min | Answers the two questions below.                                       | Their answers, word for word.                                                                                      |

Ask, in this order, and write the answers down exactly:

1. "Which decision in that problem felt like yours?"
2. "Did the tutor reveal something you wanted to work out yourself? If so, what?"

## Scoring sheet

Score each line separately. Do not add them up.

| Line                                      | 0                                           | 1                                            | 2                                              |
| ----------------------------------------- | ------------------------------------------- | -------------------------------------------- | ---------------------------------------------- |
| Independent first move (original problem) | none before help                            | a move, but not toward the task              | a relevant move before any help                |
| Reasoning (original problem)              | cannot say why their code does what it does | explains part of it                          | explains the key decision in their own words   |
| Correctness (original problem)            | not accepted                                | accepted after a worked step or the solution | accepted with hints or checks only, or unaided |
| Independent first move (new problem)      | none before help                            | a move, but not toward the task              | a relevant move before any help                |
| First check on the new problem            | not reached                                 | reached after help                           | reached before any help                        |
| Decision ownership (question 1)           | names nothing                               | names something the tutor told them          | names a decision they made                     |
| Premature disclosure (question 2)         | says yes and names it                       | unsure                                       | says no                                        |

"Assisted completion" (finished after a worked step or the full solution) is written down as such and is never counted as an independent result.

## Fixed-order comparison (optional)

To compare adaptive help with a sensible fixed order on the same hints and practice time, alternate learners between two conditions and decide the order before the session:

- **Adaptive:** the learner uses the workspace as it is.
- **Fixed order:** the observer asks the learner to use only the hint button, at most three times, and nothing else before their first check. (The prepared prompts come in a fixed order when the library is off: start the server with `EXPLAINIT_DIAGNOSIS_LIBRARY=off`.)

Use the same problem, the same time limit and the same scoring sheet. With fewer than about ten learners per condition, report each learner's lines side by side and draw no conclusion about which is better.

## Later uncued item (optional)

One to two weeks later, give the same learner one new problem that needs the same decision in a different setting, with no tutor and no mention of the earlier session. Record only the first move and whether the decision appears. This is the only part of the kit that says anything about retention.

## What to export

For each learner: the observation sheet, and from **My practice** the entry for the original and the new problem (the text of the observation lines and which of them the learner disputed). Remove account identifiers before sharing.
