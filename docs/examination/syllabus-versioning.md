# Syllabus versioning

A syllabus changes. The old syllabus must stay readable after that, because past attempts
and notes point at it. Versioning therefore adds rows; it never overwrites them.

## Version fields

| Field | Purpose |
|---|---|
| `version_label` | Human label, unique per paper |
| `publication_date` | Date the source was published, if known |
| `effective_date` | Date the syllabus applies from, if known |
| `source_reference` | Citation: document name, URL, date checked |
| `verification_status` | `unknown`, `draft`, `verified`, `approved`, `retired` |
| `approval_status` | `pending`, `approved`, `rejected` |
| `is_active` | Exactly one version per paper may be `true` |
| `superseded_by_version_id` | Set when a version is replaced |

## Rules

1. **A version is active only when it is approved on both counts and cites a source.**
   Database check: `syllabus_versions_active_requires_approval`.
2. **A reviewed version must cite a source.** `unknown` and `draft` may omit it; `verified`
   and `approved` may not.
3. **Only one active version per paper.** A partial unique index enforces it.
4. **Replacing a version retires the old one.** `nextVersionState(old, newId)` sets
   `verification_status = 'retired'`, `is_active = false` and
   `superseded_by_version_id = newId`. The old row keeps its subjects, chapters and topics.
5. **A retired version must name its successor** (`syllabus_versions_retired_has_successor`),
   so history is traceable. A version cannot name itself.
6. **An active or approved version is not edited in place.** Add a new version.
   `isSyllabusVersionEditable()` allows edits only on an inactive `unknown` or `draft`
   version.

## Content and versions

Subjects belong to a syllabus version, not only to a paper. A new version means new subject
rows; the old subjects remain with the retired version. Chapters hang from subjects and
topics from chapters, so an old topic stays intact for any attempt that used it.

Attempts store the configuration snapshot, not the syllabus tree. A future result view must
read the topic rows through the syllabus version that was active at the time of the attempt.

## What is not done

- No syllabus version exists, not even for Paper I.
- No official syllabus document was downloaded, extracted or activated.
- Paper II and Paper III have no version and no content.
- There is no interface to create a version. The actions are pure functions and a
  forward-only migration; a future admin path needs its own migration and an ADR.
