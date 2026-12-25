# 4. Original files are served by the API

Status: accepted, December 2026

## Context

A citation opens the original PDF page or the recording at the cited second. The file needs the same access rules as its text.

## Options

- **Object storage with signed links**: scales well, but a link keeps working after access is withdrawn.
- **Files on a volume, served after a rule check**: each request asks the database first.

## Decision

Store files on a volume in a folder named by document id. The API reads the document through row-level security, then sends the file with range support, `nosniff` and a sandboxing content policy. Uploads are identified by their content, never by their name.

## Consequences

- Moving a person in the org chart takes effect on the next request.
- Several API servers would need a shared volume. Object storage behind the same check is the next step at that scale.
