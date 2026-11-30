# ExplainIt

Every step of an AI solution can make sense while you read it. Then you close the chat, try the next problem, and wonder how anyone knew to take that first step. I started ExplainIt because I want students to ask AI for help on their own Python homework and still be the person who has the idea.

[Python demo candidate](docs/release-candidate/PYTHON-DEMO.md) · [Collaborator handoff](docs/release-candidate/README.md) · [Earlier hosted prototype](https://explain-it-learning-hub.replit.app)

## Python-first practice workflow

ExplainIt leads with an adaptive Python practice workspace grounded in real local execution:

1. **Bring a problem from class** as pasted text, a photo, or a selected PDF page, and confirm the wording.
2. **Ask scoped help grounded in your draft.** Highlight a line of code and ask a narrow question or click **Give me a hint**—your selected line and typed message stay attached so the tutor gives one concrete next action and leaves the key decision to you.
3. **Run real Python checks locally.** Test your draft on your own input or click **Check my attempt**. Generated test plans cross-check a reference solution against an independent implementation in Pyodide and link stated behavioral requirements to verifying cases (naming any requirements that remain unchecked).
4. **Practice applying the same reasoning in a new context.** Once your repair passes, ExplainIt generates a fresh, fixed-wording exercise that calls for the same reasoning in a different setting with no hint connecting the two—and records your first unaided attempt separately in **My Practice**.

Suppose the task is to find the largest number in a nonempty list. Two students type `largest = 0`:

- **“Is this valid Python?”** A direct “Yes, that assignment is valid” answers the question. The student still decides whether zero is a good starting value.
- **“I start at zero and replace it whenever I see a larger number. Will that always work?”** The tutor tests the rule against real execution and asks what it returns for `[-8, -3]` before revealing the output. The student spots the bug, makes the repair, optionally notes what made the fix work, and tries a new context.

[Build brief](docs/adaptive-tutor/BUILD-BRIEF.md) · [Acceptance cases](docs/adaptive-tutor/ACCEPTANCE-CASES.md) · [Research notes](docs/adaptive-tutor/RESEARCH-NOTES.md)

## Why I want to test what happens after the help

In a classroom experiment with nearly 1,000 high-school math students, those who practiced with a general-purpose GPT-4 interface did better during practice, then scored about 17% lower on an unaided exam than students who practiced without AI. A tutor designed with teacher input largely closed that gap. [Bastani et al., *Generative AI without guardrails can harm learning*](https://doi.org/10.1073/pnas.2422633122)

That is why ExplainIt separates assisted turns from independent attempts in **My Practice**, and treats the immediate follow-up honestly as **practice applying the same reasoning in a new context** rather than proof of long-term mastery.

## Worked-solution explanations (also included)

The original ExplainIt flow—reading a worked math or Python solution, writing an explanation in your own words with KaTeX/MathLive equation support, getting private AI review, and optionally publishing—remains available in the **Library**. [Chi et al., *Self-Explanations*](https://doi.org/10.1207/s15516709cog1302_1)

## Stack

- **Web:** React, TypeScript, Vite, Tailwind CSS, KaTeX, and MathLive.
- **API:** Express, Clerk authentication, and Zod validation.
- **Data and inference:** PostgreSQL with Drizzle, Replit App Storage for private images, and free OpenRouter models.

The app lives in `artifacts/explainit`, the API in `artifacts/api-server`, and the shared database schema and API contracts in `lib/`.

## Development setup

The included configuration targets Replit, which routes the frontend at `/` and the API at `/api`. Use Node.js 24, pnpm, and a PostgreSQL development database.

1. Import the repository into Replit and provision a development database and Clerk authentication.
2. Use [`.env.example`](./.env.example) as a list of settings. Configure any values Replit hasn't provisioned through Secrets or your development environment. Add an OpenRouter key and compatible free models for live inference. Configure private Replit App Storage and `PRIVATE_OBJECT_DIR` for photo uploads. The template is a reference for environment variables.
3. From the repository root, install dependencies and apply the schema to your development database:

   ```sh
   pnpm install --frozen-lockfile
   pnpm --filter @workspace/db run push
   ```

4. Start the project with **Run** in Replit. The API seeds sample problems at startup after the database schema is ready.

Outside Replit, configure a same-origin proxy for `/api`, Clerk, and separate frontend/API ports. The photo upload implementation uses Replit's storage sidecar. The included frontend service expects `BASE_PATH=/` and `PORT=22646`; the API service uses `PORT=8080`.

## Checks

```sh
pnpm run typecheck
pnpm --filter @workspace/explainit run test-equations
pnpm --filter @workspace/explainit run verify-math
```

For database and integration checks, see [verification notes](./docs/verification.md). Use a development database for those checks.

## Limitations

AI feedback and worked solutions can contain mistakes. Live inference depends on free-model capabilities, provider quotas, and app rate limits. Checked examples and draft saving remain available when live review is unavailable.
