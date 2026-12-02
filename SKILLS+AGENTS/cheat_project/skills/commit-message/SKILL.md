---
name: commit-message
description: Write a git commit message for the staged changes, following the team convention (add, fix, chore, docs). Use it whenever the user asks for a commit message, wants to commit, or asks to describe the staged changes.
---

# Commit message

1. Run `git diff --staged` to see what is going to be committed.
2. Pick one type:
   - `add`: a new feature, file or page
   - `fix`: a bug fix
   - `chore`: configuration, dependencies, cleaning
   - `docs`: documentation only
3. Write one line, `type: what changed`, in lowercase, under 72 characters,
   ending with a dot.
4. Answer with the message only, in a code block.

## Examples

- `add: adding the login route.`
- `fix: wrong port into the compose file.`
- `docs: adding the install part of the readme.`
