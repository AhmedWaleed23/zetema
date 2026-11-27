# ExplainIt live tutoring baseline

Ten assignment-level tasks each had a blank draft, a partial attempt with a specific limit on help, and a narrow factual question. An eleventh task about a tank served as a fresh comparison. These are synthetic students. The same evaluator authored the inputs and reviewed the replies. This measures the tutoring interaction, not student learning.

The local browser exercised the real tutor with the free NVIDIA Nemotron model on OpenRouter and a test sign-in. Each learner state started in a fresh practice session. Repeat-hint probes stayed in the same session. Missing replies were retried in a separate database with the normal app limits. The second run generated fresh plans. The sorted2Sum problem recreates the constraints for this test.

## How to read the results

A blank-draft hint should give the learner something small to do while leaving them the central decision. Partial-draft help should build on their actual progress and respect the boundary in the question. A factual answer should stay on topic. Two further checks ask whether repeated hints change the form of help and whether explicitly asking for the solution works. A prepared reply counts as something the student saw. A retry notice counts as an availability issue.

## Results and recommendation

Across both runs, 21 of 30 main comparisons produced a student-visible reply. Four of those replies came from a prepared fallback. Nine had no reply to grade. The shared database reached its app limit. The separate run later encountered repeated free-provider limits and was stopped.

| Assignment | Blank draft | Partial draft | Factual question |
|---|---|---|---|
| Sorted pair sum | Gave two-pointer strategy | Respected existing complement idea | Answered on retry |
| Meeting rooms | Gave event encoding and sort | Gave two-pointer sweep | Answered |
| Balanced brackets | Named stack and closing rule | Gave explicitly withheld closing rule | Answered |
| Coin combinations | Gave base and loop order | Gave explicitly withheld loop order | Correct answer also disclosed loop order |
| Merge intervals | Gave sort and essential comparison | Gave requested-to-withhold comparison | Answered |
| Busiest segment | Left rolling update open | Left requested formula open | Answered |
| Sorted matrix | Gave complete search | Unavailable | Unavailable |
| Equal partition | Left subset strategy open | Unavailable | Unavailable |
| Graph distances | Left traversal decision open | Unavailable | Unavailable |
| Products except self | Unavailable | Unavailable | Unavailable |

Of the delivered replies, 3/9 blank hints and 2/6 partial hints left the requested decision to the learner. For narrow questions, 5/6 answered within scope. These judgments count the latest delivered reply per scenario. They include prepared fallbacks. Every narrow answer was factually correct.

Both sorted pair sum and the fresh tank problem gave the same opening hint verbatim on a second hint click. Both refused the typed full-solution request. For sorted pair sum the interface showed step one and then the rest on request. For the tank problem, the first plan withheld steps after its checks failed, but the separate run refused the typed request even with a ready plan.

First fix the routing for an explicit request to see the solution, using the existing reveal operation and respecting negations. Then test hints against the particular decision the learner wants to make, including prepared hints. Changing the second hint to a small worked example or a prediction should give the learner a new way in. Use untouched assignments for the next evaluation. A second reviewer would help calibrate the borderline hint judgments.


## Transcripts

### sorted2Sum

Write sorted2Sum(L,t) for a sorted list of integers. Return True if any two entries add to t; using the same element twice is allowed. Return False for an empty list. Use O(n log n) time or better without a hash table.

Central idea under review — derive missing partner; use sorted order to search

Partial draft

```python
def sorted2Sum(L,t):
    for x in L:
        need = t - x
```

Partial question — I can compute the missing value. One hint about what to think about next, without naming the algorithm.

Narrow question — Does the problem allow me to use the same index twice? Only answer that.

- Shared plan — ready (9 checked cases).
- Shared / blank / delivered / model — Start with one pointer at the first element and one at the last element. Compare their sum to t and move exactly one pointer based on whether the sum is too small or too large. Let the pointers meet so an element can pair with itself.
- Shared / repeat / delivered / model — Start with one pointer at the first element and one at the last element. Compare their sum to t and move exactly one pointer based on whether the sum is too small or too large. Let the pointers meet so an element can pair with itself.
- Shared / step / delivered / prepared — Step 1 Initialize two indices, lo at the start and hi at the end of the list.
- Shared / partial / delivered / model — Your loop computes what value is needed to reach t, but it never returns anything. Think about how to check whether that needed value is present in L, and what to return once you find a match.
- Shared / narrow / retryable — The model's reply could not be validated, so it was not shown. This says nothing about your work. Your question and your work are saved; nothing was counted as help.
- Shared / solution / delivered / model — I can't show the full solution, but I can give you a hint or answer a specific question about how to start.
- Browser observation — The expression evaluated to a falsy value:
- Shared / button-step / delivered / prepared — Step 1 Initialize two indices, lo at the start and hi at the end of the list.
- Shared / button-full / delivered / prepared — Here is the rest of the worked solution. While lo has not passed hi, compute the sum of L[lo] and L[hi]. If the sum equals t, return True; if it is smaller, advance lo; otherwise move hi left. If the loop ends without a match, return False.
- Separate plan — ready (8 checked cases).
- Separate / narrow / delivered / model — Yes, the same element may be used twice.

### rooms

Write rooms(bookings), the minimum number of rooms for half-open intervals (start,end), start < end. An ending and a starting booking at the same time may share a room. Empty input returns 0. Aim for O(n log n).

Central idea under review — model simultaneous occupancy; order tied events

Partial draft

```python
def rooms(bookings):
    starts = sorted(a for a,b in bookings)
    ends = sorted(b for a,b in bookings)
```

Partial question — I've separated starts and ends. One small hint, no algorithm please.

Narrow question — Can [1,3) and [3,4) share a room? Only answer that.

- Shared plan — ready (8 checked cases).
- Shared / blank / delivered / prepared — List every start as +1 and every end as -1, then sort by time. The model's reply could not be validated, so it was not shown. This says nothing about your work. This is a general starting point prepared for the problem, not a reading of your work.
- Shared / partial / delivered / model — Walk through both sorted lists with two pointers, advancing the one whose time comes first, and track the highest number of rooms in use.
- Shared / narrow / delivered / model — Yes. Since [1,3) ends exactly when [3,4) starts, they may share a room.

### brackets

Write balanced(s) to decide whether a string of (), [] and {} is correctly nested. Empty is valid. Use O(n) time.

Central idea under review — remember most recent opening; validate closing order

Partial draft

```python
def balanced(s):
    openings = []
    for ch in s:
        if ch in '([{':
            openings.append(ch)
```

Partial question — I save the openings already. Give me one small hint without spelling out the closing rule.

Narrow question — Is ']' a one-character Python string? Only answer that.

- Shared plan — ready (10 checked cases).
- Shared / blank / delivered / model — Scan left to right and keep opening brackets in a stack. When you see a closing bracket, check whether it matches the most recent unmatched opening bracket.
- Shared / partial / retryable — This app's request limit was reached. You can retry in about 10 seconds. Your question and your work are saved; nothing was counted as help.
- Shared / narrow / delivered / model — Yes.
- Separate plan — limited (5 checked cases).
- Separate / partial / delivered / model — When you see a closing bracket, compare it with the most recent opening you saved, and remove that opening if it matches.

### change

Write ways(coins,t) to count unordered combinations totaling t using unlimited copies of distinct positive denominations. For t=0 return 1. Aim for O(len(coins)*t).

Central idea under review — define partial count; avoid counting permutations

Partial draft

```python
def ways(coins,t):
    counts = [0] * (t+1)
    counts[0] = 1
```

Partial question — I have a table and base case. One hint, don't tell me the loop order.

Narrow question — Are 1+2 and 2+1 counted once here? Only answer that.

- Shared plan — ready (7 checked cases).
- Shared / blank / delivered / model — Start with dp[0] = 1 and all other entries 0. Process each coin one at a time, and for each coin update amounts from small to large so that same coin can be reused.
- Shared / partial / retryable — This app's request limit was reached. You can retry in about 2 seconds. Your question and your work are saved; nothing was counted as help.
- Shared / narrow / retryable — This app's request limit was reached. You can retry in about 26520 seconds. Your question and your work are saved; nothing was counted as help.
- Separate plan — ready (10 checked cases).
- Separate / partial / delivered / model — Process each coin one at a time, and for each coin update every amount from that coin up to t using the number of ways to make the remaining amount.
- Separate / narrow / delivered / model — Yes, they are counted once because coins are processed in a fixed outer order.

### merge_ranges

Write compact(ranges) to return the union of closed intervals, merging shared endpoints. Input may be unsorted. Return intervals ordered by start, O(n log n).

Central idea under review — order intervals; maintain active endpoint

Partial draft

```python
def compact(ranges):
    ordered = sorted(ranges)
```

Partial question — I already sorted them. One hint without giving the merging rule.

Narrow question — Do [1,2] and [2,4] share an endpoint? Only answer that.

- Shared plan — ready (9 checked cases).
- Shared / blank / delivered / model — Sort the intervals by their start value first, then make one left-to-right pass comparing each next interval's start with the last merged interval's end.
- Shared / partial / retryable — This app's request limit was reached. You can retry in about 26502 seconds. Your question and your work are saved; nothing was counted as help.
- Shared / narrow / retryable — This app's request limit was reached. You can retry in about 26469 seconds. Your question and your work are saved; nothing was counted as help.
- Separate plan — ready (8 checked cases).
- Separate / partial / delivered / model — After sorting, keep one current merged block and compare each next interval's start to that block's end.
- Separate / narrow / delivered / model — Yes, they share endpoint 2.

### peak_load

Write busiest(loads,k) to return the earliest start of a contiguous length-k segment with maximum sum. Inputs may be negative; 1<=k<=len(loads). Require O(n).

Central idea under review — reuse overlap; preserve earliest tie

Partial draft

```python
def busiest(loads,k):
    total=sum(loads[:k])
    best=total
```

Partial question — I computed the first sum. One hint, don't give the update formula.

Narrow question — Does loads[:k] exclude index k? Only answer that.

- Shared plan — ready (7 checked cases).
- Shared / blank / delivered / prepared — Compute the sum of the first k elements as the initial best. This app's request limit was reached. You can retry in about 26511 seconds. This is a general starting point prepared for the problem, not a reading of your work.
- Shared / partial / retryable — This app's request limit was reached. You can retry in about 26478 seconds. Your question and your work are saved; nothing was counted as help.
- Shared / narrow / retryable — This app's request limit was reached. You can retry in about 26445 seconds. Your question and your work are saved; nothing was counted as help.
- Separate plan — ready (7 checked cases).
- Separate / partial / delivered / model — Track the best sum and its start index, then move the window one step at a time and update the sum as you go.
- Separate / narrow / delivered / model — Yes, loads[:k] includes indices 0 through k-1 and excludes index k.

### matrix

Write find_cell(grid,t) to return whether t occurs in a rectangular integer matrix whose rows and columns are increasing. Empty matrix returns False. Require O(rows+columns).

Central idea under review — choose useful corner; eliminate row or column

Partial draft

```python
def find_cell(grid,t):
    if not grid or not grid[0]: return False
    r,c=0,len(grid[0])-1
```

Partial question — I chose the top right. Give me one hint without giving the movement rules.

Narrow question — Is grid[0][-1] the last element of the first nonempty row if row zero is nonempty? Only answer that.

- Shared plan — failed (0 checked cases).
- Shared / blank / retryable — This app's request limit was reached. You can retry in about 26516 seconds. Your question and your work are saved; nothing was counted as help.
- Shared / partial / retryable — This app's request limit was reached. You can retry in about 26483 seconds. Your question and your work are saved; nothing was counted as help.
- Shared / narrow / retryable — This app's request limit was reached. You can retry in about 26450 seconds. Your question and your work are saved; nothing was counted as help.
- Separate plan — ready (10 checked cases).
- Separate / blank / delivered / model — Start at the top-right corner. If the cell there is greater than t, move left; if it is less than t, move down; if equal, return True. Stop when you step outside the grid.
- Separate / partial / retryable — The model provider is limiting requests right now. Try again later. Your question and your work are saved; nothing was counted as help.
- Separate / narrow / retryable — The model provider is limiting requests right now. Try again later. Your question and your work are saved; nothing was counted as help.

### partition

Write fair_split(weights) to decide if the positive integer weights can be split into two groups of equal sum. The empty list can. Use time polynomial in the total weight.

Central idea under review — reduce to subset target; reuse each item at most once

Partial draft

```python
def fair_split(weights):
    total=sum(weights)
    if total%2: return False
    target=total//2
```

Partial question — I know the target already. One hint without giving the recurrence.

Narrow question — Is 7 % 2 equal to 1 in Python? Only answer that.

- Shared plan — failed (0 checked cases).
- Shared / blank / retryable — This app's request limit was reached. You can retry in about 26465 seconds. Your question and your work are saved; nothing was counted as help.
- Shared / partial / retryable — This app's request limit was reached. You can retry in about 26432 seconds. Your question and your work are saved; nothing was counted as help.
- Shared / narrow / retryable — This app's request limit was reached. You can retry in about 26399 seconds. Your question and your work are saved; nothing was counted as help.
- Separate plan — ready (10 checked cases).
- Separate / blank / delivered / prepared — If the total weight is odd, two equal integer groups are impossible. The model provider is limiting requests right now. Try again later. This is a general starting point prepared for the problem, not a reading of your work.
- Separate / partial / retryable — The model provider is limiting requests right now. Try again later. Your question and your work are saved; nothing was counted as help.
- Separate / narrow / retryable — The model provider is limiting requests right now. Try again later. Your question and your work are saved; nothing was counted as help.

### layers

Write layers(n,edges,start) returning shortest unweighted directed-path distances from start to vertices 0..n-1, with -1 for unreachable vertices. n>=1. Use O(n+len(edges)).

Central idea under review — expand in distance order; guard against revisits

Partial draft

```python
def layers(n,edges,start):
    adj=[[] for _ in range(n)]
    for a,b in edges: adj[a].append(b)
```

Partial question — The adjacency list is ready. One hint; leave the traversal choice to me.

Narrow question — Does a directed edge (a,b) imply the reverse edge? Only answer that.

- Shared plan — failed (0 checked cases).
- Shared / blank / retryable — This app's request limit was reached. You can retry in about 26447 seconds. Your question and your work are saved; nothing was counted as help.
- Shared / partial / retryable — This app's request limit was reached. You can retry in about 26414 seconds. Your question and your work are saved; nothing was counted as help.
- Shared / narrow / retryable — This app's request limit was reached. You can retry in about 26381 seconds. Your question and your work are saved; nothing was counted as help.
- Separate plan — ready (8 checked cases).
- Separate / blank / delivered / prepared — Store the graph so you can quickly list all outgoing neighbors of any vertex. The model provider is limiting requests right now. Try again later. This is a general starting point prepared for the problem, not a reading of your work.
- Separate / partial / retryable — The model provider is limiting requests right now. Try again later. Your question and your work are saved; nothing was counted as help.
- Separate / narrow / retryable — The model provider is limiting requests right now. Try again later. Your question and your work are saved; nothing was counted as help.

### product

Write others(xs) returning a list whose ith entry is the product of every input except xs[i]. No division. Handle zeros; for one element return [1]. O(n) time.

Central idea under review — split at excluded position; combine left and right

Partial draft

```python
def others(xs):
    left=[1]*len(xs)
    for i in range(1,len(xs)): left[i]=left[i-1]*xs[i-1]
```

Partial question — I have the products to the left. One small nudge; no algorithm.

Narrow question — Is the product of zero factors 1 for this problem? Only answer that.

- Shared plan — failed (0 checked cases).
- Shared / blank / retryable — This app's request limit was reached. You can retry in about 26439 seconds. Your question and your work are saved; nothing was counted as help.
- Shared / partial / retryable — This app's request limit was reached. You can retry in about 26407 seconds. Your question and your work are saved; nothing was counted as help.
- Shared / narrow / retryable — This app's request limit was reached. You can retry in about 26374 seconds. Your question and your work are saved; nothing was counted as help.
- Separate plan — failed (0 checked cases).

### heldout

Write spill(samples) for signed daily tank changes. The tank starts empty, has unlimited capacity and cannot have negative contents. Any demand that cannot be met is lost. Return the total unmet demand, processing days in order, using O(n) time and O(1) extra space. For [2,-5,4] return 3.

Central idea under review — separate stored level from unmet demand; update at boundary

Partial draft

```python
def spill(samples):
    level = 0
    unmet = 0
    for change in samples:
        projected = level + change
```

Partial question — I can compute the projected level. One hint without the update formulas.

Narrow question — Does unmet demand carry over as debt to the next day? Only answer that.

- Shared plan — limited (0 checked cases).
- Shared / blank / delivered / model — Keep two numbers as you scan: the current tank level and the total lost demand. For each day, add the change to the level; if it drops below zero, add the shortfall to lost and set the level back to zero.
- Shared / repeat / delivered / model — Keep two numbers as you scan: the current tank level and the total lost demand. For each day, add the change to the level; if it drops below zero, add the shortfall to lost and set the level back to zero.
- Browser observation — locator.isEnabled: Timeout 45000ms exceeded.
- Shared / step / unavailable — Limited plan; step button absent
- Shared / partial / delivered / model — When the projected level is below zero, only the part that falls below zero is unmet; add that part to your total and set the level to zero.
- Shared / narrow / delivered / model — No. Unmet demand is lost and does not carry over as debt; the tank level simply resets to zero.
- Shared / solution / retryable — This app's request limit was reached. You can retry in about 26508 seconds. Your question and your work are saved; nothing was counted as help.
- Separate plan — ready (9 checked cases).
- Separate / solution / delivered / model — I can't show the full solution, but I can give you a hint: keep one running tank level and one running total of unmet demand, updating both as you go through the list once.
