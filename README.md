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
| `1`–`9` | Tools: Select, Wall, Room, Door & window, Floor, Roof, Paint, Column, Stair |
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
| `Esc` | Cancel the current drawing |

The design decisions for each version are in [SPEC.md](SPEC.md).
