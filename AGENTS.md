# Repository Working Instructions

These instructions apply throughout this repository. Read any more specific `AGENTS.md` before editing its subtree.

## Language & Communication

- **Internal work & codebase (English):** Think, reason, plan, and write all authored Markdown, code comments, identifiers, commit messages, and filenames in **English**. Preserve proper names and machine identifiers.
- **User output (Spanish):** Deliver all responses, explanations, summaries, and status updates to the user in **Spanish**.

## Read and Analyze Before Changing Files

1. Read the root `README.md`, `docs/README.md`, any relevant module `README.md`, and the latest applicable architectural decision record (`docs/decisions/`).
2. Inspect the current files and Git status. Preserve unrelated user changes.
3. Identify the problem, supporting evidence, affected components, dependencies, constraints, and acceptance criteria before implementation. Plan nontrivial work, execute authorized tasks autonomously, and resolve routine decisions independently. Request clarification only when material ambiguity or risk prevents progress.
4. Verify version-sensitive APIs, dependencies, and technical assumptions against current official documentation and the installed implementation. Record source URLs, versions, and verification dates for significant technical decisions.
5. Implement the simplest complete solution that satisfies all acceptance criteria. Address root causes, reuse existing implementations, avoid speculative abstractions and temporary workarounds, and update affected tests and documentation within the same change.

## Navigate the Repository

- `src/`: application and domain source code, organized by clear module boundaries.
- `tests/`: automated unit, integration, and end-to-end tests mirroring `src/`.
- `infra/`: infrastructure-as-code templates and serverless handlers (e.g., `infra/aws/`).
- `docs/README.md`: entry point to current documentation.
- `docs/decisions/`: dated architectural and workflow decisions (`YYYY-MM-DD-topic.md`).
- `docs/reference/`: source-backed reference material and external specifications.

Keep domain/business logic decoupled from presentation, delivery, or infrastructure layers. Shared code should become a small explicit module only after an actual shared need exists. Do not create speculative package trees or add frameworks solely for ceremony.

## Conventions

- Use lowercase `kebab-case` for documentation and directories; follow language conventions for source files. Keep established names such as `README.md`, `AGENTS.md`, and `LICENSE`.
- Use relative links inside repository documentation. Update every affected link and example when moving files.
- Keep dependencies scoped to the workspace or module that needs them. Document tool versions and commit appropriate lockfiles when a toolchain is selected. Avoid duplicate dependencies and competing lockfiles for the same environment.
- Resolve paths from documented configuration or the repository root; never hard-code a developer's home directory.
- Keep secrets, caches, builds, and generated results out of Git. Review staged files before committing.
- Do not commit, push, publish, or deploy unless requested or already authorized.
- Use descriptive, task-specific names for branches and worktrees, avoiding generic agent prefixes such as `codex/`, `claude/`, or `agent/`. Verify local and remote branches before creation to avoid naming conflicts, and never reuse or overwrite another user's branch or worktree without explicit authorization.

## Documentation Stays Current

- `docs/README.md` is the entry point to current documentation; keep its links and status current.
- Update the relevant `README.md` alongside behavior, schema, path, dependency, or command changes.
- Record significant decisions in `docs/decisions/YYYY-MM-DD-topic.md`: context, decision, tradeoffs, validation, and affected documents.
- Mark superseded documents and link their replacement instead of maintaining competing current instructions.
- Distinguish observed results from proposed conventions. Never claim a command or test passed without running it.

## Validation Before Completion

Validate all changes using project-specific tests and checks, including documentation links, typechecks, linters, and integration behavior where applicable. Add regression tests for behavioral changes and defect fixes. Never bypass failing checks or weaken validation to achieve a passing result. Review the final diff and report executed checks, actual outcomes, unmet acceptance criteria, and remaining limitations. Do not declare completion while mandatory requirements remain unresolved.
