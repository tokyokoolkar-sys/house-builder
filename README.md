# House Builder

A house builder that runs in the browser. Draw walls and rooms on a lot, add doors, windows, floors, roofs, columns and stairs, stack levels, and give every surface a finish and colour.

Built with React 19, three.js (React Three Fiber), Vite 8 and TypeScript.

## Install

You need [Node.js](https://nodejs.org) 20.19 or newer (22.12+ also works) and npm.

```powershell
git clone https://github.com/tokyokoolkar-sys/house-builder.git
cd house-builder
npm install
```

## Run

```powershell
npm run dev
```

Then open <http://localhost:5190>. Your house is saved in the browser as you work.

## Other commands

| Command | What it does |
|---|---|
| `npm run build` | Type-checks and builds a static site into `dist/` |
| `npm test` | Runs the tests (Vitest) |
| `npm run typecheck` | Type-checks without building |
| `npm run lint` | Runs ESLint |

## Controls

| Input | Action |
|---|---|
| `1`–`0` | Tools: Select, Wall, Room, Door & window, Floor, Roof, Paint, Column, Stair, Shape |
| `M` | Measure between two points |
| `N` | Railing tool (click points, double-click or `Enter` to finish) |
| Left drag / click | Use the current tool |
| Right drag | Orbit the camera |
| Middle drag | Pan |
| Scroll | Zoom |
| `T` | Plan view (flat, from above; again for Orbit) |
| `W` `A` `S` `D` | Slide the camera across the lot (`Shift` to move faster) |
| `Q` / `E` | Lower / raise the camera (`Shift` to move faster) |
| `C` | Cycle wall cutaway |
| `PageUp` / `PageDown` | Go up or down a level |
| `Delete` | Delete the selection |
| `Ctrl+Z` / `Ctrl+Y` | Undo / redo |
| `Alt` held while placing or dragging | Nothing snaps: it goes by the centimetre, and what moves by steps takes the fine step |
| `Alt` + click with Paint | Pick a finish up |
| `Esc` | Cancel the current drawing |
| Stair: press, then drag the way it climbs | Place a stair (`R` turns it, `Shift` places more than one) |
| Digits, `.`, `x` while drawing | Type a size (`4.2` for a wall, `4x3` for a room); `Enter` places it |
| `H` / `L` | Hide / lock the selection (the "Hidden" list in the top bar brings them back) |
| `V` | View mode (look only); the top bar also has Elevation and Walk |
| `←` / `→` | Elevation: turn to the next side of the house |
| Walk: click a floor, then `W` `A` `S` `D` or arrows | Walk at eye height (`Shift` to run); drag or click to look; `Esc` to leave |

The design decisions for each version are in [SPEC.md](SPEC.md).
