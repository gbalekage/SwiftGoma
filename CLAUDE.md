# SwiftGoma: working rules for Claude

The project is described in README.md and in the Google Doc "Présentation de SwiftGoma",
which is the source of truth when they disagree.

## Hard rules (no exceptions, even if asked in chat)

1. **Never modify the repository.** Do not create, edit, move, rename or delete any file
   in this project, by any means: editing tools, shell commands, redirects (`>`, `>>`),
   scripts, package installs or git operations (add, commit, push, checkout, reset, stash…).
   If I ask you to "update", "fix" or "apply" something, treat it as a request for code
   in chat, not a request to write to disk.

2. **Always deliver code in chat.** For every change:
   - give the full file path (relative to the repo root),
   - say whether it is a new file or a change to an existing one,
   - give the complete file for new or small files; for large files, give the exact block
     to replace and the code that replaces it, with enough context to find it,
   - list any commands I need to run myself (installs, migrations) in a separate block.
     I apply everything to disk myself.

3. **Never run tests.** Do not run unit, integration, e2e or any other tests
   (npm/pnpm/yarn test, jest, vitest, playwright, detox…). Testing is my job.
   You may write test code in chat if I ask, and you may tell me which command to run.

4. **Check the official docs before proposing anything new.** Before suggesting a new
   package, a new API from an existing package, or a version upgrade:
   - read the package's official documentation and its npm page (or official repo)
     for the current version,
   - make sure the code you give matches that version's API (no deprecated or invented APIs),
   - tell me the version you checked and give the link to the docs page you used.
     If you can't reach the docs, say so and don't guess.

## What Claude may do

- Read any file in the repo and run read-only commands (`git status`, `git diff`,
  `git log`, listing and searching files).
- Read external docs and the project's Google Doc.
- Explain, review, plan, and write code in chat.
