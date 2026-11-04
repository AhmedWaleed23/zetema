import { memo } from "react";
import ReactMarkdown from "react-markdown";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { mathMarkdown } from "../lib/math-markdown";

export const MathContent = memo(function MathContent({
  children, className = "", code = false,
}: { children: string; className?: string; code?: boolean }) {
  if (code) return <pre className={`math-code ${className}`}><code>{children}</code></pre>;
  return <div className={`math-content ${className}`}>
    <ReactMarkdown skipHtml remarkPlugins={[remarkMath]}
      rehypePlugins={[[rehypeKatex, {
        trust: false, strict: "ignore", maxExpand: 1000, maxSize: 20,
      }]]}>
      {mathMarkdown(children)}
    </ReactMarkdown>
  </div>;
});
