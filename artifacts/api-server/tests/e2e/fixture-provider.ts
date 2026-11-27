// Scripted provider for the local UI harness. Replies are authored fixtures chosen by
// prompt type; this is a simulation of the provider, never live inference.
import { scriptedFollowUp, scriptedPlan, scriptedTutor } from "../fixtures/scripted-model";

const MODEL = "harness-fixture:free";
export const FIXTURE_MODEL = MODEL;

const VOWELS = /how many vowels/i;
const solution = (problem: string) => VOWELS.test(problem)
  ? { title: "Vowels in a word", subject: "programming", tags: ["python", "loops", "conditionals"], assumptions: ["Only a, e, i, o and u count as vowels.", "Upper and lower case both count."],
    steps: [{ index: 1, expression_or_code: "count = 0", action: "Start a counter." }, { index: 2, expression_or_code: "for ch in word.lower():", action: "Visit each character in lower case." },
      { index: 3, expression_or_code: "    if ch in \"aeiou\":\n        count += 1", action: "Add one when the character is a vowel." }, { index: 4, expression_or_code: "return count", action: "Return the counter." }],
    final_answer: "return count", uncertainty: false, uncertainty_reason: "" }
  : { title: "Unclear problem", subject: "programming", tags: [], assumptions: [], steps: [], final_answer: "", uncertainty: true,
    uncertainty_reason: "The problem does not say which result is wanted for the case it leaves open, so it cannot be solved as written." };

const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const failedOnce = new Set<string>();

export function installFixtureProvider() {
  const native = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (!url.startsWith("https://openrouter.ai/")) return native(input, init);
    if (url.endsWith("/models")) return Response.json({ data: [{ id: MODEL, pricing: { prompt: "0", completion: "0" }, supported_parameters: ["response_format", "structured_outputs"], architecture: { input_modalities: ["text", "image"] } }] });
    if (url.endsWith("/key")) return Response.json({ data: { free_model_daily_requests: { remaining: 40 } } });
    const body = JSON.parse(String(init?.body));
    const system = String(body.messages[0].content), user = body.messages[1].content;
    const data = JSON.parse(typeof user === "string" ? user : user[0].text).untrusted_data;
    let output: unknown;
    if (system.startsWith("Transcribe")) output = { problem_text: "Write a function count_vowels(word) that returns how many vowels the word contains.\nCount a letter if it is one of a, e, i, o, u.\nExample:\nfor ch in word:\nif ch >= \"a\":\n        print(ch)",
      ambiguities: ["The indentation of the example's second line was hard to read."], needs_confirmation: true };
    else if (system.startsWith("You draft worked solutions")) output = solution(String(data.confirmed_problem));
    else if (system.startsWith("You prepare a private teaching plan")) {
      const problem = String(data.confirmed_problem);
      if (/\(slow plan\)/.test(problem)) await pause(8000);
      output = scriptedPlan(problem);
      if (!output) return Response.json({ error: { message: "The scripted provider has no plan for this problem" } }, { status: 500 });
    }
    else if (system.startsWith("You write one turn for a tutor")) {
      // Markers in the student's message select scripted provider behaviour for failure and recovery replays.
      const message = String(data.student?.message ?? "");
      if (/\(slow\)/.test(message)) await pause(6000);
      if (/\(fail once\)/.test(message) && !failedOnce.has(message)) {
        failedOnce.add(message);
        return Response.json({ error: { message: "Upstream error" } }, { status: 502 });
      }
      if (/\(invalid\)/.test(message)) output = { move: "assess", text: "Your function returns (9, 9) for that list.", verdict: "solved" };
      else output = scriptedTutor(data);
    }
    else if (system.startsWith("You review a proposed tutoring hint"))
      output = { verdict: "useful", tactic: "prediction", learner_still_decides: "how to repair the draft" };
    else if (system.startsWith("You propose one follow-up")) output = scriptedFollowUp(data);
    else if (system.startsWith("You review a learner")) {
      // The explanation text selects the scripted reviewer behaviour for the legacy review screen.
      const text = String(data.learner_explanation);
      if (/reviewer-limit/.test(text)) return Response.json({ error: { message: "Temporarily throttled by provider", metadata: { provider_name: "Harness" } } }, { status: 429, headers: { "Retry-After": "30" } });
      const review = { correctness: 5, reasoning: 4, clarity: 4, material_errors: [], strengths: ["States why the method applies."], improvements: [],
        evidence: [{ quote: text.slice(0, 40), criterion: "reasoning", comment: "Gives a reason." }], uncertainty: false, uncertainty_reason: "", reference_issue: false };
      output = /reviewer-invalid/.test(text) ? { ...review, correctness: 9 } : review;
    }
    else return Response.json({ error: { message: "No fixture for this prompt" } }, { status: 500 });
    return Response.json({ model: MODEL, choices: [{ finish_reason: "stop", message: { content: JSON.stringify(output) } }], usage: { cost: 0 } });
  };
}
