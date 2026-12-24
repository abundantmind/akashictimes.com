# Level JSON Key — canonical serializer legend

**Schema:** `akashic-level/1` · emitted by `serializeLevel()` (editor/index.html, ⌘ Serialize).
**This is the authoritative meaning of every character in a serialized level.**
Pairs with PAINTER-LAYER-MODEL.md (the 7-layer taxonomy) — that doc says *what the
layers are*; this doc says *what the bytes mean*.

---

## Top-level fields

| Field | Meaning |
|---|---|
| `schema` | `"akashic-level/1"` |
| `engineVersion` | integer — the engine this level was authored **and verified** against. Absent (or `null`) = `1`. See below. |
| `board` | `{rows, cols}` |
| `gemTypes` | colors in play — any of `red blue green yellow purple white` |
| `seeding` | `"random"` — every gem colour is seeded at start · `"pattern"` — the same, except cells that carry a gem-pattern number start alike (see `props.contents` … `pat`) |
| `layers` | the six cell grids (below) |
| `props` | HP companion maps (below) |
| `borders` | Layer 7 seam list — barriers, e.g. `[{"seam":"v:R3C4","type":"breakable"}]` (see below) |
| `objectives` | win conditions (below) |
| `flyover` | present only on flyover levels: `{axis:"x"|"y", viewRows, viewCols, stops}` |

## `engineVersion` — the pin

`serializeLevel()` stamps every save with the **running build's** `ENGINE_VERSION`
(editor/index.html), not the version the file arrived with: the engine that saved it
is the engine that verified it plays.

`loadLevelData()` **refuses** any level declaring a version this build does not play,
before it touches a single byte of board state, and tells the player to update. The
failure this prevents is the only one git cannot undo: a level authored under a later
engine being *silently misread* by an earlier one after a rollback. A marketplace
bundle that plays differently under a new engine was never immutable — and immutability
is the promise the money rides on.

**Bump `ENGINE_VERSION` only when a change alters how EXISTING data plays.** A new
mechanic that a level opts into through its own data (crates, clover, painted Inlets,
suds) is *additive* — one engine, no bump. See `project_engine_versioning`.

## The grids — `layers.*`

Each grid is `rows` strings of `cols` characters, row-major.

| # | `layers.*` | Char → meaning |
|---|---|---|
| 1 | `board`     | `#` active · `.` hole |
| 2 | `flow`      | `v` down · `^` up · `<` left · `>` right · `.` hole |
| 3 | `source`    | `I` inlet · `D` drain · `E` window Exit · `R` window Re-entry · `W` both (Re-entry + Exit in one cell) · `.` none/hole |
| 4 | `substrate` | `c` clover · `o` oil · `.` none/hole |
| 5 | `contents`  | `g` gem · `e` empty (starts gem-free) · `k` key · `a` egg · `t` tire · `x` crate · `f` Desert Fog · `h` Honey (lowercase — `H` is a Dragonfly) · `Z`/`z` Shedeh Zeer · `G` generator · `S H V A W` power-ups · `.` hole |
| 6 | `overlay`   | `B` chain (bind) · `L` leaf (shown as "cover") · `N` Natron (salt crust, 1-2 HP, over a gem/Ankh/power-up) · `.` none/hole |

**`.` convention:** *hole* in `board`; *hole-or-none* in flow/source/substrate/overlay
(a hole can't hold those). In `contents`, an active cell always emits a non-`.` char —
but **`e` (empty) is one of them**: an active cell that starts gem-free and fills only
after the first swap (`field.empty`). So `.` in `contents` = strictly a hole; `e` = an
*authored empty* cell. Essential from L14 on — the editor's **∅ Empty** brush paints it.

**Gem COLOR is not stored.** `g` = "a gem lives here"; the color is seeded at load
(random policy). Only the cell TYPE round-trips — this is what makes the fingerprint
and exact-dup detection work.

## `props` — HP companion maps (written only when hp > 1)

- `props.contents` — crate or tire HP, e.g. `{"R2C3":{hp:2}}` (absent = 1). A tire (1-3 HP) flows like a gem, can't be
  swapped or matched, loses one HP per detonation hit, and stops a Dragonfly beam (the tire takes the hit).
- `props.contents` — generator settings (always written for a `G` cell), e.g.
  `{"R2C4":{"gen":{"emit":"bomb","every":5}}}`. `emit` is the special (a PU id:
  `helicopter` Grasshopper · `bomb` Scarab · `rainbow` Akasha Ball · `rocket_h` /
  `rocket_v` Dragonfly ↔/↕ · `tire1` / `tire2` / `tire3` a tire with that many hits); optional `limit` =
  at most that many specials, then only gems (left out = no limit); `every` = N, 2–30, a CEILING. The generator drops into the
  cell its own `flow` arrow points at whenever that cell is empty: gems, plus one `emit`
  per cycle on a random drop from the 2nd to the Nth (always by the Nth). Permanent — never damaged, never counted as a crate. The drop counter is
  runtime-only (every play starts at 0). Added 2026-09-29 for Township 26–50.
- `props.contents` — Shedeh Zeer jars (written only when not 8), e.g. `{"R1C1":{jars:6}}`. A Zeer is a **2×2** Block:
  `Z` marks its top-left cell and `z` its other three (right, below, below-right). A `z` that no `Z` claims is dropped on load.
- `props.contents` — gem pattern number on a `g` cell (written only for marked cells), e.g. `{"R2C2":{pat:1},"R2C3":{pat:1},"R5C0":{pat:2}}`.
  Numbers run 1–6. Every cell with the same number starts the **same colour**; different numbers start **different colours**; the colours
  themselves are dealt fresh from `gemTypes` on every start, so the file never names a colour. Unmarked gem cells stay random. Use it to
  guarantee an opening move on a tight board. Three of one number in a row (or a 2×2) would be a match before the first move — the editor warns.
- `props.overlay`  — chain/leaf/Natron HP (omitted = 1), e.g. `{"R1C1":{hp:2}}`
- `props.source`   — window pair numbers (written only when the level has windows), e.g.
  `{"R8C2":{"pair":3},"R0C8":{"pair":3}}`. WINDOWS are always 1:1: a piece resting in the
  `E` Exit leaves through it and comes out of the `R` Re-entry with the same pair number.
  An Exit's flow points into a hole or off the grid; a Re-entry's upstream is a hole or off
  the grid (the editor enforces both, and refuses to save a half-built pair). Keys ride
  through windows; they're collected only at a dead end. Added 2026-10-07 (Bundle 2).
  **`W` = both mouths in one cell** (2026-12-05, Township L58): a cell with a hole (or the
  edge) both upstream and downstream can be a Re-entry AND an Exit at once — pieces arrive
  through one window and leave through another. Its props carry both numbers:
  `{"R4C5":{"pair":2,"entry":1}}` = Exit 2 + Re-entry 1. The two numbers must differ.

## `objectives`

- `{type:"collect", gem:"<color>", count:N}`
- `{type:"collect", item:"key"|"egg", count:N}`
- `{type:"plant", obstacle:"clover", count:N}`
- `{type:"clear", obstacle:"crate"|"tire", count:N}` — counted when one is fully destroyed (a dented tire/crate doesn't count)
- `{type:"detonate"|"create", pu:"<power-up>", count:N}`

`moveLimit` is **not** a field — no purpose in Akashic Swaps (Jed 2026-07-31).

---

## Open canonicalize decisions (Jed's call)

1. **Power-up letters map to LEGACY engine ids.** Mapping CONFIRMED (Jed 2026-08-01):

   | Letter | Internal id | Game PU |
   |---|---|---|
   | `S` | helicopter | Grasshopper |
   | `H` | rocket_h   | Dragonfly (horizontal) |
   | `V` | rocket_v   | Dragonfly (vertical) |
   | `A` | bomb       | Scarab |
   | `W` | rainbow    | Akasha Ball |

   4 branded PUs — **Dragonfly has two orientations (H + V)**, which is the "5 ids".
   OPEN: whether to re-letter to a brand-derived alphabet so the bytes read true
   (same cleanup class as dropping `moveLimit`). Jed's call before the loader locks.

2. **Borders (Layer 7)** — barriers on SEAMS between two active cells. `seam` = `v:R#C#`
   (the seam on that cell's RIGHT) or `h:R#C#` (the seam BELOW it); `type` = `breakable`
   (YELLOW) or `unbreakable` (BLACK/YELLOW CANDY STRIPE). Rules (Jed 2026-10-07/08): gems
   never flow or swap across a barrier; matches count through it and never damage it; a
   detonation that clears the cells on both sides of a YELLOW barrier breaks it and keeps
   going; striped barriers are permanent and never stop a blast. Gems slide diagonally
   round the END of a barrier; a barrier line through a corner seals it.

   **A spring gives way to the river (2026-12-23):** an `I` whose neighbour flows INTO it and holds a piece that
   can move lets that piece in first, and makes a new gem only when nothing is waiting. A barrier on that seam
   shuts the neighbour off, so a dammed spring runs as usual.
   **Looks for one level (never rules):** `"keys":"swans"` draws Ankhs as swans (the file still says `k`),
   `"ground":"water"` draws the cells as water, `finale.star:"swan"` sends up swans.
   `"zeers":"cows"` draws Zeers as cows and jars as pails of milk; `finale.star:"maid"` sends up milkmaids.
   `"keys":"ladies"` draws Ankhs as ladies, `"hoppers":"lords"` crowns the Grasshoppers, `"tires":"drums"` draws tires as
   drums, `"paint":"gold"` draws clover as gold; `finale.star` also takes `lady`, `lord`, `piper`, `drummer`. Left out = ordinary.
   **`"music"`: the level's own win tune (2026-12-24).** `{"bpm":100,"notes":"Bb4:0.5 C5 R:0.5 F4:3"}` plays in place
   of the firework sounds when the level is won; the fireworks still show. A note is `NAME` + octave 1–7 + `:beats`
   (`#`/`b` = sharp/flat, `R` = rest, no length = 1 beat; up to 64 notes, bpm 30–300). A mistake = ordinary fireworks.

3. **`seeding`** is `"random"`, or `"pattern"` when any gem cell carries a pattern number
   (`props.contents.R#C#.pat`). The adversarial color policy (Painter Layer Model meta) is a
   future value, not yet emitted.
