# ExplainIt

Every step of an AI solution can make sense while you read it. Then you close the chat, try the next problem, and wonder how anyone knew to take that first step. I started ExplainIt because I love the moment a difficult problem finally clicks. I want students to have that moment even when they ask AI for help.

[Try the prototype](https://explain-it-learning-hub.replit.app) · [Watch the demo](./ExplainIt-Learning-Hub-Nov-5-00-50-32.mp4)

[Collaborator handoff for the release candidate](docs/release-candidate/README.md)

## Why I started with explanations

I built the first prototype on Replit around one question. If a student has seen a solution, can they explain *why* it works in their own words? In the app, you can try this with a math or introductory Python problem. Read the worked steps, write your explanation, get feedback, and revise it. That first design has a connection to research on self-explanation, which looked at what students worked out for themselves while studying examples. [Chi et al., *Self-Explanations*](https://doi.org/10.1207/s15516709cog1302_1)

That left me with a second question. By the time a student sees the worked solution, someone else has already chosen the approach. What kind of help would let the student make that choice?

## The tutor I’m designing

I’m starting with programming fundamentals. Think of a tutor sitting beside a student with their own homework. The student can try an idea, ask about a concept, or work through part of an example. What the tutor does next depends on what the student asked and what their attempt shows. When it’s unclear how they got there, the tutor asks them to talk through one decision.

Suppose the task is to find the largest number in a nonempty list. Two students type `largest = 0`.

- **“Is this valid Python?”** A direct “Yes, that assignment is valid” answers the question. The student still gets to decide whether zero is a good starting value.
- **“I start at zero and replace it whenever I see a larger number. Will that always work?”** Here the student has given a rule the tutor can test. It might ask, “What would your rule return for `[-8, -3]`?” The student gets to notice the problem, change the rule, and explain their fix.

After the student solves it, I want to see what they can do on their own. A later exercise might ask them to read a stream of event times in any order and report the earliest one. There’s no hint connecting the exercises. Can they recognize the starting-value decision in this unfamiliar setting and explain their choice? I’d also ask which part of the first problem felt like their own discovery. Getting the answer right tells me only part of what I want to learn.

The adaptive workflow is at the design stage. The branch contains the [build brief](https://github.com/AhmedWaleed23/explainit/blob/adaptive-tutor/docs/adaptive-tutor/BUILD-BRIEF.md), [examples of how the tutor should respond](https://github.com/AhmedWaleed23/explainit/blob/adaptive-tutor/docs/adaptive-tutor/ACCEPTANCE-CASES.md), and [research behind the teaching choices](https://github.com/AhmedWaleed23/explainit/blob/adaptive-tutor/docs/adaptive-tutor/RESEARCH-NOTES.md).

## Why I want to test what happens after the help

Andrew Ng said “AI chatbots are terrible for learning.” At the same summit, he argued that better tools could be built. I’m interested in what a better tool would have to do when a student is genuinely stuck. [Ng at the NDTV World Summit](https://www.ndtv.com/world-news/ai-chatbots-horrible-for-learning-andrew-ng-at-ndtv-world-summit-12220420)

In a classroom experiment with nearly 1,000 high-school math students, those who practiced with a general-purpose GPT-4 interface did better during practice, then scored about 17% lower on an unaided exam than students who practiced without AI. A tutor designed with teacher input largely closed that gap. Its students performed about as well on the unaided exam as the group that practiced without AI. That’s why I want to judge ExplainIt by what a student can work out once the help is gone. [Bastani et al., *Generative AI without guardrails can harm learning*](https://doi.org/10.1073/pnas.2422633122)

## Try the current app

On the hosted app’s landing page, use the **Solution**, **First draft**, and **Revision** buttons to follow the walkthrough before creating an account.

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
