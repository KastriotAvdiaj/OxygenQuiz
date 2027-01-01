# 57. A revealed column is a move nobody scores

Date: 2026-12-29
Status: Accepted

## Context

In Host mode a class can get stuck: no Team can name a Column, and without it nobody gets near the
Final. The Teacher knows the answer but could only say it aloud, type it as a Team's Guess (giving that
Team points it didn't earn), or end the game.

[ADR 0020](./0020-an-associations-game-is-its-move-log.md) makes the move log the game, so whatever shows
a Column has to be in it, and a move kind in a stored log can't be taken away again.

## Decision

**`MoveKind.Reveal`**, Host mode only, names a Column. It is solved by nobody (`ColumnSolve.Seat` is null)
for 0 points, and its Tiles open for everyone.

- **The Final no longer collects it.** Its value is lost to every Team: a Final guessed with help is worth
  less than one guessed without.
- **The turn doesn't move**, and the turn clock restarts, since there is something new to read.
- **If it opens the last closed Tile while a Team still had to open one**, that Team's turn becomes the
  first of the endgame. Otherwise it could neither open nor guess.
- **It can be undone** like any other move (ADR 0025).
- **The Final can't be revealed.** That ends the game, and End game already shows the whole board.

## Consequences

- A solved Column may have no Seat. Whatever reads who solved it must handle null.
- Rejected: giving the points to the Team in play (rewards being stuck), or to the Final (then revealing
  everything first costs nothing).
