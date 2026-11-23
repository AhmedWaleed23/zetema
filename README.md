# ExplainIt

ExplainIt is an AI-assisted learning app for math and introductory Python. It gives learners a worked solution and asks them to explain why it works in their own words. Built with Replit Agent for the GDG × Replit Challenge.

[Hosted app](https://explain-it-learning-hub.replit.app) · [Demo recording](./ExplainIt-Learning-Hub-Nov-5-00-50-32.mp4)

## How it works

On the hosted app’s landing page, use the **Solution**, **First draft**, and **Revision** buttons to follow the walkthrough before creating an account.

1. Sign in and open a sample problem, paste your own, or upload a photo and confirm its transcription.
2. Read the worked solution and write an explanation. The editor supports rendered equations and an equation keypad.
3. Request feedback on correctness, reasoning, and clarity. Revise your draft using the feedback.
4. Share the problem and publish an eligible explanation. Signed-in learners can browse published explanations and vote for helpful contributions.

Drafts and detailed review feedback are private. Publication requires an explicit action and an eligible review for the current solution.

## The next version

What if a student wants help *before* seeing the solution? For the Ghaia internship competition, we’re designing an adaptive tutor for programming fundamentals. A student could try first, ask for the concept, or reveal a worked step. Someone asking “Is this valid Python?” would get a syntax check. Someone asking “Will this work for every input?” could get a small case to test. A fresh problem would give them a chance to use the same reasoning independently.

The tutor branch currently contains the design and acceptance cases. [Read the build brief](https://github.com/AhmedWaleed23/explainit/blob/adaptive-tutor/docs/adaptive-tutor/BUILD-BRIEF.md) or [follow a student interaction through the code](https://github.com/AhmedWaleed23/explainit/blob/adaptive-tutor/docs/adaptive-tutor/LEARN-THE-CODE.md).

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
