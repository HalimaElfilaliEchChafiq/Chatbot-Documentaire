# Design brief

**Personality:** precise, calm, accountable.

OrgRAG is used by people who need an answer from company documents and must be able to trust two things: that the
answer is true, and that nobody sees what they should not. The interface makes both visible. Every statement points
to its source, and every document says why the reader can open it.

## Who uses it and for what

| User          | Main tasks                                                                                            |
| ------------- | ----------------------------------------------------------------------------------------------------- |
| Employee      | Ask a question and check the source. Upload a file and choose who may read it. Find a document again. |
| Manager       | Read the team's documents. Request an account for a new colleague.                                    |
| Administrator | Explain who can open what, and why. Decide account requests. Review activity and answer quality.      |

## References and what is borrowed

| Product          | Borrowed idea                                                                      |
| ---------------- | ---------------------------------------------------------------------------------- |
| Linear           | Dense lists, quiet chrome, keyboard-first navigation and a command palette         |
| Glean            | Answers with numbered sources that open beside the text instead of on another page |
| Stripe Dashboard | Tables with tabular numerals, plain status words, restrained colour                |
| Notion           | Generous line length and rhythm for reading long text                              |
| Figma            | A canvas (the org chart) with an inspector panel that explains the selection       |

## Principles

1. **The answer is the page.** Navigation is a narrow rail. The source opens next to the sentence it supports.
2. **Access is always named.** Personal, Team and Corporate have one word, one icon and one colour everywhere.
3. **Lines carry meaning.** The thin connecting line is the visual signature: in the org chart, in the access path
   and on the sign-in page it always means "this right comes from there".
4. **Say what happened.** Refusals, failures and empty screens explain the reason and offer the next step.

## Tokens

Defined once in `apps/web/app/globals.css` and used through Tailwind utilities. `scripts/check_tokens.py` fails on
colours written anywhere else, and `scripts/check_contrast.py` verifies the pairs below against WCAG AA.

- **Type:** Schibsted Grotesk for text, IBM Plex Mono for identifiers, times and measurements.
  Scale 12, 13, 14, 16, 20, 28 px. Body text in answers is 16/26.
- **Colour:** a cool neutral ramp, one accent (deep pine) for actions and selection, amber for "viewing as" and
  warnings, red for danger, green for success. Scopes: ochre for personal, pine for team, blue for corporate.
- **Spacing:** 4 px base. Rows are 40 px, controls 32 or 36 px.
- **Shape:** 6 px radius for controls, 10 px for panels. Borders separate, shadows only lift overlays.
- **Motion:** 120 ms for state, 200 ms for panels, `cubic-bezier(0.2, 0, 0, 1)`. Disabled when reduced motion is set.
- **Data:** single-hue bars for magnitude, direct labels, no legend when one series is shown.

## Review log

Screens were captured at 1920×1080, 1440×900 and 390 px wide and checked against the principles above, the `web-design-guidelines` skill and an automated axe scan.

### First pass

| Screen  | Finding                                                               | Change                                                        |
| ------- | --------------------------------------------------------------------- | ------------------------------------------------------------- |
| Ask     | On an empty page the question field sat far below the heading         | The field follows the heading; examples stand under it        |
| Ask     | The keyboard hint appeared twice                                      | One hint, next to the field                                   |
| Ask     | The source header named a section that the shown page did not contain | The header names page and title only                          |
| Library | A long progress message was cut off                                   | Wider status column                                           |
| Library | Filters were lost after a reload                                      | The scope filter is part of the address                       |
| Access  | Names were cut in narrow chart nodes                                  | Wider nodes and columns                                       |
| Access  | The chart was unreadable on a phone                                   | An indented outline replaces it on narrow screens             |
| Access  | "Documents" did not say whose documents were counted                  | The label reads "Documents you can open"                      |
| Admin   | Wide tables could not be scrolled with the keyboard                   | Tables are focusable regions with a name                      |
| Admin   | A missing evaluation looked like an error                             | An empty state explains how to create the report              |
| Sign-in | The drawing was small and off-centre                                  | Larger and centred                                            |
| All     | Faint text was close to the contrast limit on grey                    | Darker token, checked by the contrast script                  |
| All     | Tabular numerals left gaps around commas in this typeface             | Proportional numerals in text, the mono typeface for measures |
| All     | Panels let the page behind them scroll                                | Scrolling stays inside the panel                              |
| All     | A transition animated the width of an element                         | Only opacity and transform are animated                       |
| All     | Deleting a conversation gave no chance to stop                        | A dialog names the conversation and asks                      |
