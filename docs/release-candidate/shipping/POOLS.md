# Question pools for the final live product test

Both pools and the draw rule were fixed before any question was run against the app. The fixes on this branch were written before the pools were enumerated; no pool question was opened in the app, or looked at for how the app would treat it, until the candidate was frozen.

## Course pool (private)

- Source: the ten EECE 230 programming assignments the owner supplied (PA1 to PA10). Assignment 11 is a reserved holdout and was not received, searched for or opened.
- Unit: one problem, or one lettered part when the parts each ask for their own code. 68 units in all.
- Eligible (44 units; 27 functions, 17 scripts, no class tasks): the unit asks for Python code whose correct behaviour is fully fixed by the statement and needs only the standard library. Scripts that use `input()` and `print()` stay in the pool.
- Not eligible (24 units): written analysis, plotting, units that need a data file on disk, randomized output, units whose requirement depends on a figure lost in text extraction, and the units used while the diagnosis library was built (PA2 problem 2; PA3 problem 1; PA4 problem 2; PA6 problems 2 and 3; PA9 problem 1).
- Intake text: the assignment's own wording for that unit with the preamble, definitions and starter code it relies on.
- The statements stay in `~/Developer/explainit-private/pool/course-pool.json` on the test machine. Only unit ids appear in this repository.

## General pool (public)

- Source: every active practice exercise of the Exercism Python track, repository `exercism/python` at commit `479f11b44b02337b0413e805b948491c2179615a` (129 exercises; the 13 deprecated ones are left out). None of them is EECE 230 material and none was used to build or rehearse the app.
- Intake text: the exercise's `.docs/instructions.md` (and `instructions.append.md` when present) followed by its starter file as "Starter code".
- Independent check: the track's own unit tests for that exercise, run outside the app against the revised attempt.

## Draw

`draw.py` shuffles each pool once with the seed `explainit-shipping-2026-11-29` in the stable order above. The sample size was set to two questions per pool. Questions are taken from the front of each order; after a fix, the fresh draw is the next unused one. Every draw is run and reported.
