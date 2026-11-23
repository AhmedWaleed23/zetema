// Scripted provider for the local UI harness. Replies are authored fixtures chosen by
// prompt type; this is a simulation of the provider, never live inference.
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

function tutorTurn(data: any) {
  const attempt = String(data.learner_attempt ?? ""), message = String(data.learner_message ?? "");
  const base = { evidence_quote: "", evidence_reason: "", reasoning_target: "treating upper and lower case alike", target_evidence: "not_assessed", solved: false };
  if (data.narrow_request) return { ...base, action: "check_move", reply: "Yes. A string can be tested with the in operator against another string.", assessment: "not_assessed" };
  if (/explain|what is|why/i.test(message) || data.requested_help === "concept") return { ...base, action: "explain_concept", assessment: "not_assessed",
    reply: "Text comparison is exact: \"A\" and \"a\" are different characters. Example from a different task: when checking a yes/no reply, \"Y\" and \"y\" only match if you treat them alike on purpose." };
  const quote = attempt.split("\n").find(l => /lower\(\)|AEIOU/.test(l));
  if (quote && /return/.test(attempt)) return { ...base, action: "verdict", assessment: "supported", evidence_quote: quote.trim(), target_evidence: "demonstrated", solved: true,
    reply: "That works: each character is tested once, and both upper and lower case vowels are counted." };
  const partial = attempt.split("\n").find(l => /in ['"]aeiou['"]/.test(l));
  if (partial) return { ...base, action: "test_method", assessment: "contradicted", evidence_quote: partial.trim(), target_evidence: "not_demonstrated",
    reply: "So your method adds one whenever the character is in \"aeiou\". Trace it on the word \"Echo\": what count does it give?" };
  return { ...base, action: "clarify", assessment: "not_assessed", reply: "Would you like me to look at your whole attempt, or at one line of it?" };
}
const variant = { title: "Tag check", prompt: "A photo app stores tags typed by different people. Write or describe a function that reports whether a given tag appears in a list of tags, where \"Beach\" and \"beach\" must count as the same tag. Say why your function gives the same result however the tags were typed.",
  shared_decision: "treating upper and lower case alike before comparing", surface_difference: "membership in a list of words instead of counting characters", solution: "Lower-case the wanted tag and each stored tag before comparing them.",
  assumptions: ["Tags contain only letters."], check_input: "tag = beach, tags = [Sun, Beach]", check_output: "True", shortcut: "compare the text exactly as typed",
  shortcut_input: "tag = BEACH, tags = [beach]", shortcut_output: "False", shortcut_correct_output: "True", acceptable_alternative: "Upper-case both sides instead." };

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
    else if (system.startsWith("You write one turn")) output = tutorTurn(data);
    else if (system.startsWith("You propose one follow-up")) output = variant;
    else if (system.startsWith("You solve a practice problem")) output = { outputs: ["True", "True"] };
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
