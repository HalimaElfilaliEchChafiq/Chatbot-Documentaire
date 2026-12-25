# 10. Agent skills used

Status: accepted, December 2026

## Context

Review checklists are only useful when everybody applies the same version.

## Decision

Pin four published skills from `vercel-labs/agent-skills` in `skills-lock.json`. `npx skills install` restores them.

| Skill                         | Used for                                              |
| ----------------------------- | ----------------------------------------------------- |
| `web-design-guidelines`       | Interface reviews: focus, forms, states, touch        |
| `vercel-react-best-practices` | Waterfalls, bundle size and re-renders                |
| `vercel-composition-patterns` | Component interfaces without piles of boolean options |
| `writing-guidelines`          | README and documentation                              |

Deployment skills are not installed, because the project is not deployed on Vercel.

## Consequences

- Findings and fixes are listed in the review log in [the design brief](../DESIGN.md).
- Where a guideline and the design brief disagree, the brief wins. Buttons use sentence case, for example.
