# End list for the user

(advisor, for the user, 2026-12-14) Things decided or left open while the user was away, to read when back. Each points to where its numbers are. Earlier end-list items still stand where DECISIONS and OBSTACLES say "end list".

## Decisions that are the user's

1. **Bounced light default.** It ships Off (the "Bounced light" row in the Sun popover, WebGPU and the New look only, stored per browser). Should it be On by default? See SPEC "v29" and DECISIONS "v29 ship decisions".
2. **Night with Bounced light On.** Rooms with no lamp lit are near black, and the outside of the house goes dark too: three's sky has no night light, and v28's night brightness was its hemisphere fill, which bounced light turns off. Options: a night sky term, or keep part of the fill. (OBSTACLES "v29 DDGI stages 2b, 2c, 2d".)
3. **Caustics.** Not built: invisible at default glass sizes with the real sun. Larger ribs (about 6-7 cm), or floor close to the pane, probably would show (computed, not measured). Build them for large patterns only? (DECISIONS "v30 caustics".)
4. **WebGPU default and the tablet remedy.** WebGPU is the default since v28; any tablet or browser that misbehaves: hand out `?renderer=webgl`.
5. **three-mesh-bvh** was added (exactly 0.10.1) for bounced light.
6. **No HDRI sky.** Poly Haven HDRIs were allowed, but a fixed sky image cannot follow the time of day or feed bounced light, so the drawn sky stays. (DECISIONS "v31 photo textures".)

7. **Photo textures brightness.** Photo brick, oak and shingle are scaled to look as bright as the drawn finishes, so the switch does not re-light the house. The alternative is the finish's true colour, which reads 10-27% brighter. Thumbnails and finish cards stay drawn. (SPEC "v31".)

8. **Filtered drawn normal maps.** To fix a WebGPU bug with photo textures, New's drawn bump maps are now smoothed for everyone. Mortar lines on a wall seen at a grazing angle read about 1.5% softer, and are steadier into the distance; nothing else measurably changes. Classic is untouched. (DECISIONS "v31 photo textures".)

9. **Raytraced glass (ROADMAP step 7).** Built 2026-12-15 as v35 "Traced glass", a setting under Bounced light, Off by default (SPEC v35). Not built in v35: tracing patterned or frosted glass (needs half resolution with temporal smoothing), glass on curved walls (draws as today), water and overlays in the rays.

10. **Depth on photo brick and roof tiles (parallax, POM).** Measured, not built. It is cheap (about 0.1 ms GPU) and safe, but the depth shows plainly only on a brick wall right next to the camera at a grazing angle and on the roof seen up from the eaves. At a normal standing pose it is only a little better, the roof tiles get small notches at their edges when seen very flat, and oak floors look worse. Option: build it for brick and roof tiles only, inside Photo textures, WebGPU only, about 326 KB more download; the notches are still open. Not tried: self-shadowing (bricks casting tiny shadows onto the mortar), the change most likely to make it read at normal distances. To try the spike: `git switch v33-pom`, put Poly Haven's 1k Displacement JPGs of red_brick_03, grey_roof_tiles_02 and wood_floor into `public/textures/photo/v1/` as `brick_disp.jpg`, `shingle_disp.jpg` and `oak_disp.jpg`, run it, open `?pom=1` in the New look with Photo textures On. (DECISIONS "v33 result".)

11. **Glass thickness shipped (v34).** Each window's Glass card has a Thickness group: Thin (old saves), Single, Laminated, Double, Triple, Block, Custom. New windows start as Double. Thin, Single and Laminated look alike, because the frame hides the glass edge; Double and Triple show their dark spacer, and Block shows mainly through its deeper glazing bars. Want Block to read more (a visible glass edge, or a block-joint pattern by default)? (DECISIONS "v34 result".)

12. **Parametric facades shipped (v36).** A wall face (Facade, then a pattern preset) or a freestanding Screen (Railing, Kind Screen) carries a repeated cell: Edit cell opens an isolated editor to build any cell from boxes, wedges, cylinders, prisms, panels and meshes; rules vary push, turn, tilt, size, leave-out and shade by a wave, a point, a curve, noise, height, distance to windows or an uploaded picture. My call: the Wave preset pushes 5 cm, not the 9 cm first planned, so a preset never raises its own "Hard to build" hint; the hint shows from about half the cell depth. Not in v36: SPEC "Not in v36". (DECISIONS "v36 tracks A-D merged", "v36 E2", "v36 verified whole".)

13. **v37 bar prototype (2026-12-16), waiting for the user to try it.** Branch `v37-proto` (worktree `../hb-v37-proto`, commits 4f59074 and ecb28f1, plus 2d392b3 (the tool bar without key numbers, from main 7491b5c), not merged), preview `hb-v37-proto` on 5208, open `/?bar`. Window, door and wall only, per DECISIONS v37 rounds 1 and 2. Choices made in it: the wall's Facade list edits the outside face (Side A when no side has a room); a bare thickness number is centimetres ("0.2" reads as metres); Up to roof is a toggle on the bar; the head arrow's label is the opening's height, not its head. Findings to settle in the spec: a list or the finish picker opens over the object when the bar has no room above; a wall's height label can slide under the top bar; the thickness arrow points at the camera from mid-wall, so its label can sit on a window there; the width label sits on the window's middle and, being a button over the canvas, takes a press there instead of the window (by construction, not tried); labels still overlap on a small, far window (the "farther hides" rule is not built); More's card still runs behind the tool bar (round 2 Q10 not built). (2026-12-18) v38's facade work (curved walls, wrapping) changes the pattern card that v37's facade panel replaces, so the two will conflict when v37 is built: move v38's controls into the panel then.
14. **Glass lens (2026-12-17), settled: the user kept tilt 0.05 and had it pushed to the live demo.** Patterned glass in New bends by the distance behind it, and each glass block shows its own piece (DECISIONS and SPEC "Glass lens"). Known: WebGL can pull a near object in at its outline; the unit's thickness no longer moves the view through patterned glass; old square block glass gets the lens too.
15. **The architect friend's reply (asked 2026-12-18), waiting.** The user sends him the live demo and a note (whether he had tried v36, one facade he tried to make and where he got stuck, one or two reference buildings or pictures). His list orders the facade version after curved walls and wrapping round a corner (DECISIONS "Facade round 4").

## Known misses and rough edges

- **Traced glass (v35) rough edges**, all with Traced glass On only:
  - a sun shadow seen in a traced reflection has a hard edge (one shadow ray), where the screen's shadows are soft;
  - looking through two windows in a row, the ground's grid lines are missing (the grid is not in the screen copy);
  - photo textures in traced hits are about 2% darker than on screen (their layer is shrunk in sRGB; fix in `textureLayers.ts` `read()`);
  - two glass meshes with the same pane key would share one pane record (counted in the proxy's `duplicates`; not seen in any house);
  - for 60 s after Traced glass goes Off, its panes stay in Bounced light's BVH (so a quick On again needs no rebuild); SPEC rule 7 holds from load and after that minute;
  - `GlassHost.queueRefresh` and its branch in `frame()` are unused (the switch marks per material).

- Closing a room's openings settles in 1.01-1.05 s with bounced light, about 50 ms over the 1 s line.
- Switching Bounced light On for the first time in a page: one frame of 44-50 ms (no margin on a slower GPU).
- The "Bounced light" label wraps onto two lines in the Sun popover.
- With bounced light On, a lamp's quick update follows a dragged fixture without a cap on its region.
- Dev only: a hot reload while bounced light is switching can leave a stale material class until a page reload; a compile that never settles keeps its copies.
- A full test run once failed with its output cut off; every rerun since passed. Watch for a timing test.
- **Parametric facades (v36) rough edges:** a mirrored screen puts its pushed and off-centre parts on the other side of the line (walls do the same); every copy turned or tilted at 20 000 copies takes 13-16 ms to judge per edit (unturned 0.6 ms); in New with Bounced light, white parts up close read washed out (as a plain white wall does); aluminium's brushed streaks barely show at 6 m.
- Bounced light's first build in a fresh browser blocks the page about 410 ms in roughly half the launches (about 16 ms in the rest); the live build does the same, so it is older than v36 (DECISIONS "v36 verified whole").
- Photo textures: Off keeps the loaded maps in memory for the page; stairs, membrane, lawn, water and glass stay drawn; ghosts and the selection glow show the photo; the brick's blue albedo sits at 1.98% against the 2% line.
- Bounced light On after load, 40-room house, photo On: one fix-round run showed one frame of 55-60 ms in 7 of 10 switches; my re-run on the merged build gave a worst of 38.6 ms with photo On and 38.4 ms with it Off, nothing over 50. Treat it as machine noise until seen again. The v33 spike's control run on code equal to main saw 50-70 ms frames at that switch (up to 6 over 50 ms), so the switch is borderline on this machine.
- Glass thickness: arched and round windows have no spacer. The "last used" thickness resets on reload. The card says "44 mm: 44 glass" for a Custom slab. A corner pair formed by moving a window can carry two different units until one half is edited. The thickness is set one window at a time (the app has no multi-selection).
- Now and then a load builds 8-10 more render pipelines than the next load of the same house (seen on main in v33 and on Thin glass in v34), so it is not from glass thickness. Harmless so far; watch it.
