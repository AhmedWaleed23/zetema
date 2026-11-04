---
name: Math renderer compatibility
description: KaTeX version alignment and MathLive virtual-keyboard behavior in phone dialogs.
---
Keep the direct KaTeX package used for CSS compatible with the KaTeX version used by the Markdown integration.

**Why:** Installing latest KaTeX separately selected a newer release line than rehype-katex used internally. A successful build can conceal mismatched generated markup and stylesheet/font behavior.

**How to apply:** When updating either dependency, inspect the resolved dependency tree and align the stylesheet package with the renderer; then verify fractions, roots, integral layout and equation overflow at a phone width.

## MathLive keyboard in dialogs

Treat the MathLive virtual keyboard as an overlay, not as a native keyboard that automatically shrinks the available dialog viewport.

**Why:** Phone browser testing showed a dialog that fit correctly until the virtual keyboard opened, at which point Insert and Cancel were covered. A desktop check and phone check with the keyboard closed both missed it.

**How to apply:** Keep equation-dialog controls reachable above the measured keyboard overlay with local scrolling, and check opening, typing, closing and focus restoration when changing the composer. Do not solve this by clipping the whole page or disabling mobile input.
