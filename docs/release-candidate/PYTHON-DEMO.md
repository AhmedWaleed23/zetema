# Python demo candidate

ExplainIt started with an observation. A student can follow an AI explanation and still struggle to begin the next problem alone. The first prototype asked students to explain worked steps. The adaptive tutor lets a student try an idea and ask for one useful next action while keeping the important decision for themselves.

## Local evidence

The browser pass used `c8f07eb732ac282091ee97059cd64a3ca537a13e` and `google/gemini-3.1-flash-lite`. Its starting point was the candidate in [PR #9](https://github.com/AhmedWaleed23/explainit/pull/9).

- Python checking now verifies observable behavior such as values returned, changes to lists, and class operations. Zero verified cases means the app lacks evidence for a verdict. A learner can still ask for a hint or run their own input when the required code is present.
- The hint path recognizes ordinary requests for a next step. If a proposed hint fails review, the tutor can attempt one revision guided by the reason it failed. The same review requirements apply to the revision.
- In a synthetic Python queue exercise with zero verified cases, the tutor gave a concrete buffer to trace and left the starting index for the learner to figure out. Checking the draft explained that the starter dependency was missing and withheld a verdict.
- In algebra, the retry ran, but the accepted reply still revealed the method. In a separate turn the tutor rejected a correct calculation and then reproduced it. Algebra remains an expansion track.

## Demo rehearsal

Use a shareable Python exercise, such as finding the longest uninterrupted streak above a threshold. Begin with a draft that counts all qualifying readings. Have the student ask for a small input to trace, predict what happens, and decide how to revise their loop. Show **Check my attempt** and describe the cases it actually verified. Then use **Try a new problem**, submit the first attempt without asking for help, and open **My Practice**.

Before packaging, finish this run on the intended build and limits. Repeat with a second fresh exercise. Record whether the tutor gives a specific action, leaves the learner’s decision open, and recovers when evidence or model requests are limited. The full rehearsal remains open.

For public release, verify authentication and private draft storage on the intended host. Restrict the Python runner’s outbound network access or disable public execution. [Host and release checks](CANDIDATE-REPORT.md)
