# STRATAGEM 0.8.2 — Elite Academy Design System

This design system applies the *Classroom of the Elite*-inspired visual direction across the complete STRATAGEM application. It is an original interface treatment inspired by the anime's academic hierarchy, student dossiers, class identity, restrained luxury and psychological-strategy atmosphere. It does not reproduce an official anime UI or use unlicensed character artwork as interface assets.

## Product design principles

1. **Academy terminal, not a generic chess dashboard.** Every workspace should feel like a student research terminal inside a competitive school environment.
2. **Hierarchy through information.** Class, identity, match record, opening, evaluation and move history are presented as organised student / match dossiers.
3. **Chessboard remains primary.** The board must never be covered by assistant avatars, floating alerts, drawers or tooltips.
4. **Host and player are different roles.** Administration, archive management, campus discovery and external-match controls belong to the host workspace. A guest/player sees a focused match session.
5. **One bounded workspace.** The application shell uses the screen height. On desktop the board/control column and intelligence column scroll independently; on mobile the game workspace scrolls internally and the Guide & chat drawer reveals supporting panels.
6. **Readable before decorative.** Larger action targets, high-contrast labels and short motion cues take priority over dense decoration.
7. **Audio-first adviser.** The selected class adviser speaks tactical observations; the opponent adviser speaks only received chat messages. A floating companion panel is not part of the match screen.
8. **Bounded study cards.** The intelligence column has its own scrollbar. Cards can be reordered by drag-and-drop or by the up/down controls; mobile opens the study cards as a separate full-height view.
9. **Offline assets.** Fonts are system stacks; wallpaper and portraits are local files. Core screens do not require a CDN or remote font service.

## Core palette — Elite Academy

| Token | Value | Role |
|---|---|---|
| Night | `#090D13` | Main application background |
| Night 2 | `#111820` | Header and base surfaces |
| Night 3 | `#1B252F` | Cards and panels |
| Night 4 | `#293440` | Raised controls and hover surfaces |
| Oxblood | `#8F303B` | Primary action / class signal |
| Oxblood deep | `#63212B` | Primary button depth |
| Brass | `#C6A46B` | Borders, labels and insignia accents |
| Ivory | `#F0E7D9` | Light text and board light squares |
| Sage | `#7E8981` | Board dark squares and secondary status |
| Muted | `#A39B91` | Supporting copy |

The academy palette is the first-run default. The previous Lime & Slate theme remains available as **Original**.

## Complete selectable themes

- **Elite Academy:** charcoal, oxblood, ivory and brass. The default theme for the complete product.
- **White Room:** near-monochrome black, grey and white with a restrained crimson signal colour.
- **Arisu:** warm ivory, muted rose and plum, based on the softer visual treatment of the supplied Arisu wallpaper.
- **Original:** the previous STRATAGEM Lime & Slate palette.
- **Ember:** graphite, warm clay and muted copper.
- **Arctic:** deep blue, ice and steel.
- **Forest:** forest green, warm cream and copper / brass.

The **Appearance** control in the top bar opens a theme selector. A selected theme is applied to the full application and saved in local browser storage.

## Typography

- **Display / page headings:** Georgia or the system serif fallback. Used for section titles, dossier names and high-level assessment values.
- **Interface / controls:** system sans-serif stack. Used for navigation, buttons, field labels, tables and helper copy.
- **Eyebrows / metadata:** uppercase, letter-spaced sans-serif, used sparingly for class, room, match and status labels.
- **Numerical data:** tabular numerals where possible for clocks, evaluations, move counts and IDs.

Do not reduce body copy to tiny decorative text. Supporting descriptions should remain legible at ordinary laptop and phone viewing distances.

## Surfaces and components

- **Navigation:** compact academy terminal navigation with a clear active-state bar, class accent and consistent icon geometry.
- **Student dossier:** class, role, status and identity grouped into a single profile card.
- **Panels:** dark, restrained surfaces with subtle brass borders and short metadata headers.
- **Primary actions:** oxblood fill with a brass edge and high-contrast ivory text.
- **Secondary actions:** quiet outlined surfaces; icon and text share one hit target.
- **Dialogs:** centered, bounded overlays. Long content scrolls inside the dialog, never behind it.
- **Notifications:** short, non-blocking messages. Tactical assistant messages stay in the adviser card, not on top of the board.
- **Piece inspection:** right-click on desktop and long-press on touch devices open a profile / learning card.

## Layout and responsive behaviour

### Desktop

- App shell: full viewport height with a fixed top bar and bounded sidebar / main workspace.
- Tactical room: board and its controls occupy the left work column; evaluation, opening intelligence, notation, piece reference, chat and the adviser occupy the right intelligence column.
- Board column and intelligence column have independent vertical scroll containers. A tall analysis panel must not extend or clip the entire page.
- The companion is a normal card in the intelligence column. It is not fixed to the viewport and cannot cover the board.

### Mobile

- Fixed top bar and compact horizontally scrollable workspace navigation.
- The tactical board and board controls remain in the primary workspace flow.
- The **Guide & chat** action reveals the supporting analysis panels in the same scrollable workspace below the board. It is not a floating panel over the chessboard.
- Buttons, select controls and board targets use larger touch areas. The board scales to the available viewport width.
- Long archive, vault and online-match content scrolls inside its own section container.

## Companion behaviour

The adviser is optional and can be disabled. Its visual body can use a subtle idle / thinking animation, but its reserved layout position does not move. The user can choose a personality and commentary frequency. Check, capture, danger and reconnect messages appear in the adviser card and remain visible long enough to read. The adviser never plays a move or takes control of the chessboard.

## Host and player views

The host view contains the full administration and study workspaces: Strategy Archive, Match Vault, Campus Network and External Matches. The player view removes those portals and focuses on the live board, status, piece guide, move information, chat, export and optional adviser. A guest should not see the host's administrative navigation merely because both use the same web application.

## Artwork and local asset policy

- The supplied Ayanokoji red/black wallpaper and Arisu wallpaper are retained in `assets/wallpapers/` and used in student identity / adviser contexts.
- Character portraits are not cropped or generated from the supplied quote collage. The app displays initials and expected filenames until the user places transparent PNGs in `assets/characters/`.
- Use `CHARACTER-PORTRAIT-FILES.md` for the complete roster and exact filenames.
- Keep assets local so the academy UI and character selector continue to work offline.

## 0.8.2 match workspace rules

- The default opening view is the academy lobby with the supplied general Classroom of the Elite wallpaper. The chessboard remains hidden until a new match or a saved unfinished match is opened.
- Class selection can change the lobby atmosphere. The Ayanokoji and Arisu wallpapers remain associated with their class environments.
- In a match, the selected player adviser and opponent adviser portraits occupy left and right rails beside the chessboard. Portrait PNGs are optional local assets.
- Match status, connection indicators and all board actions sit above the board. No action strip is placed underneath it.
- The right intelligence column scrolls independently on desktop and tablet. On mobile, the Study tools / Guide & chat action switches to a separate scrollable study workspace so it cannot cover the board.
- The board colours follow the active Appearance palette. The optional 3D view is a perspective effect on the same legal 8×8 board, not a separate 3D engine.
- Move/capture/check/checkmate sounds are generated with Web Audio. Spoken lines use the voices installed in the user's browser or operating system; voice availability and quality vary by device.
