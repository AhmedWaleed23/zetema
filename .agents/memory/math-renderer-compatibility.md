---
name: Math renderer compatibility
description: Why math rendering dependencies must share a compatible KaTeX version.
---
Keep the direct KaTeX package used for CSS compatible with the KaTeX version used by the Markdown integration.

**Why:** Installing latest KaTeX separately selected a newer release line than rehype-katex used internally. A successful build can conceal mismatched generated markup and stylesheet/font behavior.

**How to apply:** When updating either dependency, inspect the resolved dependency tree and align the stylesheet package with the renderer; then verify fractions, roots, integral layout and equation overflow at a phone width.
