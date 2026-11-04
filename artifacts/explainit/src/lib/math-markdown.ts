import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkMath from "remark-math";

const parser = unified().use(remarkParse).use(remarkMath);
type Node = { type: string; position?: { start: { offset?: number }; end: { offset?: number } }; children?: Node[] };

// Display-only adapter. Never pass this result to save/review/quote validation.
// Markdown's parser locates code, including indented code and variable-length
// backtick spans; regex alone cannot safely distinguish these regions.
export function mathMarkdown(source: string) {
  const protectedRanges: [number, number, boolean][] = [];
  const walk = (node: Node) => {
    if (["code", "inlineCode", "math", "inlineMath"].includes(node.type)) {
      const start = node.position?.start.offset;
      const end = node.position?.end.offset;
      if (start !== undefined && end !== undefined) protectedRanges.push([start, end, node.type === "inlineMath" && source.slice(start, end).startsWith("$$")]);
      return;
    }
    node.children?.forEach(walk);
  };
  walk(parser.parse(source) as Node);
  const convert = (s: string) => s
    .replace(/(?<!\\)\\\[([\s\S]*?)(?<!\\)\\\]/g, (_match, body: string) => `\n$$\n${body}\n$$\n`)
    .replace(/(?<!\\)\\\(([\s\S]*?)(?<!\\)\\\)/g, (_match, body: string) => `$${body}$`);
  let cursor = 0;
  let result = "";
  for (const [start, end, display] of protectedRanges.sort((a, b) => a[0] - b[0])) {
    result += convert(source.slice(cursor, start)) + (display
      ? `\n$$\n${source.slice(start, end).replace(/^\$+|\$+$/g, "")}\n$$\n` : source.slice(start, end));
    cursor = end;
  }
  return result + convert(source.slice(cursor));
}
