# Changelog

## 0.8.2 — board-first academy workspace and audio-first characters

- Removed the visible floating / bottom-right mini companion panel. Class Adviser selection remains in the top-right profile menu.
- Kept the selected character adviser as an audio-first assistant. The local adviser can speak short contextual chess observations; the opponent's adviser speaks only when a received chat message arrives.
- Added distinct generated sound effects for moves, captures, check, checkmate and undo. SFX and voice can be toggled independently in the top bar.
- Passed selected character identity through LAN presence, LAN challenge responses, mobile-browser registration and online-room chat/player data so side portraits and opponent chat voices use the selected character.
- Added the supplied Classroom of the Elite quote collage as the first-run main-campus lobby wallpaper; retained Ayanokoji and Arisu class wallpapers and class switching.
- Moved all board controls and status/connection information above the board. The board no longer has a stack of controls below it.
- Increased desktop board sizing and reclaimed mobile board width by tightening the portrait rails.
- Rebuilt mobile study navigation so Study tools / Guide & chat switches to a separate full-height, independently scrollable workspace instead of opening an overlay or clipping the analysis cards.
- Kept the intelligence cards independently scrollable and reorderable by drag-and-drop or up/down controls.
- Applied the selected application palette to board square colours.
- Kept the optional CSS 3D perspective effect on the standard 8×8 board.
- Preserved the no-board opening lobby until a new match or an unfinished match is started/resumed.
- Retained the experimental 2v2 Partner Relay mode and documented that it is a same-device alternating-turn format, not four-sided 4-player chess.
- Added Linux and Windows launch scripts and refreshed setup/deployment documentation.
- Corrected LAN peer registration to preserve each player's selected character identity.

## 0.8.1 — responsive layout and adviser identity propagation

- Fixed legacy mobile CSS conflicts for board rails and status rendering.
- Improved the independently scrollable study column and phone layout.
- Preserved character identities through mobile-browser and online match flows.

## 0.8.0 — match workspace reorganisation

- Added audio-first adviser foundation, player portrait rails, reorderable analysis panels and 2v2 Partner Relay prototype.


## v0.8.3
- Fixed landing/assessment lobby remaining visible after a match was started.
- Cleared the lobby's inline display state during the active-match transition.
- Explicitly toggled live board layout visibility and accessibility state.
- Added an explicit post-start visibility transition to the New Match action.
- Removed horizontal overflow from the academy lobby and constrained its content to the viewport.
- Updated the game subtitle to reflect the active match type.
