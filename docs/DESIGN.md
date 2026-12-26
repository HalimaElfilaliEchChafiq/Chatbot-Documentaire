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

1. **The answer is the page.** Navigation stays in a dark sidebar. The source opens next to the sentence it supports.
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

### Second pass, after an independent review

A reviewer who had seen only the screens and this brief graded them. These are the findings and what changed.

| Screen     | Finding                                                             | Change                                                                      |
| ---------- | ------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Ask        | The whole cited passage was marked, so the evidence was hard to see | Only the supporting sentence is marked and it is quoted in the source list  |
| Ask        | A refusal repeated itself and led nowhere                           | It says what was searched and offers to rephrase or to open the library     |
| Ask        | Suggested questions were generic                                    | They come from headings of the newest documents the reader can open         |
| Ask        | Source numbers stood before the full stop                           | They follow the punctuation, as in print                                    |
| Recordings | The browser's own player broke the visual language                  | A player with the product's controls and a mark at the cited moment         |
| Recordings | Playing and cited text looked alike                                 | A pine bar for what is playing, yellow only for cited words                 |
| Library    | The title column took most of the width, the status said "Ready"    | Balanced columns, and the reason of access instead of the status            |
| Library    | On a phone the scope and the owner were missing                     | A second line under the title                                               |
| Access     | Direction of rights and the numbers on people were not explained    | Arrowheads and a legend for both, plus the rule for personal files          |
| Requests   | An administrator could not see what an approval gives               | Each request says how many documents the new colleague will be able to open |
| Audit      | "Title not visible to you" said little                              | Scope and owner of the document. Titles are never written to the log        |
| Evaluation | "100% to 100%" suggested certainty                                  | Wilson intervals, the number of questions beside each measure, plain labels |
| Sign-in    | The caption was not aligned with the drawing, and yellow meant team | One left edge, and the pine of the Team scope                               |
| All        | A selected row looked like the Team tint                            | A neutral ground with a pine edge                                           |

### Third pass, after a second independent review

| Screen     | Finding                                                            | Change                                                                |
| ---------- | ------------------------------------------------------------------ | --------------------------------------------------------------------- |
| Ask        | The advice after a refusal promised more than the product can know | It suggests other words or a manager; rephrasing is the main action   |
| Ask        | Suggested topics did not say which document they come from         | Each topic stands beside the title of its document                    |
| Ask        | A suggestion's spoken name differed from its visible words (axe)   | The visible words are the name                                        |
| Ask        | A disabled "Ask" button looked like a pale primary action          | A neutral ground until there is a question                            |
| Sources    | The panel did not say why the reader may open the document         | One line under the title gives the reason                             |
| Recordings | The mark of the cited moment hid under the playhead                | It stands above the track                                             |
| Library    | The order looked arbitrary and scope badges were too loud          | Newest first; scope is an icon and a word                             |
| Access     | The list of documents repeated the same reason on every line       | Documents are grouped by owner, with one sentence for each rule       |
| Access     | Visiting as a colleague did not say that it is recorded            | A note under the button says so                                       |
| Requests   | The place in the organisation was missing                          | The whole reporting line is shown                                     |
| Audit      | A long list of identical lines was hard to scan                    | Groups by day, an icon for each activity, a filter by person          |
| Evaluation | The most important result had the same weight as the others        | The number of leaks is large and compared with the rules switched off |
| Evaluation | Bars did not show targets or uncertainty together                  | A mark for the target and an error bar for the 95% interval           |
| Sign-in    | The drawing had no labels                                          | Owner, manager and director are named, and arrows show the direction  |

### Fourth pass, after a third independent review

| Screen     | Finding                                                               | Change                                                                      |
| ---------- | --------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Evaluation | The error bar cut the result bar, which seemed to end too early       | A dot for the result, a band for its interval, a labelled line for a target |
| Evaluation | The reader had to search for what needs attention                     | A sentence at the top names the targets that were missed                    |
| Recordings | The cited time was that of the passage, not of the sentence           | Every sentence keeps its own time; the cited words are marked on the track  |
| Access     | On a phone the lines did not touch the people and showed no direction | The same connectors and arrowheads as in the chart                          |
| Access     | A small team left the chart almost empty                              | Charts with few rows list the files of each person                          |
| Requests   | An administrator approved a number, not a list                        | The documents are listed, and the reporting line is drawn as in the chart   |
| Audit      | Hidden titles made different files look the same                      | A document number, a filter by day and an export                            |
| Ask        | Topics such as "Where we are" mean nothing alone                      | Vague headings are left out and whole questions are shown                   |
| Library    | On a phone the order could not be seen, and the file type was missing | A control for newest or oldest first, and an icon for the type              |
| Shell      | "Ask" and the open question were both marked as selected              | "Ask" stands for a new question; a stored one is marked in its own list     |
| Admin      | Pages stopped at two thirds of a wide screen                          | Lists use the full width, and the evaluation has two columns                |
| Audit      | One column mixed titles, owners and outcomes                          | A subject with its number, and a result                                     |
| Evaluation | Definitions took more room than results                               | One line for each measure, a legend and a labelled scale                    |
| All        | "Own document", "you own it" and "owned by you" meant the same        | One wording, and scope colours in the filters as well                       |

### Fifth pass, after a fourth independent review

| Screen     | Finding                                                          | Change                                                                    |
| ---------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Audit      | A failure looked like any other result                           | A red label with an icon                                                  |
| Audit      | The subject of most questions was empty                          | The number of documents consulted, and a note that the text is not logged |
| Audit      | Deleting and visiting as a colleague shared one colour           | Red for what is gone, amber for a visit                                   |
| Evaluation | A missed target was easy to overlook                             | A label beside the name of the measure                                    |
| Evaluation | "86%" beside "0 leaks" could be read as a contradiction          | A sentence says that the other replies used only permitted documents      |
| Refusal    | The reason did not mention access                                | It names both causes, and says that the message is the same for both      |
| Requests   | The documents that differ between two requests did not stand out | They are grouped by the person who shares them, nearest manager first     |
| Library    | On a phone the filters lost their scope icons                    | The icons stay and the numbers go                                         |

### Sixth pass, after a fifth independent review

| Screen     | Finding                                                               | Change                                                                                                    |
| ---------- | --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Ask        | The suggestions followed one template and did not match their heading | The model writes one question for each document while it is processed; the newest shared ones are offered |
| Ask        | A question from a personal note would show on the first screen        | Personal documents are never suggested                                                                    |
| Evaluation | The summary was put together from labels                              | Whole sentences, and missed targets come first in the list                                                |
| Audit      | "No answer" looked like "Answered"                                    | An icon and darker text                                                                                   |
| Audit      | The privacy note was squeezed between controls                        | Its own line under the filters                                                                            |
| Access     | The numbers on the chart did not add up to the total                  | The selected person shows the number of their own files                                                   |
| Requests   | The path and the list used opposite orders                            | Both start at the top of the company                                                                      |
