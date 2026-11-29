import { z } from "zod";

// Keep the provider schema small. The runner validates the Python syntax and decodes JSON values
// before an exercise is executed. Text and exception messages are literal strings.
export const checkScenarioSchema = z.object({
  setup: z.array(z.string().min(1).max(240)).max(32),
  observe: z.string().min(1).max(300),
  expectation: z.object({
    kind: z.enum(["text", "json", "approximate", "exception"]),
    value: z.string().max(600),
    exception_type: z.string().regex(/^[A-Za-z]\w{0,60}$/).optional(),
  }).strict(),
}).strict();
export type CheckScenario = z.infer<typeof checkScenarioSchema>;

export function scenarioInput(scenario: CheckScenario) {
  return [...scenario.setup, scenario.observe].join("\n");
}

export function scenarioExpected(scenario: CheckScenario) {
  const { kind, value, exception_type: type } = scenario.expectation;
  return kind === "exception" ? `${type ?? "Exception"}: ${value}` : value;
}

export const CLASS_CHECK_FORMAT = `For class tasks, include required_operations (every assignment-required public method, special method and standalone function, using exact names; use the class name for its constructor). Use scenario for every case and omit args, expected, member, member_args and observe_error. A scenario has setup (an ordered list of individual calls or simple named assignments, no loops or imports), observe (one expression whose result is checked), and expectation (kind and value). Use the real Python operation: str(obj) for printed formatting, a + b for an overloaded operator, obj.norm() for a method, and zeros(5) for a standalone helper. For a mutable object such as a queue, put each mutation in setup and observe the resulting state. Example: {"setup":["q = Queue(2)","q.enqueue(5)"],"observe":"str(q)","expectation":{"kind":"text","value":"[5]"}}. Text is literal, without Python quotes. Use kind json for an encoded JSON value (e.g. value "[1,2]" or "true"), approximate for a real numerical result where round-off is allowed, or exception for an exact message from observe (with exception_type only when the assignment specifies a type). The reference and independent implementation must both exercise the same public interface. Never substitute a guessed course dependency when the missing code affects the contract. Ask the student for that starter code.`;
