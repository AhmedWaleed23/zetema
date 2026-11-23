# Reading the code behind ExplainIt

Suppose a student types `largest = 0` and asks, “Is this legal Python?” You know the reply you want: “Yes, that assignment is valid Python.” Now comes the engineering question: **which part of an app makes sure the reply stops there?**

You can learn most of ExplainIt's architecture by following that question. First trace a button that works on `main`. Then read a small algebra lesson that already implements an independent attempt. Finally, use both to reason through the proposed programming tutor. As of November 23, 2026, the `adaptive-tutor` branch contains the build brief, research and acceptance cases. The source links below point to the revisions used for this walkthrough.

## 1. Follow one click in the current app

Open the problem page and find the review button. This is the important part of its click handler:

```tsx
onClick={() => draft && review.mutate(draft.id)}
```

Read it from left to right. When the student clicks, React runs the function after the arrow. If a saved draft exists, the page starts a review using that draft's ID. An ID identifies a record already stored by the app. A *mutation* here means an operation that can change saved state. Scroll up to `const review = useMutation(...)`. Its `mutationFn` calls `reviewExplanation(eid)`. Its success handler applies the returned draft to the page. Its error handler displays a notice. You have just traced the browser's part of a review. [Button](https://github.com/AhmedWaleed23/explainit/blob/b461a163b401bcf3c117eecf989417bb1980fdee/artifacts/explainit/src/pages/problem.tsx#L228) · [Review handlers](https://github.com/AhmedWaleed23/explainit/blob/b461a163b401bcf3c117eecf989417bb1980fdee/artifacts/explainit/src/pages/problem.tsx#L100-L112)

Next, open the server route `POST /explanations/:id/review`. A *route* is a function that receives a particular kind of request. Here the server reads the explanation ID from the URL and gets the learner's identity from the signed-in request. It calls a server function also named `reviewExplanation`. The matching names are easy to miss: the browser asks for a review; the server function owns the work. [Review route](https://github.com/AhmedWaleed23/explainit/blob/b461a163b401bcf3c117eecf989417bb1980fdee/artifacts/api-server/src/routes/explainit.ts#L91-L94)

In the server function, look for `initial.content`. This is the learner's saved wording. The service retrieves the reference solution, checks the draft revision and looks for a reusable review. When it needs a fresh assessment, it sends the problem, reference and explanation to the model through OpenRouter. The server validates the reply before saving the assessment. The browser receives the result. PostgreSQL is what lets the learner refresh the page and pick up the saved draft. [Review service](https://github.com/AhmedWaleed23/explainit/blob/b461a163b401bcf3c117eecf989417bb1980fdee/artifacts/api-server/src/lib/review-service.ts#L8-L68) · [Provider review](https://github.com/AhmedWaleed23/explainit/blob/b461a163b401bcf3c117eecf989417bb1980fdee/artifacts/api-server/src/lib/openrouter.ts#L157) · [Explanation tables](https://github.com/AhmedWaleed23/explainit/blob/b461a163b401bcf3c117eecf989417bb1980fdee/lib/db/src/schema/explainit.ts#L19-L46)

**Try tracing this yourself.** A student submits revision 1 for review and then saves revision 2 in another tab. Which revision did the model read? Before scrolling to the end of the service, predict which fields you would check before attaching the review. Then find the `UPDATE explanations` statement near `staleSolution` and read its `WHERE` conditions. This is a database rule protecting a learning decision: feedback on yesterday's reasoning could mislead someone reading today's draft. [Applying a review](https://github.com/AhmedWaleed23/explainit/blob/b461a163b401bcf3c117eecf989417bb1980fdee/artifacts/api-server/src/lib/review-service.ts#L68-L94)

## 2. Find the point where the new experience would begin

In the submission page, `confirm` and `generate` are two distinct actions. Confirmation stores the question as the learner understood it. Generation asks for a worked solution, and the browser then navigates to the problem page. In `problem-service.ts`, find the object with `steps`, `finalAnswer` and `checked: false`. Those fields mean the server has a generated reference, including an answer, whose accuracy has yet to be checked manually. [Confirm and generate in the browser](https://github.com/AhmedWaleed23/explainit/blob/b461a163b401bcf3c117eecf989417bb1980fdee/artifacts/explainit/src/pages/submit.tsx#L70-L90) · [Constructing the reference](https://github.com/AhmedWaleed23/explainit/blob/b461a163b401bcf3c117eecf989417bb1980fdee/artifacts/api-server/src/lib/problem-service.ts#L85-L109)

This gives your three choices a natural home: **after confirmation, before displaying the worked solution**. The original problem-detail route returns the problem, published explanations and the learner's own draft. That makes sense for a page designed to teach from a worked example. “Let me try” needs a smaller response: the question, constraints, workspace and any help the learner has already selected. Hiding a solution panel while sending all its content to the page would leave other ways to reveal the answer accidentally. [Current problem-detail response](https://github.com/AhmedWaleed23/explainit/blob/b461a163b401bcf3c117eecf989417bb1980fdee/artifacts/api-server/src/routes/explainit.ts#L72-L77) · [Current problem presentation](https://github.com/AhmedWaleed23/explainit/blob/b461a163b401bcf3c117eecf989417bb1980fdee/artifacts/api-server/src/lib/problem-service.ts#L30-L32)

## 3. Read a working example of an independent attempt

On the separate algebra-demo branch, open `MissingRootLesson`. Its state contains `stage`, `hintsSeen`, `solutionRevealed` and `submission`. *State* is the information the page needs to remember between actions. The lesson uses those values to decide which controls are available. This demo keeps them in the tab; refreshing clears the lesson. [Algebra lesson state](https://github.com/AhmedWaleed23/explainit/blob/032a305ad48d64b281689ddcc5082767ae702c3e/artifacts/explainit/demo/src/missing-root-lesson.tsx#L6-L30) · [Lesson component](https://github.com/AhmedWaleed23/explainit/blob/032a305ad48d64b281689ddcc5082767ae702c3e/artifacts/explainit/demo/src/missing-root-lesson.tsx#L83-L103)

Now read `submitIndependent`. It calls `checkSolutionSet(state.independent, [0, 4])`. Predict what happens if a student enters just `4`. The checker first asks whether any submitted number is outside the expected set. Four passes that test. Then it asks whether an expected number is missing. Zero is missing, so the result is `incomplete`. A format it cannot read produces `unsupported` and allows the learner to enter an answer again. This is an assessment you can understand by reading two functions; it needs no model call. [Submit an independent answer](https://github.com/AhmedWaleed23/explainit/blob/032a305ad48d64b281689ddcc5082767ae702c3e/artifacts/explainit/demo/src/missing-root-lesson.tsx#L110-L119) · [Check the set of solutions](https://github.com/AhmedWaleed23/explainit/blob/032a305ad48d64b281689ddcc5082767ae702c3e/artifacts/explainit/demo/src/solution-set.ts#L36-L64)

That lesson knows its expected answers ahead of time. The new design has to handle a much harder input: a student's own programming problem, their partial method and the particular question they asked about it.

## 4. Trace the proposed tutor through two messages

Assume a homework question asks for the greatest integer in a nonempty list, read in one pass. Two learners write the same line. Follow the decisions in this table as if you were the server. These are proposed behaviors from the build brief. [Tutor build brief](https://github.com/AhmedWaleed23/explainit/blob/5e2cf64ca0640d0446b27445fa608208707e5283/docs/adaptive-tutor/BUILD-BRIEF.md)

| Decision | “Is assigning zero legal Python?” | “I think zero works for every list.” |
|---|---|---|
| What did the learner ask about? | Whether the assignment is allowed by the language. | Whether the chosen starting value makes the algorithm correct. |
| What does the tutor need? | The line and the narrow scope of the question. | The full problem constraints and how the student updates the running value. If the rest of the method is unclear, ask about it. |
| Which reply fits? | “Yes, that assignment is valid Python.” Stop there. | If their rule replaces zero only with larger values, ask them to predict its output on `[-8, -3]`. Wait for the prediction. |
| Which decision still belongs to them? | Whether zero is a good starting value. | Why the prediction conflicts with the required answer, and how to repair the method. |

**Where does the intelligence go?** The model can interpret an open-ended message and suggest a teaching action. The server knows the selected help mode, the exercise's constraints, the draft revision and what has been shown. It can constrain which actions are allowed, validate a proposed reply, and choose a short reviewed response for a narrow check. The page displays the allowed result. If the learner asks for all worked steps, that explicit choice can change how much the server returns. The build brief calls for using the existing model connection. Designing these decisions and remembering their outcomes is application programming. [Build contract](https://github.com/AhmedWaleed23/explainit/blob/5e2cf64ca0640d0446b27445fa608208707e5283/docs/adaptive-tutor/BUILD-BRIEF.md) · [Two conversations with the same code](https://github.com/AhmedWaleed23/explainit/blob/5e2cf64ca0640d0446b27445fa608208707e5283/docs/adaptive-tutor/ACCEPTANCE-CASES.md)

Consider one small change in the homework: **all inputs are guaranteed nonnegative**. Zero is then a valid starting value for this maximum algorithm. If the tutor still diagnoses an initialization mistake, it has learned the demonstration by heart. This is why the acceptance cases change the *constraint* as well as the student's wording.

## 5. Understand what the profile would record

Imagine the learner corrected their algorithm after the negative-list example. Later, they receive event times in arbitrary order and must report the earliest time in a nonempty stream. The new exercise asks them to recognize a related starting-value decision in a different setting. Giving them a title such as “Practice choosing the correct starting value” would spoil the very recognition you want to observe.

The proposed records would let you distinguish three things:

| Event | What it would establish |
|---|---|
| The tutor gave a counterexample, then the learner corrected the maximum algorithm. | They repaired the method after that particular help. |
| On the event-time question, the learner independently proposed a general procedure, justified it and satisfied the constraints. | They completed this variation unaided within ExplainIt. The reason they gave determines which skill the app can credit. |
| They submitted an incorrect rule, received a clue and then corrected it. | Their first attempt was unaided and incorrect. Their later success was assisted. Both observations matter. |

A final “correct” flag cannot recover that history. The proposed server needs to record the attempt and its help status **before** it delivers feedback. If the model's reply is unusable, record the failure separately from a hint actually delivered. The current reviewer already distinguishes a saved draft from a valid score; the new tutor extends that distinction to each learning turn. [Existing invalid-feedback handling](https://github.com/AhmedWaleed23/explainit/blob/b461a163b401bcf3c117eecf989417bb1980fdee/artifacts/api-server/src/lib/openrouter.ts#L148-L178) · [Transfer and profile cases](https://github.com/AhmedWaleed23/explainit/blob/5e2cf64ca0640d0446b27445fa608208707e5283/docs/adaptive-tutor/ACCEPTANCE-CASES.md)

## A first reading session

Start with the two source links in section 1 for the button and the route. On paper, finish the sentence “When I click Review, the browser sends ___, the server loads ___, and the page displays ___.” Then open the solution-set checker in section 3 and trace `4`, `0, 4` and an unsupported expression by hand. When those paths make sense, try designing the smallest response a “Let me try” page should receive. That exercise takes you from reading someone else's implementation to making an architectural decision about your own.
