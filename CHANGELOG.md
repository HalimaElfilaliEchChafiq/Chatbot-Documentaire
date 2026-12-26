# Changelog

This project follows [Semantic Versioning](https://semver.org).

## 1.0.0

First release.

### Access

- Row-level security in PostgreSQL decides who can read a document, from its scope and the org chart.
- The access explorer shows what each person can open and where the right comes from.
- Administrators can view the company as somebody else: read-only, without personal files, and logged.
- Accounts are requested by managers, approved by administrators and created by email invitation.

### Documents

- PDF, Word, PowerPoint, HTML, CSV, Markdown, images, audio and video.
- Uploads are processed in the background, and the library shows each step.
- Tables stay whole. Recordings keep the time of every passage.

### Answers

- BM25 and embeddings are fused, then a cross-encoder ranks the passages.
- Answers stream with numbered citations that open the page or the second they come from.
- The assistant declines when the readable documents hold no answer.
- Stored answers are withheld when their sources are no longer readable.
- The first screen offers questions that the newest shared documents answer.

### Operation

- One command starts everything on a laptop without a graphics card. A second Compose file uses an NVIDIA card.
- Scripts reproduce every published number: leaks, retrieval, answers, model comparisons, speed and load.
