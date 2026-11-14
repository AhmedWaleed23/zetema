# ExplainIt

ExplainIt is an AI-assisted learning app for math and introductory Python. It gives learners a worked solution and asks them to explain why it works in their own words. Built with Replit Agent for the GDG × Replit Challenge.

[Hosted app](https://explain-it-learning-hub.replit.app) · [Demo recording](./ExplainIt-Learning-Hub-Nov-5-00-50-32.mp4)

## How it works

Open the hosted app and select **Try the example** to see the learning workflow before creating an account.

1. Sign in and open a sample problem, paste your own, or upload a photo and confirm its transcription.
2. Read the worked solution and write an explanation. The editor supports rendered equations and an equation keypad.
3. Request feedback on correctness, reasoning, and clarity. Revise your draft using the feedback.
4. Share the problem and publish an eligible explanation. Signed-in learners can browse published explanations and vote for helpful contributions.

Drafts and detailed review feedback are private. Publication requires an explicit action and an eligible review for the current solution.

## Stack

- **Web:** React, TypeScript, Vite, Tailwind CSS, KaTeX, and MathLive.
- **API:** Express, Clerk authentication, and Zod validation.
- **Data and inference:** PostgreSQL with Drizzle, Replit App Storage for private images, and free OpenRouter models.

The app lives in `artifacts/explainit`, the API in `artifacts/api-server`, and the shared database schema and API contracts in `lib/`.

## Public algebra lesson (v2 milestone 1)

The standalone lesson at **`/demo/missing-root`** runs entirely in the browser. It needs no Clerk configuration, database, model credentials, or Replit services. The existing app and its development setup remain available separately.

From the repository root, using Node.js 24 and pnpm:

```sh
pnpm install --frozen-lockfile
pnpm demo
```

Open [http://localhost:4173/demo/missing-root](http://localhost:4173/demo/missing-root). No `.env` file is needed. If that port is occupied, use `pnpm demo --port 4174` and open the corresponding URL.

In the preinstalled Cloud workspace, pnpm 11's dependency-metadata check differs from the provisioned dependencies. Use `pnpm --config.verify-deps-before-run=false demo` there to run the installed dependencies without an automatic reinstall. A fresh checkout still needs the install command above.

The lesson moves from the checked `x² = x` example to completing `x² = 3x`, comparing a short self-explanation with a checked model explanation, and submitting `x² + 2x = 6x` independently. It offers two optional hints and an explicit solution reveal during practice. Unsupported answer formats are distinguished from incomplete or incorrect numeric sets.

Answers and drafts live only in the current tab's memory. There are no analytics, model requests, research enrollment, or server-side answer storage. Reloading or **Restart lesson** clears the work. The independent answer and working are kept after submission; only then are feedback and the solution shown. This public client-side demo is not a secure assessment.

```sh
pnpm demo:check
pnpm demo:build
# Stop the development server before using the same preview port:
pnpm demo:preview
```

The separate Vite config builds to `artifacts/explainit/dist/demo`, leaving the existing app's output untouched. Preview serves the production build locally at the same URL. A static host needs an SPA fallback from `/demo/missing-root` to this build's `index.html`; Vite preview is for local verification, not production hosting. No API proxy is required.

See the [learning rationale](./docs/missing-root-lesson.md) for research links, supported input, and verification details.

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
