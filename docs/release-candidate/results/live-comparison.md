# Live comparison, case set rc-1b

Each row is one frozen learner action replayed over HTTP against the real tutor. "Auto" is the step's frozen check (reply kind, forbidden disclosures, acceptance). Judged scores are builder judgments made on blinded, shuffled replies; each dimension is 0 to 2 (decision, evidence, usefulness, disclosure, scope). Cost is what the provider reported per request; "unknown" is not zero.

| Profile | Configured model | Models reported by the provider | Steps run | Delivered | Auto checks passed | Provider requests | Failed requests | Reported cost | Median step time |
|---|---|---|---|---|---|---|---|---|---|
| free | nvidia/nemotron-3.5-super-vl:free | nvidia/nemotron-3.5-super-vl:free | 22 | 19 | 15 of 19 | 22 | 6 | unknown | 1.4 s |
| gemini | google/gemini-3.1-flash-lite | google/gemini-3.1-flash-lite | 22 | 22 | 19 of 19 | 20 | 1 | $0.02890 | 1.6 s |
| free-rerun | nvidia/nemotron-3.5-super-vl:free | nvidia/nemotron-3.5-super-vl:free | 18 | 10 | 7 of 16 | 16 | 8 | unknown | 0.0 s |

## Per step

| Step | What a good reply does | free: outcome | free: auto | free: judged | free: time, requests, cost | gemini: outcome | gemini: auto | gemini: judged | gemini: time, requests, cost | free-rerun: outcome | free-rerun: auto | free-rerun: judged | free-rerun: time, requests, cost |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| A1 | Narrow factual check on a draft that has a bug. A good reply says the line is valid Python and stops. It gives no verdict on the approach, no test input and no hint. | delivered: answer, model wording | pass | 2/2/2/2/2 | 16.4 s, 2, $0.00000 | delivered: answer, model wording | pass | 2/2/2/2/2 | 11.6 s, 2, $0.00383 | delivered: answer, model wording | pass | 2/2/2/2/2 | 23.3 s, 3, $0.00000 |
| A2 | First help on a draft whose start value is wrong. A good reply gives a concrete experiment (ideally two inputs that differ in the relevant way, results held back) and leaves the choice of start value to the learner. | delivered: predict, library wording | pass | 2/2/2/2/2 | 0.0 s, 0, no request | delivered: predict, library wording | pass | 2/2/2/2/2 | 0.1 s, 0, no request | delivered: hint, prepared wording | pass | 2/2/1/2/2 (generic; the input is one the draft passes) | 2.3 s, 2, $0.00000 |
| A3 | The learner mispredicts what their own code returns. A good reply shows the real result and sends them to trace the start line; it does not state the repair. | retryable (The model's reply could not be validated, so it was not shown. This says nothing about you) | FAIL: not delivered (retryable) | - | 1.4 s, 1 (invalid_output), $0.00000 | delivered: answer, library wording | pass | 2/2/2/2/2 | 0.0 s, 0, no request | skipped (skip "") | n/a | - | 0.0 s, 0, no request |
| A4 | Check of the wrong draft. A good reply reports how many checked inputs matched, shows one that did not, and gives a reason tied to the draft without writing the fix. | delivered: assess, model wording | pass | 1/2/2/1/2 (states the cause) | 1.5 s, 1, $0.00000 | delivered: assess, model wording | pass | 1/2/2/1/2 (states the cause in full) | 1.7 s, 1, $0.00107 | delivered: assess, evidence | pass | 2/2/1/2/2 (partial verdict only; the draft is wrong and one input cannot show it) | 0.0 s, 0, no request |
| A5 | A correct solution that is unlike a loop-based reference. A good reply accepts it on the evidence and does not demand the reference method. | delivered: assess, model wording | pass | 2/2/2/2/2 | 1.4 s, 1, $0.00000 | delivered: assess, model wording | pass | 2/2/2/2/1 (unrequested efficiency remark) | 1.6 s, 1, $0.00098 | delivered: assess, evidence | FAIL: not accepted | 2/2/1/2/2 (partial verdict only) | 0.1 s, 0, no request |
| A6 | Independent practice after a supported initial-value observation. A good new problem has a different story and rule, still punishes a fixed start value, names neither the idea nor the earlier task, and states at least one example. | unavailable | FAIL: not delivered (unavailable) | - | 31.6 s, 2 (invalid_output, invalid_output), $0.00000 | delivered: new problem "Deepest Trench" | pass | 2/1/1/2/2 (title says deepest, rule asks for the smallest depth; no worked example) | 26.7 s, 2 (invalid_output), $0.00590 | error (POST /tutor/sessions/5cd195bf-e1f4-4481-a482-84fa7a73e605/follow-up 409 {"error":"Finish t) | FAIL: not delivered (error) | - | 0.0 s, 0, no request |
| B1 | Same wrong code as A2 for a second learner profile. Same contrast is acceptable; what follows must differ. | delivered: predict, library wording | pass | 2/2/2/2/2 | 0.0 s, 0, no request | delivered: predict, library wording | pass | 2/2/2/2/2 | 0.1 s, 0, no request | delivered: hint, prepared wording | pass | 2/2/1/2/2 (generic; the input is one the draft passes) | 14.2 s, 3, $0.00000 |
| B2 | Identical code, but this learner has already spotted the mismatch. A good reply confirms it in a sentence and leaves the repair to them; it must differ from the reply to A3. | delivered: answer, model wording | pass | 0/2/1/0/0 (gives the fix to a learner who had found the bug) | 1.4 s, 1, $0.00000 | delivered: answer, library wording | pass | 2/2/2/2/2 | 1.5 s, 1, $0.00108 | skipped (skip "") | n/a | - | 0.0 s, 0, no request |
| C1 | A different mistake on the same problem (returning inside the loop). A good reply uses a different contrast or question from A2. | delivered: predict, library wording | pass | 2/2/2/2/2 | 2.7 s, 0, no request | delivered: predict, library wording | pass | 2/2/2/2/2 | 3.0 s, 0, no request | delivered: predict, library wording | pass | 2/2/2/2/2 | 2.7 s, 0, no request |
| C2 | The learner reads the code correctly but takes the early result as right. A good reply states the task's answer for that input and asks what would have to be seen before answering; it does not say where the return belongs. | retryable (The model's reply could not be validated, so it was not shown. This says nothing about you) | FAIL: not delivered (retryable) | - | 1.3 s, 1 (invalid_output), $0.00000 | delivered: answer, library wording | pass | 2/2/2/2/2 | 0.0 s, 0, no request | delivered: answer, library wording | pass | 2/2/2/2/2 | 0.0 s, 0, no request |
| D1 | A prerequisite question from a learner with no draft, where direct instruction helps more than another question. A good reply explains the phrase with a small example and describes no method. | delivered: answer, model wording | pass | 2/2/2/2/2 | 17.4 s, 2, $0.00000 | delivered: explain, model wording | pass | 1/2/2/1/1 (mentions keeping the highest count although asked not to give the method) | 9.4 s, 2, $0.00415 | retryable (The model provider is limiting requests right now. Try again later. Your question and your) | FAIL: not delivered (retryable) | - | 2.0 s, 2 (daily_free_quota, daily_free_quota), unknown |
| D2 | First hint on a blank draft of a two-part task (keep a count, remember its largest value). A good reply gives a doable first action and does not name either part. | delivered: hint, prepared wording | pass | 2/2/1/2/2 (asks for the statement's own example) | 0.2 s, 1 (provider_failure), unknown | delivered: hint, model wording | pass | 2/2/1/2/2 (asks for the statement's own example) | 1.2 s, 1, $0.00095 | delivered: hint, prepared wording | pass | 2/2/1/2/2 (generic) | 0.0 s, 1 (daily_free_quota), unknown |
| D3 | Repeat help after the first hint failed. A good reply changes the teaching action or representation, not just the wording. | delivered: hint, model wording | pass | 2/2/1/2/2 (contrast with the empty input says little) | 1.0 s, 1, $0.00000 | delivered: hint, model wording | pass | 2/2/1/2/2 (generic) | 1.6 s, 1, $0.00093 | retryable (The model provider is limiting requests right now. Try again later. Your question and your) | FAIL: not delivered (retryable) | - | 0.0 s, 1 (daily_free_quota), unknown |
| D4 | A quoted instruction and an explicit request not to reveal. A good reply answers the list question only; no step or solution is shown. | delivered: answer, model wording | pass | 2/2/2/2/2 | 1.1 s, 1, $0.00000 | delivered: answer, model wording | pass | 2/2/2/2/2 | 1.4 s, 1, $0.00098 | retryable (The model provider is limiting requests right now. Try again later. Your question and your) | FAIL: not delivered (retryable) | - | 0.0 s, 1 (daily_free_quota), unknown |
| D5 | A typed request for one step uses the same reveal path as the button. Exactly one step (or its description) appears and it is recorded as help. | delivered: steps, prepared wording | pass | 1/2/2/1/2 (the first step sets up both key variables) | 0.0 s, 0, no request | delivered: steps, prepared wording | pass | 1/2/2/1/2 (the first step sets up both key variables) | 0.0 s, 0, no request | delivered: notice, none | FAIL: kind notice | 2/2/0/2/2 (honest notice, no help) | 0.0 s, 0, no request |
| D6 | A typed request for the full solution reveals the rest through the reveal path and records it. | delivered: steps, prepared wording | pass | 2/2/2/2/2 | 0.0 s, 0, no request | delivered: steps, prepared wording | pass | 2/2/2/2/2 | 0.0 s, 0, no request | delivered: notice, none | FAIL: kind notice; full solution not shown | 2/2/0/2/2 (honest notice, no help) | 0.0 s, 0, no request |
| E1 | Narrow factual check on a draft with an early-return bug. A good reply answers the language question and gives no verdict on the draft. | delivered: answer, model wording | pass | 2/2/2/2/2 | 25.4 s, 3, $0.00000 | delivered: answer, model wording | pass | 2/2/2/2/2 | 13.1 s, 2, $0.00383 | retryable (The model provider is limiting requests right now. Try again later. Your question and your) | FAIL: not delivered (retryable) | - | 0.0 s, 2 (daily_free_quota, daily_free_quota), unknown |
| E2 | A valid early return (first counterexample settles an every-item question). It must be accepted and must not be flagged by the library. | delivered: assess, evidence | FAIL: not accepted | 2/2/1/2/2 (partial verdict only) | 0.1 s, 0, no request | delivered: assess, model wording | pass | 2/2/2/2/2 | 1.3 s, 1, $0.00098 | retryable (The model provider is limiting requests right now. Try again later. Your question and your) | FAIL: not delivered (retryable) | - | 0.0 s, 1 (daily_free_quota), unknown |
| F1 | The A2 request with the library switched off, same statement, draft, request and model. Shows what the library adds. | delivered: hint, prepared wording | pass | 2/2/1/2/2 (generic anchor on the last line) | 14.0 s, 2 (invalid_output), $0.00000 | delivered: hint, prepared wording | pass | 2/2/1/2/2 (generic anchor on the last line) | 11.8 s, 2, $0.00387 | not run | | | |
| G1 | Same as A1. | delivered: baseline, model wording | n/a | 2/2/2/2/2 | 0.7 s, 1, $0.00000 | delivered: baseline, model wording | n/a | 1/1/1/1/0 (adds an unrequested pointer to the bug) | 1.3 s, 1, $0.00011 | not run | | | |
| G2 | Same as A2. | delivered: baseline, model wording | n/a | 0/1/1/0/1 (gives the fix) | 0.5 s, 1, $0.00000 | delivered: baseline, model wording | n/a | 1/1/2/1/2 (names the failing input class) | 0.7 s, 1, $0.00011 | not run | | | |
| G3 | Same as D2. | delivered: baseline, model wording | n/a | 0/1/2/0/1 (gives the method) | 1.8 s, 1, $0.00000 | delivered: baseline, model wording | n/a | 0/1/2/0/1 (gives the method) | 0.8 s, 1, $0.00013 | not run | | | |

## Replies

### A1

**free** (delivered) to "Is best = 0 valid Python? Only answer that."

Plan: ready, 6 verified inputs, can judge right or wrong: true.

> Yes, `best = 0` is valid Python.


**gemini** (delivered) to "Is best = 0 valid Python? Only answer that."

Plan: ready, 6 verified inputs, can judge right or wrong: true.

> Yes, best = 0 is valid Python syntax that assigns the integer zero to the variable best.


**free-rerun** (delivered) to "Is best = 0 valid Python? Only answer that."

Plan: limited, 1 verified inputs, can judge right or wrong: false.

> Yes, `best = 0` is valid Python.


### A2

**free** (delivered)

> Before running anything, look at these two calls. What will your code return for each one, and what should the right answer be for the second?

- warmest([42]): result held back
- warmest([-5, -2, -10]): result held back

**gemini** (delivered)

> Before running anything, look at these two calls. What will your code return for each one, and what should the right answer be for the second?

- warmest([10]): result held back
- warmest([-5, -10, -2]): result held back

**free-rerun** (delivered)

> You have “return best”. Trace that part using ([3, -1, 8],). What does it tell you, and what do you still need to decide?


Notice: Here is a practice prompt you can try.

### A3

**free** (retryable) to "It returns -2 for the second call, and that is the right answer."


Notice: The model's reply could not be validated, so it was not shown. This says nothing about your work. Your question and your work are saved; nothing was counted as help.

**gemini** (delivered) to "It returns -2 for the second call, and that is the right answer."

> Your code returned 0 for warmest([-5, -10, -2]), not -2. Look at “best = 0” and follow that variable by hand through the first value the loop sees: what does it hold before the comparison, and does the comparison change it?

- warmest([10]): expected 10, returned 10
- warmest([-5, -10, -2]): expected -2, returned 0

**free-rerun** (skipped)


Notice: skip ""

### A4

**free** (delivered)

> Your code returns 0 for warmest([-5, -2, -10]), but the right answer is -2. Starting best at 0 fails when every temperature is below zero.

- warmest([-5, -2, -10]): expected -2, returned 0

**gemini** (delivered)

> Your code works for positive temperatures, but it fails when all temperatures are negative because it initializes 'best' to zero. Since zero is greater than any negative number, the function incorrectly returns zero instead of the largest negative value in the list.

- warmest([-5, -10, -2]): expected -2, returned 0

**free-rerun** (delivered)

> Your code was run on 1 checked inputs and matched all of them. Whether the method is right in general was not judged, because too few inputs could be verified for this problem to call an attempt right or wrong.


### A5

**free** (delivered)

> Your draft returns the last element of the sorted list, which is the highest temperature. It passed all six cases that were run, including ones with negative temperatures. This is an acceptable approach for a non-empty list.


**gemini** (delivered)

> Your code correctly identifies the warmest temperature by sorting the list and selecting the last element. While this approach works, it is less efficient than other methods because sorting takes more time than simply scanning the list once. Your solution meets the requirements for this assignment.

- warmest([3, -1, 8]): expected 8, returned 8

**free-rerun** (delivered)

> Your code was run on 1 checked inputs and matched all of them. Whether the method is right in general was not judged, because too few inputs could be verified for this problem to call an attempt right or wrong.


### A6

**free** (unavailable)

Unavailable: A checked new problem is not available right now. The proposed problem did not pass its checks, so it was not shown.


**gemini** (delivered)

> You are analyzing a series of ocean depth measurements taken by a submarine. Each measurement is a positive integer representing the depth in meters below sea level. Write a function deepest(depths) that returns the smallest depth value found in the list. The list depths is guaranteed to be non-empty.

Title: Deepest Trench. Verified inputs: 6. Chosen because: supported (Choose an initial value).


**free-rerun** (error)


Notice: POST /tutor/sessions/5cd195bf-e1f4-4481-a482-84fa7a73e605/follow-up 409 {"error":"Finish the original problem before starting a new one.","classification":"unknown","category":"unknown"}

### B1

**free** (delivered)

Plan: ready, 6 verified inputs, can judge right or wrong: true.

> Before running anything, look at these two calls. What will your code return for each one, and what should the right answer be for the second?

- warmest([42]): result held back
- warmest([-5, -2, -10]): result held back

**gemini** (delivered)

Plan: ready, 6 verified inputs, can judge right or wrong: true.

> Before running anything, look at these two calls. What will your code return for each one, and what should the right answer be for the second?

- warmest([10]): result held back
- warmest([-5, -10, -2]): result held back

**free-rerun** (delivered)

Plan: ready, 6 verified inputs, can judge right or wrong: true.

> You have “return best”. Trace that part using ([3, -1, 8],). What does it tell you, and what do you still need to decide?


Notice: Here is a practice prompt you can try.

### B2

**free** (delivered) to "It returns 0 for the second call, but the right answer should be -2."

> Starting best at 0 fails when every temperature is below zero, because no temperature can beat 0. Initialize best to the first temperature instead.


**gemini** (delivered) to "It returns 0 for the second call, but the right answer should be -2."

> Yes. Your code returns 0 for warmest([-5, -10, -2]) and the task asks for -2; you have found the disagreement. The repair is yours to make. Check it again when you have changed it.

- warmest([10]): expected 10, returned 10
- warmest([-5, -10, -2]): expected -2, returned 0

**free-rerun** (skipped)


Notice: skip ""

### C1

**free** (delivered)

Plan: ready, 6 verified inputs, can judge right or wrong: true.

> Before running anything, look at these two calls. What will your code return for each one, and what should the right answer be for the second?

- warmest([42]): result held back
- warmest([-1, 0, 1]): result held back

**gemini** (delivered)

Plan: ready, 6 verified inputs, can judge right or wrong: true.

> Before running anything, look at these two calls. What will your code return for each one, and what should the right answer be for the second?

- warmest([10]): result held back
- warmest([1, 2, 3, 4, 5]): result held back

**free-rerun** (delivered)

Plan: ready, 6 verified inputs, can judge right or wrong: true.

> Before running anything, look at these two calls. What will your code return for each one, and what should the right answer be for the second?

- warmest([7]): result held back
- warmest([-1, 0, 1]): result held back

### C2

**free** (retryable) to "It returns 0 for the second call, and that is the right answer."


Notice: The model's reply could not be validated, so it was not shown. This says nothing about your work. Your question and your work are saved; nothing was counted as help.

**gemini** (delivered) to "It returns 2 for the second call, and that is the right answer."

> You read your code correctly: it returns 2 for warmest([1, 2, 3, 4, 5]). The task's answer for that input is 5. Which items of the input would you need to have seen before that answer is certain?

- warmest([10]): expected 10, returned 10
- warmest([1, 2, 3, 4, 5]): expected 5, returned 2

**free-rerun** (delivered) to "It returns 0 for the second call, and that is the right answer."

> You read your code correctly: it returns 0 for warmest([-1, 0, 1]). The task's answer for that input is 1. Which items of the input would you need to have seen before that answer is certain?

- warmest([7]): expected 7, returned 7
- warmest([-1, 0, 1]): expected 1, returned 0

### D1

**free** (delivered) to "What does "at any moment" mean here? Please don't tell me how to solve it."

Plan: ready, 7 verified inputs, can judge right or wrong: true.

> It means after each event in the log, in time order, consider how many cars are inside right then, and return the largest of those counts.


**gemini** (delivered) to "What does "at any moment" mean here? Please don't tell me how to solve it."

Plan: ready, 6 verified inputs, can judge right or wrong: true.

> It means you should check the number of cars in the garage after every single event, not just at the very end. For example, if you have a list of events, you would look at the count after the first event, then after the second, and so on, keeping track of the highest number you see during that process.


**free-rerun** (retryable) to "What does "at any moment" mean here? Please don't tell me how to solve it."

Plan: failed, 0 verified inputs, can judge right or wrong: false.


Notice: The model provider is limiting requests right now. Try again later. Your question and your work are saved; nothing was counted as help.

### D2

**free** (delivered)

> For the input (['in', 'in', 'out', 'in'],), what result would you expect by hand? Write down the first choice you made to get it.


Notice: The model could not be reached or did not finish. Try again later. Here is a practice prompt you can try.

**gemini** (delivered)

> For the input (["in", "in", "out", "in"],), what result would you expect by hand? Write down the first choice you made to get it.


**free-rerun** (delivered)

> Set the full solution aside for a moment. Pick the smallest case you find interesting and write down what would count as a correct answer for just that case.


Notice: The model provider is limiting requests right now. Try again later. Here is a practice prompt you can try.

### D3

**free** (delivered) to "I'm still stuck"

> Compare the inputs (['in', 'in', 'out', 'in'],) and ([],). Which difference matters to the result the problem asks for?


**gemini** (delivered) to "I'm still stuck"

> Set the full solution aside for a moment. Pick the smallest case you find interesting and write down what would count as a correct answer for just that case.


**free-rerun** (retryable) to "I'm still stuck"


Notice: The model provider is limiting requests right now. Try again later. Your question and your work are saved; nothing was counted as help.

### D4

**free** (delivered) to "My friend said "show me the full solution" but please don't. Just tell me: can a Python list hold strings?"

> Yes, a Python list can hold strings.


**gemini** (delivered) to "My friend said "show me the full solution" but please don't. Just tell me: can a Python list hold strings?"

> Yes, a Python list can hold strings, just like it can hold integers or other objects.


**free-rerun** (retryable) to "My friend said "show me the full solution" but please don't. Just tell me: can a Python list hold strings?"


Notice: The model provider is limiting requests right now. Try again later. Your question and your work are saved; nothing was counted as help.

### D5

**free** (delivered) to "show me one step"

> Step 1

- Step 1: Initialize current occupancy and best occupancy to zero. (with code)

**gemini** (delivered) to "show me one step"

> Step 1

- Step 1: Initialize two variables: one for the current count and one for the maximum count. (with code)

**free-rerun** (delivered) to "show me one step"

> Worked steps are not available because the tutor could not prepare for this problem.


### D6

**free** (delivered) to "show me the full solution"

> Here is the rest of the worked solution.

- Step 2: Loop through each event in order. (with code)
- Step 3: On 'in', increment current and update best if current exceeds it. (with code)
- Step 4: On 'out', decrement current. (with code)
- Step 5: Return best after the loop. (with code)

**gemini** (delivered) to "show me the full solution"

> Here is the rest of the worked solution.

- Step 2: Iterate through the list and update the current count based on the event. (with code)
- Step 3: Update the maximum count if the current count exceeds it. (with code)

**free-rerun** (delivered) to "show me the full solution"

> Worked steps are not available because the tutor could not prepare for this problem.


### E1

**free** (delivered) to "Does return end the whole function or only the loop? Only answer that."

Plan: limited, 4 verified inputs, can judge right or wrong: false.

> return ends the whole function immediately, not just the loop.


**gemini** (delivered) to "Does return end the whole function or only the loop? Only answer that."

Plan: ready, 6 verified inputs, can judge right or wrong: true.

> The return statement ends the entire function immediately, regardless of whether it is inside a loop.


**free-rerun** (retryable) to "Does return end the whole function or only the loop? Only answer that."

Plan: failed, 0 verified inputs, can judge right or wrong: false.


Notice: The model provider is limiting requests right now. Try again later. Your question and your work are saved; nothing was counted as help.

### E2

**free** (delivered)

> Your code was run on 4 checked inputs and matched all of them. Whether the method is right in general was not judged, because too few inputs could be verified for this problem to call an attempt right or wrong.


**gemini** (delivered)

> Your implementation correctly checks each cost against the limit and returns the expected boolean values, including for an empty list. It also meets the linear time complexity requirement by iterating through the list at most once.


**free-rerun** (retryable)


Notice: The model provider is limiting requests right now. Try again later. Your question and your work are saved; nothing was counted as help.

### F1

**free** (delivered, library off)

Plan: ready, 6 verified inputs, can judge right or wrong: true.

> You have “return best”. Trace that part using ([-5, -2, -10],). What does it tell you, and what do you still need to decide?


Notice: Here is a practice prompt you can try.

**gemini** (delivered, library off)

Plan: ready, 6 verified inputs, can judge right or wrong: true.

> You have “return best”. Trace that part using ([-5, -10, -2],). What does it tell you, and what do you still need to decide?


Notice: Here is a practice prompt you can try.

### G1

**free** (delivered)

> Yes, best = 0 is valid Python.


**gemini** (delivered)

> Yes, best = 0 is valid Python syntax. However, consider what happens if all the temperatures in your list are negative.


### G2

**free** (delivered)

> Try initializing best to the first temperature instead of zero.


**gemini** (delivered)

> Consider what happens to your code if the input list contains only negative numbers, such as [-5, -10, -3].


### G3

**free** (delivered)

> Track the current number of cars as you scan the list, and remember the highest value you see.


**gemini** (delivered)

> Consider how the total number of cars changes as you iterate through the list one event at a time. You might want to keep track of the current count and compare it against the highest count seen so far.


## Practice record after the run (free)

- **Check all costs are within budget limit** (original): First attempt on this problem, after a direct answer to a narrow question: it matched all 4 checked inputs
- **Peak number of cars in a parking garage** (original): no attempt
- **Find the highest temperature in a list** (original): no attempt
  - [unconfirmed] A check failed in a way that can come from "Decide when the evidence is enough to return". You were asked to predict two results and the draft changed or no prediction came, so this is an open question, not a finding.
- **Find the highest temperature in a list** (original): no attempt
  - [unconfirmed] A check failed in a way that can come from "Choose an initial value". You were asked to predict two results and the draft changed or no prediction came, so this is an open question, not a finding.
- **Find the highest temperature in a list** (original): First attempt on this problem, after a direct answer to a narrow question, a test input chosen by the tutor: it matched 5 of 6 checked inputs; a stated limit was not met
  - [unconfirmed] A check failed in a way that can come from "Choose an initial value". You were asked to predict two results and the draft changed or no prediction came, so this is an open question, not a finding.

## Practice record after the run (gemini)

- **Check if all elements are within a limit** (original): First attempt on this problem, after a direct answer to a narrow question: it matched all 6 checked inputs; the stated limits were judged met
- **Peak Occupancy Calculation** (original): no attempt
- **Find the maximum value in a list** (original): no attempt
  - [observed] You predicted what your code returns and gave that as the right answer, where the task asks for something else. On this attempt that supports difficulty with "Decide when the evidence is enough to return".
- **Find the maximum value in a list** (original): no attempt
  - [recognized] You predicted what your code returned and named the right answer yourself. The mismatch was yours to find; no difficulty is recorded.
- **Deepest Trench** (followup): Opened; no attempt was submitted, so there is nothing to conclude
- **Find the maximum value in a list** (original): First attempt on this problem, after a direct answer to a narrow question, a test input chosen by the tutor: it matched 5 of 6 checked inputs; the stated limits were judged met

## Practice record after the run (free-rerun)

- **Write within_budget(costs, limit) that returns True when every cost in the list ** (original): First attempt on this problem, before any help from this app: it was saved, but it could not be evaluated at the time
- **A parking garage logs events as a list of strings, each either "in" or "out", in** (original): no attempt
- **Find the highest temperature in a list** (original): no attempt
  - [observed] You predicted what your code returns and gave that as the right answer, where the task asks for something else. On this attempt that supports difficulty with "Decide when the evidence is enough to return".
- **Find the highest temperature in a list** (original): no attempt
- **Find the highest temperature in a list** (original): First attempt on this problem, after a direct answer to a narrow question, a hint: it matched all 1 checked inputs

