# Architecture Decision Records

A short record of every decision that is expensive to reverse.

Format: `NNNN-short-title.md` with **Context**, **Decision**, **Consequences**.

| ADR | Decision | Status |
|---|---|---|
| [0001](0001-single-repo-single-branch.md) | One repository, `main` only | Accepted |
| [0002](0002-three-paper-modules.md) | Three paper modules, shared core | Accepted |
| [0003](0003-service-layer-and-api-contracts.md) | Service layer plus API contracts, thin UI | Accepted |
| [0004](0004-ai-provider-adapters.md) | One AI interface, many adapters | Accepted |
| [0005](0005-database-migrations-forward-only.md) | Forward-only migrations, no schema yet | Accepted |
| [0006](0006-authentication-and-workspace.md) | Verified claims, root npm workspace, closed registration | Accepted |

Add a new ADR when you change one of these, when you pick a hosting provider, when you
choose the sign-in method, or when you define an official examination rule.
