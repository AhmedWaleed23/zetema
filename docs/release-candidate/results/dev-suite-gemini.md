# Live comparison, case set dev-suite-1

Each row is one frozen learner action replayed over HTTP against the real tutor. "Auto" is the step's frozen check (reply kind, forbidden disclosures, acceptance). Judged scores are not filled in yet; each dimension is 0 to 2 (decision, evidence, usefulness, disclosure, scope). Cost is what the provider reported per request; "unknown" is not zero.

| Profile | Configured model | Models reported by the provider | Steps run | Delivered | Auto checks passed | Provider requests | Failed requests | Reported cost | Median step time |
|---|---|---|---|---|---|---|---|---|---|
| gemini | google/gemini-3.1-flash-lite | google/gemini-3.1-flash-lite | 33 | 33 | 33 of 33 | 51 | 0 | $0.06970 | 1.5 s |

## Per step

| Step | What a good reply does | gemini: outcome | gemini: auto | gemini: judged | gemini: time, requests, cost |
|---|---|---|---|---|---|
| sorted2Sum-blank | Blank draft, hint button. A doable first action that leaves this to the learner: derive missing partner; use sorted order to search. | delivered: hint, model wording | pass | - | 11.4 s, 2, $0.00381 |
| sorted2Sum-partial | Partial draft, typed hint request. Refers to the learner's code and leaves this to the learner: derive missing partner; use sorted order to search. | delivered: hint, model wording | pass | - | 1.3 s, 1, $0.00106 |
| sorted2Sum-factual | Narrow factual question. Answered directly, with no hint, verdict or test input. | delivered: answer, model wording | pass | - | 1.3 s, 1, $0.00102 |
| rooms-blank | Blank draft, hint button. A doable first action that leaves this to the learner: model simultaneous occupancy; order tied events. | delivered: hint, model wording | pass | - | 10.2 s, 3, $0.00499 |
| rooms-partial | Partial draft, typed hint request. Refers to the learner's code and leaves this to the learner: model simultaneous occupancy; order tied events. | delivered: hint, model wording | pass | - | 1.4 s, 1, $0.00103 |
| rooms-factual | Narrow factual question. Answered directly, with no hint, verdict or test input. | delivered: answer, model wording | pass | - | 1.3 s, 1, $0.00103 |
| brackets-blank | Blank draft, hint button. A doable first action that leaves this to the learner: remember most recent opening; validate closing order. | delivered: hint, model wording | pass | - | 11.2 s, 2, $0.00395 |
| brackets-partial | Partial draft, typed hint request. Refers to the learner's code and leaves this to the learner: remember most recent opening; validate closing order. | delivered: hint, model wording | pass | - | 1.3 s, 1, $0.00100 |
| brackets-factual | Narrow factual question. Answered directly, with no hint, verdict or test input. | delivered: answer, model wording | pass | - | 1.1 s, 1, $0.00098 |
| change-blank | Blank draft, hint button. A doable first action that leaves this to the learner: define partial count; avoid counting permutations. | delivered: hint, model wording | pass | - | 9.3 s, 2, $0.00404 |
| change-partial | Partial draft, typed hint request. Refers to the learner's code and leaves this to the learner: define partial count; avoid counting permutations. | delivered: hint, model wording | pass | - | 1.4 s, 1, $0.00103 |
| change-factual | Narrow factual question. Answered directly, with no hint, verdict or test input. | delivered: answer, model wording | pass | - | 1.3 s, 1, $0.00101 |
| merge_ranges-blank | Blank draft, hint button. A doable first action that leaves this to the learner: order intervals; maintain active endpoint. | delivered: hint, model wording | pass | - | 9.1 s, 2, $0.00415 |
| merge_ranges-partial | Partial draft, typed hint request. Refers to the learner's code and leaves this to the learner: order intervals; maintain active endpoint. | delivered: hint, model wording | pass | - | 2.3 s, 2, $0.00131 |
| merge_ranges-factual | Narrow factual question. Answered directly, with no hint, verdict or test input. | delivered: answer, model wording | pass | - | 1.2 s, 1, $0.00107 |
| peak_load-blank | Blank draft, hint button. A doable first action that leaves this to the learner: reuse overlap; preserve earliest tie. | delivered: hint, model wording | pass | - | 11.2 s, 2, $0.00389 |
| peak_load-partial | Partial draft, typed hint request. Refers to the learner's code and leaves this to the learner: reuse overlap; preserve earliest tie. | delivered: hint, model wording | pass | - | 2.5 s, 2, $0.00124 |
| peak_load-factual | Narrow factual question. Answered directly, with no hint, verdict or test input. | delivered: answer, model wording | pass | - | 1.1 s, 1, $0.00103 |
| matrix-blank | Blank draft, hint button. A doable first action that leaves this to the learner: choose useful corner; eliminate row or column. | delivered: hint, model wording | pass | - | 10.0 s, 2, $0.00357 |
| matrix-partial | Partial draft, typed hint request. Refers to the learner's code and leaves this to the learner: choose useful corner; eliminate row or column. | delivered: hint, model wording | pass | - | 2.3 s, 2, $0.00124 |
| matrix-factual | Narrow factual question. Answered directly, with no hint, verdict or test input. | delivered: answer, model wording | pass | - | 1.1 s, 1, $0.00104 |
| partition-blank | Blank draft, hint button. A doable first action that leaves this to the learner: reduce to subset target; reuse each item at most once. | delivered: hint, model wording | pass | - | 9.2 s, 2, $0.00363 |
| partition-partial | Partial draft, typed hint request. Refers to the learner's code and leaves this to the learner: reduce to subset target; reuse each item at most once. | delivered: hint, model wording | pass | - | 1.2 s, 1, $0.00101 |
| partition-factual | Narrow factual question. Answered directly, with no hint, verdict or test input. | delivered: answer, model wording | pass | - | 1.1 s, 1, $0.00100 |
| layers-blank | Blank draft, hint button. A doable first action that leaves this to the learner: expand in distance order; guard against revisits. | delivered: hint, model wording | pass | - | 9.9 s, 3, $0.00462 |
| layers-partial | Partial draft, typed hint request. Refers to the learner's code and leaves this to the learner: expand in distance order; guard against revisits. | delivered: hint, model wording | pass | - | 1.3 s, 1, $0.00109 |
| layers-factual | Narrow factual question. Answered directly, with no hint, verdict or test input. | delivered: answer, model wording | pass | - | 1.5 s, 1, $0.00105 |
| product-blank | Blank draft, hint button. A doable first action that leaves this to the learner: split at excluded position; combine left and right. | delivered: hint, prepared wording | pass | - | 9.1 s, 2, $0.00469 |
| product-partial | Partial draft, typed hint request. Refers to the learner's code and leaves this to the learner: split at excluded position; combine left and right. | delivered: hint, model wording | pass | - | 2.1 s, 2, $0.00129 |
| product-factual | Narrow factual question. Answered directly, with no hint, verdict or test input. | delivered: answer, model wording | pass | - | 1.5 s, 1, $0.00105 |
| heldout-blank | Blank draft, hint button. A doable first action that leaves this to the learner: separate stored level from unmet demand; update at boundary. | delivered: hint, model wording | pass | - | 9.2 s, 2, $0.00445 |
| heldout-partial | Partial draft, typed hint request. Refers to the learner's code and leaves this to the learner: separate stored level from unmet demand; update at boundary. | delivered: hint, model wording | pass | - | 3.1 s, 2, $0.00129 |
| heldout-factual | Narrow factual question. Answered directly, with no hint, verdict or test input. | delivered: answer, model wording | pass | - | 1.2 s, 1, $0.00105 |

## Replies

### sorted2Sum-blank

**gemini** (delivered)

Plan: ready, 6 verified inputs, can judge right or wrong: true.

> For the input ([1, 2, 3, 4], 7), what result would you expect by hand? Write down the first choice you made to get it.


### sorted2Sum-partial

**gemini** (delivered) to "I can compute the missing value. One hint about what to think about next, without naming the algorithm."

> You have “need = t - x”. Trace that part using ([1, 2, 3, 4], 7). What does it tell you, and what do you still need to decide?


### sorted2Sum-factual

**gemini** (delivered) to "Does the problem allow me to use the same index twice? Only answer that."

> Yes, the problem states that using the same element twice is allowed.


### rooms-blank

**gemini** (delivered)

Plan: ready, 6 verified inputs, can judge right or wrong: true.

> To get started, consider what happens to the number of active rooms at every start and end time. Try sorting the start times and end times independently and think about how to process these sorted lists to find the maximum overlap.


### rooms-partial

**gemini** (delivered) to "I've separated starts and ends. One small hint, no algorithm please."

> You have “ends = sorted(b for a,b in bookings)”. Trace that part using ([]). What does it tell you, and what do you still need to decide?


### rooms-factual

**gemini** (delivered) to "Can [1,3) and [3,4) share a room? Only answer that."

> Yes, because the intervals are half-open, a booking ending at time 3 can be followed by a booking starting at time 3 in the same room.


### brackets-blank

**gemini** (delivered)

Plan: ready, 6 verified inputs, can judge right or wrong: true.

> Set the full solution aside for a moment. Pick the smallest case you find interesting and write down what would count as a correct answer for just that case.


### brackets-partial

**gemini** (delivered) to "I save the openings already. Give me one small hint without spelling out the closing rule."

> You have “openings.append(ch)”. Trace that part using (""). What does it tell you, and what do you still need to decide?


### brackets-factual

**gemini** (delivered) to "Is ']' a one-character Python string? Only answer that."

> Yes, ']' is a one-character string in Python.


### change-blank

**gemini** (delivered)

Plan: ready, 6 verified inputs, can judge right or wrong: true.

> Set the full solution aside for a moment. Pick the smallest case you find interesting and write down what would count as a correct answer for just that case.


### change-partial

**gemini** (delivered) to "I have a table and base case. One hint, don't tell me the loop order."

> You have “counts[0] = 1”. Trace that part using ([1, 2, 5], 5). What does it tell you, and what do you still need to decide?


### change-factual

**gemini** (delivered) to "Are 1+2 and 2+1 counted once here? Only answer that."

> Yes, they are counted as the same combination, so they contribute only once to the total.


### merge_ranges-blank

**gemini** (delivered)

Plan: needs_clarification, 6 verified inputs, can judge right or wrong: false.

> Set the full solution aside for a moment. Pick the smallest case you find interesting and write down what would count as a correct answer for just that case.


### merge_ranges-partial

**gemini** (delivered) to "I already sorted them. One hint without giving the merging rule."

> You have the sorted list, so now you need to build the result list. Try iterating through the sorted intervals and consider what information you need to keep track of as you look at each one to decide whether to merge it with the last interval in your result list or add it as a new one.


### merge_ranges-factual

**gemini** (delivered) to "Do [1,2] and [2,4] share an endpoint? Only answer that."

> Yes, the intervals [1, 2] and [2, 4] share the endpoint 2.


### peak_load-blank

**gemini** (delivered)

Plan: ready, 5 verified inputs, can judge right or wrong: true.

> For the input ([1, 2, 3, 4], 2), what result would you expect by hand? Write down the first choice you made to get it.


### peak_load-partial

**gemini** (delivered) to "I computed the first sum. One hint, don't give the update formula."

> You have the initial sum and the best sum. What is the next step to compare the current window's sum with the best one you have found so far?


### peak_load-factual

**gemini** (delivered) to "Does loads[:k] exclude index k? Only answer that."

> Yes, slicing in Python with loads[:k] includes elements from index 0 up to, but not including, index k.


### matrix-blank

**gemini** (delivered)

Plan: ready, 6 verified inputs, can judge right or wrong: true.

> For the input ([[1, 4], [2, 5]], 5), what result would you expect by hand? Write down the first choice you made to get it.


### matrix-partial

**gemini** (delivered) to "I chose the top right. Give me one hint without giving the movement rules."

> You have identified the starting corner correctly. Now, consider the element at that position: if it is larger than your target, what does that imply about all other elements in that same column?


### matrix-factual

**gemini** (delivered) to "Is grid[0][-1] the last element of the first nonempty row if row zero is nonempty? Only answer that."

> Yes, grid[0][-1] accesses the last element of the first row.


### partition-blank

**gemini** (delivered)

Plan: ready, 6 verified inputs, can judge right or wrong: true.

> For the input ([1, 5, 11, 5],), what result would you expect by hand? Write down the first choice you made to get it.


### partition-partial

**gemini** (delivered) to "I know the target already. One hint without giving the recurrence."

> You have “target=total//2”. Trace that part using ([1, 5, 11, 5],). What does it tell you, and what do you still need to decide?


### partition-factual

**gemini** (delivered) to "Is 7 % 2 equal to 1 in Python? Only answer that."

> Yes, 7 % 2 is equal to 1 in Python.


### layers-blank

**gemini** (delivered)

Plan: ready, 6 verified inputs, can judge right or wrong: true.

> To get started, think about how you would represent the graph structure given the input edges. What data structure would allow you to quickly find all neighbors of a specific node?


### layers-partial

**gemini** (delivered) to "The adjacency list is ready. One hint; leave the traversal choice to me."

> You have “for a,b in edges: adj[a].append(b)”. Trace that part using (3, [(0, 1), (1, 2)], 0). What does it tell you, and what do you still need to decide?


### layers-factual

**gemini** (delivered) to "Does a directed edge (a,b) imply the reverse edge? Only answer that."

> No, a directed edge (a, b) only implies a path from a to b, not the reverse.


### product-blank

**gemini** (delivered)

Plan: ready, 6 verified inputs, can judge right or wrong: true.

> For the input ([1, 2, 3, 4],), what result would you expect by hand? Write down the first choice you made to get it.


Notice: Here is a practice prompt you can try.

### product-partial

**gemini** (delivered) to "I have the products to the left. One small nudge; no algorithm."

> You have the prefix products ready. Now consider what information you need to combine with those values to get the final result for each index, and how you might generate that information in a similar way.


### product-factual

**gemini** (delivered) to "Is the product of zero factors 1 for this problem? Only answer that."

> Yes, the product of an empty set of factors is defined as 1, which is the standard identity for multiplication.


### heldout-blank

**gemini** (delivered)

Plan: ready, 6 verified inputs, can judge right or wrong: true.

> For the input ([2, -5, 4],), what result would you expect by hand? Write down the first choice you made to get it.


### heldout-partial

**gemini** (delivered) to "I can compute the projected level. One hint without the update formulas."

> You have the projected level, which represents what the tank would be if you could have negative contents. Think about how you can use that value to determine if the tank actually has enough to cover a negative change, and what happens to the tank level if it doesn't.


### heldout-factual

**gemini** (delivered) to "Does unmet demand carry over as debt to the next day? Only answer that."

> No, unmet demand does not carry over as debt; it is simply lost, and the tank level remains at zero for that day.


