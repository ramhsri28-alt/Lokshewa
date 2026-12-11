# modules/papers

One folder per examination paper. The separation rules live here.

| Folder | Status | Development |
|---|---|---|
| `paper-1/` | Full structure, no code | Active from Stage 2 |
| `paper-2/` | README and `.gitkeep` only | Reserved |
| `paper-3/` | README and `.gitkeep` only | Reserved |

## Rules

1. A paper folder holds only what differs from the other papers.
2. A paper folder may use shared modules (`../question-bank`, `../mcq-engine` and so on).
3. A paper folder never imports another paper folder.
4. A shared module never imports a paper folder. Shared code takes configuration as input.
5. Paper II and Paper III stay empty until an official source is verified and recorded.

## Why Paper II and Paper III are here now

So their place in the architecture is real from the first commit. Adding them later must be
filling a folder, not restructuring the project.

Read [docs/examination/paper-separation.md](../../docs/examination/paper-separation.md) and
[the Paper II](../../docs/examination/paper-2.md) and
[Paper III](../../docs/examination/paper-3.md) notes.
