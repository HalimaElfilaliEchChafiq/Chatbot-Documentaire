# 1. PostgreSQL decides who can read what

Status: accepted, December 2026

## Context

Access follows the org chart: personal files stay with their owner, team files reach everyone above the owner, corporate files reach everyone below. A mistake in one query must not expose a document.

## Options

- **Filter in Python after retrieval**: short to write, but every new query is a new chance to forget the filter, and ranking happens over rows the person may not see.
- **Metadata filters in a vector database**: fast, but the rules live in a second system that has to be kept in step with the org chart.
- **Row-level security (RLS) in PostgreSQL**: one set of rules, applied by the database to every statement.

## Decision

The API logs in as a role that owns nothing and can only switch to `authenticated`. Each request opens a transaction, sets the verified token claims and switches the role. Policies compare `ltree` paths. Search runs as the caller, so documents are filtered before anything is ranked. No service role is used to answer requests, and no policy has an exception for convenience features.

## Consequences

- A forgotten filter in application code returns nothing instead of everything.
- Each request costs one extra statement to set the identity.
- Rules are tested in SQL with pgTAP and again end to end with hostile searches.
