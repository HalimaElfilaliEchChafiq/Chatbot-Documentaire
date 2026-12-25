# 7. "View as" is enforced by the database

Status: accepted, December 2026

## Context

Administrators must be able to check what a colleague can open. Such a feature is a classic way around access rules.

## Decision

The administrator keeps their own token. A transaction setting names the person to view as, and the functions that return the current position honour it only when the token belongs to an administrator. In that mode the database refuses every write, hides personal files and conversations, and records the view in the audit log. Being an administrator gives no extra right to read documents.

## Consequences

- No impersonation token exists that could be stolen.
- The access explorer and the real search use the same rules, so what it shows is what the person gets.
