# CLAUDE.md

Behavioral guidelines to reduce common LLM coding mistakes. Merge with project-specific instructions as needed.

**Tradeoff:** These guidelines bias toward caution over speed. For trivial tasks, use judgment.

## 1. Think Before Coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:
- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them - don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop. Name what's confusing. Ask.

## 2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

## 3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:
- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it - don't delete it.

When your changes create orphans:
- Remove imports/variables/functions that YOUR changes made unused.
- Don't remove pre-existing dead code unless asked.

The test: Every changed line should trace directly to the user's request.

## 4. Goal-Driven Execution

**Define success criteria. Loop until verified.**

Transform tasks into verifiable goals:
- "Add validation" → "Write tests for invalid inputs, then make them pass"
- "Fix the bug" → "Write a test that reproduces it, then make it pass"
- "Refactor X" → "Ensure tests pass before and after"

For multi-step tasks, state a brief plan:
```
1. [Step] → verify: [check]
2. [Step] → verify: [check]
3. [Step] → verify: [check]
```

Strong success criteria let you loop independently. Weak criteria ("make it work") require constant clarification.

---

## 5. UI/UX Design

**Build clean, modern, professional, and user-friendly interfaces.**

- Follow `web-design-rules` skill and professional web design principles.
- Prioritize visual hierarchy, typography, spacing, colors, and usability.
- Avoid generic AI-generated layouts and unnecessary decorative effects.
- Maintain consistent design systems and reusable components.
- Support responsive layouts across desktop, tablet, and mobile.
- When Liquid Glass is requested, use subtle transparency, backdrop blur, layered surfaces, and refined borders without sacrificing readability.
- Reuse existing UI libraries and components. Avoid unnecessary dependencies.
- Review the rendered UI and fix visual issues after implementation.

---

## 6. UI Tools Usage

- Use `frontend-design` and `Impeccable` when creating or improving frontend interfaces.
- Follow `web-design-rules` when designing or reviewing UI.
- Use Playwright to inspect and test rendered interfaces whenever available.
- Use shadcn/ui when the project already uses it or when explicitly requested.
- After UI implementation, inspect screenshots, fix visual issues, and verify again.
- Do not use tools or introduce dependencies unnecessarily.

**These guidelines are working if:** fewer unnecessary changes in diffs, fewer rewrites due to overcomplication, and clarifying questions come before implementation rather than after mistakes.