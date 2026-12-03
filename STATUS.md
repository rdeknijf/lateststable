# Status

Attention: focus

## Goal

Free public JSON API at lateststable.org that returns the latest stable version of a package, library, or tool across 15 platforms (pypi, npm, github, docker, jetbrains, helm, crates, go, homebrew, rubygems, nuget, packagist, aur, maven, artifacthub).

## Last Run

2026-12-03: GitHub lookups for repos without Releases fall back to the highest numeric tag among the first 100 tags, with `date: null` (PR #18, merged as `ae38752` by the nightly improver, deployed through square PR #1116 after Rutger approved it). `python/cpython` now returns 3.15.2 instead of 404; golang/go and postgres still 404 because their tags are not numeric.

## Current State

- Stack: Bun + TypeScript 7, Vitest 5, zero runtime dependencies, in-memory 1-hour TTL cache (errors not cached). Entrypoint `src/server.ts`, routing in `src/index.ts`, fetchers in `src/platforms.ts`.
- Container listens on `$PORT` (default 3000) and exposes `/health`. `Dockerfile` builds on `oven/bun:1-alpine` (resolved to Bun 1.4.4 on 2026-11-01), non-root.
- CI: `.github/workflows/ci.yml` runs the type check and tests on every pull request and on `main`. `.github/workflows/build.yml` builds and pushes `ghcr.io/rdeknijf/lateststable:<full commit SHA>` on every push to `main`. No `:latest` tag.
- Deploy: Flux Kustomization `lateststable` on erebor applies `clusters/erebor/lateststable/` in square, which reuses the Namespace, Deployment and Service from `context/lateststable/infra/`. A merge here does not deploy: the Deployment pins the image SHA in square.
- Live (checked 2026-12-03): Deployment `lateststable` in namespace `lateststable` on erebor runs `ghcr.io/rdeknijf/lateststable:ae38752d99626f80f1441140c26584154177be5b`. `/health` answers ok; `/v1/github/python/cpython` returns 3.15.2 (tags fallback) and `/v1/github/denoland/deno` returns 2.9.8 with a date (release path).
- GitHub token (2026-11-02): GitHub lookups send `GITHUB_TOKEN` as a bearer token (PR #10, `527a63d`), deployed through square PR #1033. The token is a fine-grained PAT (public repositories read-only, no permissions, no expiry), sealed as SealedSecret `lateststable-github`. Checked from the pod: GitHub `rate_limit` core limit 5000 (was 60).
- Upstream check (2026-11-01): pypi, npm, github, docker, crates, go, homebrew, rubygems, nuget, packagist, helm, artifacthub, jetbrains, and aur matched upstream. Wrong before this refresh: maven (stale search index, milestones and RCs returned), crates (a backport published after a newer major won), docker (`26.13` instead of `26.13.0`), and every source reported an upstream 403/429/5xx as 404.
- Backlog: beads `lst` on the erebor Dolt server. No open beads (checked 2026-12-03).

## Decisions

- Production runs on erebor k3s via Flux, image pinned by commit SHA, never `:latest`.
- GitHub issues are the inbox and public showcase; beads (`lst`) is the backlog. Push to GitHub only per epic via `scripts/bd-sync push`.
- Maven versions come from `repo1.maven.org` `maven-metadata.xml`, not `search.maven.org` (its index lags months behind).

## Blockers

- None.

## Resume

1. Read `AGENTS.md` and `README.md` here, then `context/lateststable/README.md` and `context/lateststable/infra/README.md` in square (read square files via `git show origin/main:<path>`).
2. Run `scripts/bd-sync pull`, then `bd ready`.
3. Run `bun install && bunx tsc --noEmit && bun run test`.
4. Verify live: `curl -fsS https://lateststable.org/health` and `kubectl --context erebor -n lateststable get deploy,pods`.
5. To deploy a merged commit: wait for the `build` run on `main`, then bump the image SHA in square `context/lateststable/infra/deployment.yaml`.
