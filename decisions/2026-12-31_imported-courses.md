# Imported courses: one file format, checked against data, kept in the browser

**Date:** 2026-12-31
**Status:** Accepted
**Deciders:** Jean-Yves
**Tags:** import, blueprint, zwift, fact check

## Context

An uploaded race disappeared on reload. The upload checked the format only: the original Amstel file, with climbs more than 100 km out of place, was accepted. Zwift routes need their own file type, because they are ridden whole. Their data must not go into the public repository.

## Decision

- The Route architect skill makes a course file: a real race (blueprint v1.1 plus an optional `measured` block) or a Zwift route (`course_type: "zwift_route"`). Types and checks are in `packages/course-files`.
- The import shows the course, its profile and every difference from the data before anything is saved. A file with problems can still be saved.
- A race is compared with a height profile (in the file, or a GPX added on the import screen) and with a published list of climbs. Without either, the screen says that it was not checked.
- Saved courses live in the browser's local storage until deleted. A race with the name of a built-in race is renamed "(imported)".
- Imported Zwift routes replace the idea of a built-in Zwift route list.
- Engine, Architect, Optimizer and built-in races are not changed.

## Consequences

- A course file consistent with itself but wrong can't be recognised without data. The original Amstel file is such a case.
- The published list is copied by the AI, so it is weaker evidence than a GPX. The screen links each entry to its source.
- Clearing the browser's site data deletes the courses. The original files can be imported again.
- Imported races have no recorded radio lines, so their notes use the browser's voice.

## Alternatives considered

1. **Copy imported files into the repository.** Rejected: the repository is public.
2. **Refuse files with problems.** Rejected: a measured profile can be wrong too, and the rider decides.
