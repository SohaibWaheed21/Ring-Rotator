# UI plan

How the game looks and how the UI presents it. Builds on gameplan Section 9 (UI) and
milestone M7. Decided with the developer on 2026-11-28; open points are marked (?).

## 1. Themes: one per ten levels

Every block of ten levels has its own theme, and the UI makes the theme visible.

| Levels | Theme | Status |
|---|---|---|
| 1-10 | **Brand**: bright toy colours on a soft sky with polka dots; one day from morning (level 1) to sunset (level 10) with the sun crossing the sky, drifting clouds, a cloud poof and sparkles where a ring breaks | built (M7; sky extras 2026-12-07) |
| 11-20 | **Whispering Woods** (Forest): leafy greens with drifting leaves, berry and flower colours | built (M7) |
| 21-30 | **Frosty Peaks** (Ice): frosty blues with snowflakes, warm and jewel colours | built (M7) |
| 31-40 | **Coral Reef**: the first dark theme. Deep teal water with light rays and bubbles, glossy pearl-finish rings with little pearls, a seabed frame (sand, coral, seaweed), rising bubbles instead of gusts, dark panels with light text, an underwater music tone | built (2026-12-06) |
| 41+ | more themes, one per ten levels | later |

Brand is shown to players as **Sunny Sky**. Backdrop patterns are inline SVG tiles (no image files).

### What a theme changes
- **Backdrop**: background colour or gradient, and optional decoration around the board
  (leaves for Forest, frost for Ice). It is decoration only: it never gets in the way of input
  or hides a ring.
- **Ring palette**: the five ring colours (`c1`..`c5`), plus pin, rod and clamp colours, all
  picked to read clearly on that backdrop.
- **Frame** (`frame`, src/ui/frames.ts): decorated screen edges on all four sides, on phones and
  desktop alike: a hedge of bushes with berries and flowers for Whispering Woods, a wall of ice
  blocks for Frosty Peaks; none for Sunny Sky (a cloud frame was tried 2026-12-07 and dropped: it read like the frost wall); instead a sun peeks in at the top-right and, on a gust, clouds drift past behind the board. Drawn as small inline SVG tiles repeated along each
  edge; framed themes fit the board with a wider margin so rings stay clear of it.
- **Ring finish and decorations** (`finish`): Sunny Sky glossy plastic; Whispering Woods painted
  wooden rings (wood grain) with leafy sprigs; Frosty Peaks pale frosted rings (sparkle streaks,
  sharp glints) with ice crystals. Decorations grow into the ring's empty middle, turn with the
  ring and never touch the rules. Ring colours stay distinct in every theme (pins use them).
- **UI accents**: button colours, highlight, and level-complete panel, through CSS variables.
- **Breaking apart** (Effects.ts): big, outlined pieces (30 per ring, about a second in the air) in
  every theme. Sunny Sky rings burst into flat plastic plates; Whispering Woods rings
  break into wooden chunks and splinters (bare wood and painted pieces) with a few leaf bits; Frosty
  Peaks rings break into irregular chunks of ice (clear and tinted).
- **Breeze** (src/ui/Breeze.ts): in framed themes, gusts come at random intervals (5-13 s) and blow
  either way: a cool breeze in the forest (soft streaks, tumbling leaves) and an icy gust in the
  frost (bright streaks, flurrying snow). During a gust the hedge sways and the ice blocks shiver.
  Purely visual; off when the player prefers reduced motion, paused behind the main menu.
- **Sound** (M8, optional): a few theme-specific effects.

### What a theme never changes
- Rules, geometry or difficulty. A level plays the same in any theme.
- How readable the board is: every ring colour must stay distinct from the others and from the backdrop,
  and pins must stay visible.
- Originality: no art, colours or layouts from the reference game (gameplan 7.5, 9.3).

### The look (decided 2026-11-28)
A kids' game, so bright and friendly instead of the earlier 3D metal: glossy "toy plastic"
pieces (bright colour, soft highlight from one light, round shading) with a dark outline around
rings, rods, clamps and pin collars, inspired by flat picture-book diagrams. Chunky UI: white
rounded buttons and cards with a navy border and a solid drop shadow, rounded bold font.
Brand backdrop: sky blue to mint gradient with white polka dots (not the reference game's
beige paper; its exact colours are not used). Every theme keeps this look and changes the colours.

## 2. How the UI shows the theme
- **Level select** is grouped into chapters of ten. Each chapter shows its theme name and a
  small preview (colour swatch or mini backdrop). Locked chapters show their theme greyed out
  as a teaser.
- **HUD** uses the theme's accent colours; the level label can carry the theme name
  (for example "Forest · 14").
- **Entering a new theme** (finishing level 10, 20, ...): a short transition or title card
  announcing the new theme before the first level of the block.
- **Main menu** may use the theme of the player's current chapter as its backdrop (?).

## 3. Implementation sketch
- A `THEMES` table: one entry per chapter with its name, backdrop, ring palette and UI
  accents. A level's theme is `THEMES[Math.floor(levelIndex / 10)]`; past the end of the table,
  the themes repeat.
- Level files keep using palette keys (`c1`..`c5`, `pin`, `rod`, `clamp`), so a level never
  needs editing when its theme changes. `src/render/palette.ts` becomes the Brand entry.
- BoardView and the environment take colours from the active theme; the HUD sets CSS
  variables (`--accent`, `--bg`, ...) when the theme changes.
- The level editor can preview a level in any theme.

## 4. Order of work (M7)
1. Brand theme and the toy look (done).
2. Theme plumbing: `THEMES`, palette per theme, CSS variables (done).
3. Hint power-up (done). Main menu, chaptered level select, settings (sound and music saved for M8; vibration works), level-complete celebration, chapter title card (all done).
4. Forest, then Ice, each as one new `THEMES` entry plus its backdrop art (done).

## 4b. Power-ups (decided 2026-11-29)
- **Hint only** (smash and burst dropped). The bulb button in the top bar shows the stock.
- A hint makes the next useful piece pulse and, for a ring, puts a marker where its gap should
  go, with a one-line instruction. It follows the level's stored solution from the current board
  (src/engine/hint.ts); if that plan no longer works from here, it says so and costs nothing.
- **Stock:** a new player starts with 2; +1 for every 5 levels finished for the first time
  (`START_HINTS`, `HINT_EVERY` in SaveManager). The level-complete screen shows "+1 hint".
- **Out of hints:** "Watch a short ad to get a hint?" (optional, never needed to progress). The
  ad goes through `PlatformAdapter.showRewardedAd()`; the local adapter grants it at once, real
  portal ads come in M9.

## 5. Open decisions
- The game's final name.
- Themes for chapters 5+ (levels 41-50, once those levels exist).
- Whether new mechanics should debut with a new theme (stop rods currently debut at level 12,
  the second theme) (?).
- Whether a theme also changes the music (M8).
