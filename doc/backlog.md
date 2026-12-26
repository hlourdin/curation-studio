# Backlog

One ordered list. IDs remain stable if priorities change. `P0` is needed for the first hosted editing increment; `P1` completes online publishing and product improvements; `P2` can wait. Entries below are proposed work, not implemented features.

| ID | Priority | Status | Work | Done when |
|---|---|---|---|---|
| V2-001 | P0 | done | Establish branch and documentation | v2 branch exists; `doc/` records scope, architecture, decisions, logging, backlog, and status; superseded root proposals are consolidated |
| V2-002 | P0 | blocked | Settle hosting and auth service | Stack is accepted and documented; provider ownership/settings inspection requires the owner's Supabase, Google, Spotify, and Vercel access |
| V2-003 | P0 | blocked | Create isolated hosted skeleton | Repository configuration is ready; creating the personal projects and URL requires provider credentials |
| V2-004 | P0 | in progress | Define schema, auth, and permissions | SQL, RLS, Google auth client, server authorization, and enrollment tooling are versioned; live policy denial tests remain |
| V2-005 | P0 | blocked | Reconcile and migrate v1 data | Dry-run passes for disk data (9 playlists, 260 tracks, 9 comments); active browser export and live database are unavailable here |
| V2-006 | P0 | blocked | Prove hosted comment editing | Revision-aware saves and local recovery are implemented; two-device proof requires the hosted database |
| V2-007 | P0 | in progress | Add export/restore and diagnostics | Versioned export/restore and bounded activity code exist; restore against an isolated live database remains |
| V2-008 | P1 | in progress | Make Spotify refresh safe online | Complete-pagination rejection, transactional merge, retained removals, and token refresh are implemented; real account validation remains |
| V2-009 | P1 | in progress | Prove hosted publication path | Exact release binding, idempotency, status confirmation, and prior-deployment retention are implemented; live Vercel proof remains |
| V2-010 | P1 | in progress | Deliver private preview and Publish | Authenticated Publish and status UI exist; hosted preview and owner acceptance remain |
| V2-011 | P1 | todo | Improve the editorial workspace | Search finds playlists/tracks/artists; metadata and featured-selection editing persist; shared preview rendering matches public output |
| V2-012 | P1 | todo | Improve public discovery and listening | Mobile/keyboard flows work; search excludes drafts; preview failures and rapid track changes have correct states; share links/metadata resolve |
| V2-013 | P1 | todo | Cut over after owner trial | Owner accepts v2; final content delta reconciled; restore and rollback rehearsed; production routing changed deliberately; existing playlist URLs remain valid |
| V2-014 | P2 | in progress | Automated Spotify playlist sync | Encrypted server token custody, per-playlist opt-in, locking, idempotent daily cron, and activity events are implemented; live cron and token-expiry validation remain |
| V2-015 | P2 | deferred | Decide portable ZIP export | Keep it with shared rendering or retire it based on actual need |
| V2-016 | P2 | deferred | Playback across page navigation | Establish whether uninterrupted listening justifies a navigation architecture change |
| V2-017 | P2 | deferred | Automated external backups | Add only after export/restore works and a free destination/retention policy is agreed |
| V2-018 | P2 | blocked | Batch web push announcements | Site public carries the Batch SDK, service worker at the site root, and opt-in; Studio exposes a per-track announce flag (`announce`, `announced_at` on `playlist_items`); after deployment confirmation an authenticated server function (pattern of `api/publish.js`) sends one Batch Campaigns API web-push per announced track (title, curation note, cover, deeplink to the static playlist page); a subscribed test browser receives it; repeated publish never re-notifies an announced track. Blocked until Batch account access (REST key, project key, web push option) is effective. Consequences: first third-party dependency on the public site; subscribers live in Batch; iOS only as installed PWA (16.4+) |
| V2-019 | P2 | deferred | Manual Instagram announcements | Owner posts manually from the Instagram app; no Meta API integration (professional account and app review required; declined) |
| V2-020 | P1 | done | Replace blocked Spotify `/v1/audio-features` source (`feature/camelot-bpm-sorting` review — CRITICAL) | ReccoBeats helper (`api/_lib/audio-features.js`), authenticated Vercel proxy (`api/audio-features.js`), Vite local middleware, and explicit UI error reporting implemented and verified live against ReccoBeats (`176/290` unique tracks matched, `0` failed batches) |
| V2-021 | P1 | done | Persist and backfill Camelot/BPM/Energy metadata on existing playlists (`feature/camelot-bpm-sorting` review — CRITICAL) | Studio-only Supabase migration (`20261226120000_playlist_item_audio_features.sql`) applied to `cplkymfifwejxxfmvoiz`; sync/metadata RPCs, `studio-data.js`, Studio auto + one-click backfill buttons, cron enrichment, backup restore, and `npm run backfill:audio` shipped (`67c4501`); production backfill populated `179/293` tracks across all 10 active playlists |
| V2-022 | P1 | done | Persist track sorting and drag-and-drop order in Supabase (`feature/camelot-bpm-sorting` review — CRITICAL) | Migration `20261226160000_reorder_playlist_items.sql` applied on `cplkymfifwejxxfmvoiz`; `saveTracksOrder` syncs playlist & item revisions and persists order on drag-and-drop and via the explicit "Enregistrer l'ordre" button |
| V2-023 | P1 | done | Fix Camelot sorting, missing-data placement, and `getRelativeKey` (`feature/camelot-bpm-sorting` review — HIGH) | `sortByCamelot` parses and sorts numerically (`1A`..`12B`); tracks without Camelot/BPM/Energy always sort last in asc & desc; `getRelativeKey` handles 1–12 including 3-char codes (`10A`–`12B`) |
| V2-024 | P1 | done | Preserve original track position when sorting (`feature/camelot-bpm-sorting` review — HIGH) | `playlistFromRow` loads `item.position`; temporary sorting in `applySort` does not overwrite `track.position`; clicking "Position" restores the saved order until explicitly saved |
| V2-025 | P1 | done | Fix audio player sync and drag-and-drop vs. comment editing (`feature/camelot-bpm-sorting` review — HIGH) | Global `playlistTracks` syncs on sort and drag reorder so Next/Prev match the visible order; dragging is scoped to `.track-drag-handle` and guards `textarea`/`input`/`button`/`a`; `dragleave` child flicker and `draggedTrackIndex === null` guard are fixed |
| V2-026 | P1 | done | Fix non-transitive comparators in grouped sorters (`feature/camelot-bpm-sorting` review — HIGH) | `sortByEnergyThenCamelot` and `sortByBPMThenCamelot` use deterministic `Math.floor(value / bandSize)` buckets with numeric Camelot tie-breaker and missing-last ordering |
| V2-027 | P2 | done | Escape metadata HTML and fix edge values (`feature/camelot-bpm-sorting` review — MEDIUM) | `getTrackMetadataHTML` escapes `camelot` with `escapeHTML` and preserves `energy === 0`; audio-feature ingestion normalizes unknown `key === -1` to `null` |
| V2-028 | P2 | done | Align sort/badge/drag styles with Lookbook tokens and WCAG AA (`feature/camelot-bpm-sorting` review — MEDIUM) | Badges use Lookbook tokens (`--ink`/`--paper`, `--paper-raised`/`--ink`, `--signal`) passing WCAG AA in light and dark themes; undefined `--font-sans` / `--fill-1` fixed to `--font-body` / `--paper-raised`; stray CRLF removed |
| V2-029 | P2 | done | Deduplicate sorting utilities and clean up dead code (`feature/camelot-bpm-sorting` review — MEDIUM) | Duplicate sort functions removed from `src/utils/camelot.js` (single source of truth in `src/utils/sorters.js`); unused imports and variables removed from `src/main.js` and `src/utils/sorters.js` |
| V2-030 | P2 | done | Add unit tests for Camelot, sorters, and audio-feature enrichment (`feature/camelot-bpm-sorting` review — MEDIUM) | `test/audio-features.test.js` and `test/camelot-sorters.test.js` cover Camelot mapping, `key === -1`/`null`, `getRelativeKey` (1–12), numeric Camelot/BPM/Energy/grouped sorting with missing values and `0`, and ReccoBeats enrichment |

## Delivery order

First usable increment: V2-002 through V2-007 — log in online, migrate existing content, save a comment safely, and retrieve it elsewhere.

Next: V2-008 through V2-010 — import and publish entirely from the browser. Investigate V2-009 early enough to adjust architecture before committing to a provider-specific implementation.

Then V2-011 and V2-012 improve both product surfaces. V2-013 is the owner-controlled release gate. There is no committed delivery date yet.

## Evidence

- V2-001, 2026-09-27: created `codex/v2-online-studio` from the existing `master` baseline; added the documentation set and updated its entry points. Application implementation and hosted resources remain unchanged. See [status](status.md).
- Foundation implementation, 2026-10-04: commits `f163658`, `c512c99`, and `e9bca4d` add the schema/RLS, hosted Studio adapters, migration/recovery tooling, safe Spotify flows, publication pipeline, cron, and tests. Local evidence: 7 tests pass; v2 and v1 builds pass; migration dry-run reports 9 playlists, 260 tracks, 9 comments, and no conflicts; dependency audit reports zero vulnerabilities.
- V2-020 & V2-021, 2026-12-26: commit `67c4501` replaces blocked Spotify `/v1/audio-features` with ReccoBeats via `/api/audio-features` and persists Studio-only audio features in `playlist_items`. Verified: `npm test` (15/15), `npm run build`, remote migration `20261226120000_playlist_item_audio_features.sql` applied on `cplkymfifwejxxfmvoiz`, live backfill populated `179/293` active tracks across 10 playlists (`0` failed batches).
- V2-022 through V2-027, V2-029 & V2-030, 2026-12-26: added `reorder_playlist_items` RPC (`20261226160000_reorder_playlist_items.sql`, applied on `cplkymfifwejxxfmvoiz`), fixed numeric Camelot/BPM/Energy/grouped sorting & `getRelativeKey`, preserved original track positions with explicit "Enregistrer l'ordre", synced `playlistTracks` with the audio player, scoped drag-and-drop to `.track-drag-handle`, deduplicated sorters, and added `test/camelot-sorters.test.js`. Verified: `npm test` (21/21), `npm run build`.
- V2-028, 2026-12-26: replaced hardcoded badge colors and undefined CSS variables (`--font-sans`, `--fill-1`) in `src/style.css` with Lookbook tokens passing WCAG AA in both themes and removed stray CRLF. Verified: `npm run build`, `npm test` (21/21).

For later completed work, append a short verification result or link to the commit/PR that contains it. Do not mark a hosted feature done based only on a local unit test.
