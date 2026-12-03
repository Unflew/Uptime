# Repository guidelines

This repository has two independent applications: `frontend/` and `backend/`. See the `AGENTS.md` in each directory for application-specific guidelines. Run application commands from the relevant directory.

## Commits and pull requests

- Use short, descriptive, imperative Conventional Commit subjects, for example `feat: add uptime monitoring` or `fix: validate file ownership`.
- Before preparing a pull request, inspect the current branch, working tree, remote, target branch, and the complete diff against the target. Preserve unrelated work and never silently include it.
- Confirm that the requested target branch exists on the remote. If it does not, ask the user which target to use; do not create or rename a base branch without authorization.
- Run checks appropriate to the actual changes and report failures and skipped integration tests accurately. Include screenshots for visible UI changes when available.
- Use a Conventional Commit-style PR title that describes the complete change. Describe the user-facing behavior, relevant technical changes, migration or deployment implications, and verification; link relevant issues. Clearly identify incomplete work and known limitations.
- Commit and push the intended changes before creating the PR. Check whether a PR already exists for the branch and update it instead of creating a duplicate. Create or update the PR with the requested base and verify its URL, head, and base afterwards.
- Do not merge or deploy without explicit authorization. Do not claim checks passed or changes were completed without evidence.
