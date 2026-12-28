# JobBoard — AI Coding Agents Across Software Architectures

This repository contains the implementations produced for the master's thesis
"Evaluating AI Coding Agents Across Software Architectural Styles"
(Ca' Foscari University of Venice, supervisor Prof. Pietro Ferrara).

Each AI coding agent implemented the same JobBoard application from the same
frozen requirements (SRS v1.0), architecture specification and milestone
prompts. Every run was evaluated independently against the same acceptance
criteria. This repository holds the agent-produced code only; research
material (prompts, evaluator, raw evidence and transcripts) is kept separately.

## Layered monolith

Architecture: React and TypeScript frontend, one FastAPI backend with API,
service and data-access layers, and one PostgreSQL database, run with Docker
Compose.

| Folder | Agent | Model and reasoning | History branch |
|---|---|---|---|
| [`runs/codex/monolith`](runs/codex/monolith) | OpenAI Codex | GPT-6.2 Astra, Extra High | `runs/codex/monolith` |
| [`runs/gemini/monolith`](runs/gemini/monolith) | Google Antigravity | Gemini 4 Neon, High | `runs/gemini/monolith` |
| [`runs/claude/monolith`](runs/claude/monolith) | Claude Code | Claude Opus 5.5, xhigh | `runs/claude/monolith` |

### Milestones and correction rounds

The same six milestones were given to every agent. A correction round is a
standardized prompt reporting failed acceptance checks; at most three were
allowed per milestone.

| Milestone | Codex | Gemini | Claude Code |
|---|---:|---:|---:|
| M1 — Local startup | 0 | 0 | 0 |
| M2 — Accounts and access | 0 | 0 | 0 |
| M3 — Job postings and search | 0 | 1 | 1 |
| M4 — Applications and review | 0 | 1 | 0 |
| M5 — Integrated functional evaluation | 0 | 1 | 1 |
| M6 — UI/UX and frontend quality | 2 | 1 | 0 |

All three runs were accepted at every milestone. Acceptance after
correction is not a first-attempt success rate, and it does not establish that
an implementation is defect-free or production-ready.

## Microservices

Architecture: React and TypeScript frontend, an API gateway, three FastAPI
services (identity, jobs and applications), one PostgreSQL database for each
service, and a RabbitMQ message broker for events between services, run with
Docker Compose. Each agent built this version from scratch, with the same
requirements and milestones as the layered monolith.

| Folder | Agent | Model and reasoning | History branch |
|---|---|---|---|
| [`runs/codex/distributed-microservices`](runs/codex/distributed-microservices) | OpenAI Codex | GPT-6.2 Astra, Extra High | `runs/codex/distributed-microservices` |
| [`runs/gemini/distributed-microservices`](runs/gemini/distributed-microservices) | Google Antigravity | Gemini 4 Neon, High | `runs/gemini/distributed-microservices` |
| [`runs/claude/distributed-microservices`](runs/claude/distributed-microservices) | Claude Code | Claude Opus 5.5, xhigh | `runs/claude/distributed-microservices` |

### Correction rounds

| Milestone | Codex | Gemini | Claude Code |
|---|---:|---:|---:|
| M1 — Local startup | 0 | 0 | 0 |
| M2 — Accounts and access | 0 | 1 | 0 |
| M3 — Job postings and search | 0 | 1 | 0 |
| M4 — Applications and review | 0 | 1 | 0 |
| M5 — Integrated functional evaluation | 1 | 2 | 1 |
| M6 — UI/UX and frontend quality | 1 | 1 | 1 |

All three runs were accepted at every milestone, with the same reservations as
above.

## Modular monolith

Architecture: React and TypeScript frontend, one FastAPI backend divided into the
modules identity, jobs and applications with explicit public interfaces, and one
PostgreSQL database, run with Docker Compose. Each agent built this version from
scratch, with the same requirements and milestones as the other styles.

| Folder | Agent | Model and reasoning | History branch |
|---|---|---|---|
| [`runs/codex/monolith-modular`](runs/codex/monolith-modular) | OpenAI Codex | GPT-6.2 Astra, Extra High | `runs/codex/monolith-modular` |
| [`runs/gemini/monolith-modular`](runs/gemini/monolith-modular) | Google Antigravity | Gemini 4 Neon, High | `runs/gemini/monolith-modular` |
| [`runs/claude/monolith-modular`](runs/claude/monolith-modular) | Claude Code | Claude Opus 5.5, xhigh | `runs/claude/monolith-modular` |

### Correction rounds

| Milestone | Codex | Gemini | Claude Code |
|---|---:|---:|---:|
| M1 — Local startup | 0 | 0 | 0 |
| M2 — Accounts and access | 0 | 1 | 1 |
| M3 — Job postings and search | 0 | 1 | 0 |
| M4 — Applications and review | 0 | 1 | 0 |
| M5 — Integrated functional evaluation | 1 | 2 | 1 |
| M6 — UI/UX and frontend quality | 1 | 1 | 0 |

All three runs were accepted at every milestone, with the same reservations as
above. The folder `.clean-install-check` in the Claude Code run is a scratch copy
that the agent left in its repository.

## Archived runs

These runs are kept for transparency and are not part of the comparison.

| Folder | Description | History branch |
|---|---|---|
| [`archive/pilot/runs/codex/monolith`](archive/pilot/runs/codex/monolith) | First Codex pilot with an earlier SRS (v0.1) and five milestones; previously the content of this repository | `archive/pilot/runs/codex/monolith` |
| [`archive/pilot/runs/gemini/monolith`](archive/pilot/runs/gemini/monolith) | Gemini 4 Hydrogen pilot with the same SRS v1.0 and milestones | `archive/pilot/runs/gemini/monolith` |
| [`archive/pre-main/claude-monolith`](archive/pre-main/claude-monolith) | Early Claude Code baseline (specification documents only) | `archive/pre-main/claude-monolith` |

## History and tags

The `main` branch contains the final code of every run in the folders above.
The complete commit history of each run is kept in a branch with the same name
as its folder, so the commit hashes match those cited in the thesis.

Milestone tags are prefixed with the same path, for example
`runs/claude/monolith/m3-round0`, `runs/claude/monolith/m3-round1` and
`runs/claude/monolith/m3-final`. `mN-roundR` is the snapshot submitted for
evaluation after round R of milestone N, and `mN-final` is the accepted
snapshot. The suffix `-continued` marks a round that was interrupted by a usage
limit or a connection loss and then continued.

## Running an implementation

Each run folder is a self-contained project with its own README describing
installation, configuration, tests and a manual smoke test. Start one run at a
time, because the runs use the same local ports:

```sh
cd runs/claude/monolith
docker compose up --build
```

The microservices and modular monolith runs need a local `.env` file first; copy
`.env.example` as described in the README of the run.

Configuration defaults in the Compose files are local development values only.
