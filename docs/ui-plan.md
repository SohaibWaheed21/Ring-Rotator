# UI plan

How the game looks and how the UI presents it. Builds on gameplan Section 9 (UI) and
milestone M7. Decided with the developer on 2026-11-28; open points are marked (?).

## 1. Themes: one per ten levels

Every block of ten levels has its own theme, and the UI makes the theme visible.

| Levels | Theme | Status |
|---|---|---|
| 1-10 | **Brand**: simple, our own brand colours and look | first; colours chosen in M7 |
| 11-20 | Forest (example) | planned |
| 21-30 | Ice (example) | planned |
| 31+ | more themes, one per ten levels | later |

Theme names beyond Brand are examples, not final (?).

### What a theme changes
- **Backdrop**: background colour or gradient, and optional decoration around the board
  (leaves for Forest, frost for Ice). It is decoration only: it never gets in the way of input
  or hides a ring.
- **Ring palette**: the five ring colours (`c1`..`c5`), plus pin, rod and clamp colours, all
  picked to read clearly on that backdrop.
- **Material feel** (optional): metal roughness and lighting tint per theme (for example frosted rings on Ice).
- **UI accents**: button colours, highlight, and level-complete panel, through CSS variables.
- **Sound** (M8, optional): a few theme-specific effects.

### What a theme never changes
- Rules, geometry or difficulty. A level plays the same in any theme.
- How readable the board is: every ring colour must stay distinct from the others and from the backdrop,
  and pins must stay visible.
- Originality: no art, colours or layouts from the reference game (gameplan 7.5, 9.3).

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
1. Brand theme: two or three mockups of brand colours and backdrop; the developer picks one.
2. Theme plumbing (`THEMES`, palette per theme, CSS variables) using Brand only.
3. Main menu, chaptered level select, settings, level-complete screen, all themed.
4. Forest, then Ice, each as one new `THEMES` entry plus its backdrop art.

## 5. Open decisions
- Brand colours and the game's final name (M7 mockups).
- Names and art for themes after Brand.
- Whether new mechanics should debut with a new theme (stop rods currently debut at level 12,
  the second theme) (?).
- Whether a theme also changes the music (M8).
