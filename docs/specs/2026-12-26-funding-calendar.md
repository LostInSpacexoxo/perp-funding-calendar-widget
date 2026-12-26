# Funding calendar v0.1.0

## Goal

Ship an embeddable 24-hour perpetual funding calendar, an ESM library and a local CLI for ten exchanges.

## Decisions

- Keep SDKs in Node. Use their public methods with default attribution and isolate per-market errors.
- Use decimal arithmetic for simple APR. Project settlements from venue timestamps or infer the next UTC interval boundary. Mark inferred times and stale data.
- Render a standalone Shadow DOM element with offline samples, inline snapshots or URL polling. Tick the clock independently.
- Bind the read-only server to loopback. Package compiled code and the static demo.

## Acceptance criteria

All ten adapters produce comparable rates, intervals and timestamps or explicit unavailable states. The widget shows countdowns, schedules and APR extremes per symbol. The CLI outputs tables or JSON and serves the demo and cached data. No credentials or order entry are exposed.

## Test plan

Exercise real SDKs against loopback fixtures, including signed attribution checks with ephemeral material. Test fixed-clock math, DOM safety and timers, HTTP routes, CLI and the installed tarball. Run typecheck, build, Prettier and offline tests. Verify the live test exits 2 without opt-in. Production calls are excluded from this run.
