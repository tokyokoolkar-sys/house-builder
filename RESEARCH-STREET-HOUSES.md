# Research: neighbour-house styles, procedural building techniques, street cross-section

Compiled 2026-12-20 for the house-builder street generator.

## Read this first: how much is sourced

Web access was patchy. NACTO, the DfT *Manual for Streets* PDF, MUTCD and britannica.com all refused or timed out. I did not read the primary text of those. Numbers I cite from them come from search-result snippets and are marked **(snippet)**.

- **sourced** = I opened the page or document and it says this. The URL is given.
- **(snippet)** = seen only in a search-result summary of the page. Verify before relying on it.
- **heuristic** = a generator number I chose from common architectural practice, with no citation. This covers almost every numeric style parameter in Part 1: pitch, eave depth, window-to-wall ratio (WWR) and footprints. No authoritative page gives them, so treat them as tunable defaults.
- **unsourced** = could not source it at all.

Style *characteristics* (flat roofs, materials, glazing) are sourced to Wikipedia pages I fetched. They are tertiary sources. I found no primary pages.

---

## Part 1. House styles as generator parameters

### 1.0 Conventions

- Units are metres and degrees. Pitch is quoted as degrees, with rise:12 in brackets where traditional. For example 4:12 ≈ 18.4°, 6:12 ≈ 26.6°, 8:12 ≈ 33.7°, 12:12 = 45°.
- WWR is the glazed area divided by the facade area, per elevation. The street-facing elevation is usually lower than the garden-facing one.
- Storey height defaults: 2.7 m floor-to-floor (2.4 m clear), 3.0–3.3 m for the double-height rooms of modern styles. All **heuristic**.
- Eave overhang is measured horizontally from the wall face.
- Lot and footprint numbers assume a suburban plot of roughly 12–20 m frontage. All **heuristic**.

### 1.1 Summary table (one row per style)

| # | Style | Massing | Storeys | Footprint (w×d, m) | Roof | Pitch ° | Eave (m) | Windows | WWR |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Contemporary minimalist modern | 2–3 stacked/offset boxes, upper box cantilevers 1–3 m over lower | 2 (1–3) | 10–16 × 9–14 | flat, parapet; thin edge slab | 0–3 (flat, 1–2% fall) | 0.3–1.2, thin plate edge | floor-to-ceiling panels, one big corner/slot window; blank wall panels | 0.30–0.45 |
| 2 | Mid-century modern (US, 1945–70) | single long low bar, or L; carport as an extension of the roof | 1 (split-level 1.5) | 14–22 × 8–11 | flat, low-pitch gable, butterfly, shed | 0–15 (butterfly ±10) | 0.9–1.8 | floor-to-ceiling glass wall to garden, clerestory band, small street-side windows | 0.25–0.5 (garden side 0.6+) |
| 3 | Brutalist (residential) | heavy stacked blocks, repeated modules, projecting volumes | 2–4 | 9–15 × 9–14 | flat; roof edge as a thick concrete fascia | 0–5 | 0–0.5 (parapet/fascia, no eave) | deep-set punched openings, vertical slots, concrete frames | 0.12–0.25 |
| 4 | Bauhaus / International Style | cubic volumes, asymmetric, one stair or glazed cylinder; flat roof terrace | 2–3 | 9–14 × 8–12 | flat | 0–2 | 0–0.4 (thin cantilever slab canopy) | horizontal ribbon windows, corner windows, steel frames | 0.25–0.40 |
| 5 | Scandinavian modern (gable "barn") | single elongated gable box, optional lower gable or flat annex | 1.5–2 | 6–9 × 10–18 | steep symmetric gable | 30–45 | 0.15–0.6 (flush verge) | few large punched windows, one full gable glazing, black frames | 0.15–0.30 |
| 6 | Tropical modern (Indonesia / Bali / SE Asia) | 2–3 pavilion boxes round an open court or pool; deep verandah | 1–2 | 12–20 × 10–16 | broad hip or gable on timber/steel; sometimes green flat roof | 20–35 (hip); 3 (flat) | 1.2–2.5 | louvres, open vents, sliding/pivot full-height panels; screens | 0.30–0.55 (shaded) |
| 7 | Japanese contemporary minimalist | tight white/dark box, or small offset boxes, often on small lots | 2–3 | 5–9 × 7–12 | flat, or low mono-pitch / shallow gable | 0–15 (mono 5–15) | 0.2–0.9 | one large slot or square window, deep reveals, slit windows | 0.10–0.30 |
| 8 | Mediterranean / Spanish | 1–2 volumes in L or U around courtyard; towers/chimneys as accents | 1–2 | 12–20 × 9–14 | hip or gable, clay barrel tile | 18–27 (4:12–6:12), shed/flat parts | 0.4–0.9 | punched, arched openings, deep-set, wood shutters, wrought-iron grilles | 0.10–0.20 |
| 9 | Desert modern | long low bar + garden walls; carport under roof plane | 1 | 15–25 × 8–12 | flat, or low butterfly/shed | 0–10 | 1.0–2.5 | glass walls under deep overhang; breeze-block screen walls | 0.25–0.45 |
| 10 | American craftsman / traditional suburban | rectangular main box + front porch + dormer or side wing | 1.5–2 | 9–14 × 8–14 | low gable (front or side), occasional hip | 18–30 (4:12–7:12) | 0.5–1.0, exposed rafters | double-hung windows in pairs, multi-pane over single pane | 0.15–0.25 |
| 11 | Extra: Mid-century ranch / suburban hip | long single-storey L with attached garage | 1 | 14–22 × 9–13 | hip or low gable | 15–25 | 0.5–0.9 | picture window plus small flanking windows | 0.12–0.22 |
| 12 | Extra: Modern farmhouse / gable-and-wing | 2 gable volumes at right angles, full-width porch | 2 | 10–16 × 9–13 | steep gable, standing-seam roof | 30–40 | 0.3–0.6 | tall narrow double-hung, black frames | 0.15–0.25 |

All numbers in the table are **heuristic**. Qualitative descriptors are sourced in 1.2.

### 1.2 Details, palettes and sources per style

#### 1. Contemporary minimalist modern

- **Details**
  - Cantilevered upper box over a recessed ground floor.
  - Thin roof edge. Recessed or flush garage door in a timber or dark panel.
  - Frameless glass corner. Slim louvre or timber slat screen. Concealed gutters.
  - Few materials per elevation (2 maximum).
- **Palette**
  - Off-white render, RAL 9003-ish (#F2F0EB).
  - Charcoal metal cladding (#3A3C3F).
  - Warm timber slat (#A87C52).
  - Dark glazing frame (#1E2022).
  - Pale concrete (#B9B7B1).
- **Source**: the cantilever example is the "14-foot cantilevered section" of the Hoke House, noted in the Wikipedia article on mid-century modern (cedar cladding, glass). https://en.wikipedia.org/wiki/Mid-century_modern. The rest is **heuristic**.

#### 2. Mid-century modern (US, 1945–1970)

- **Sourced** (https://en.wikipedia.org/wiki/Mid-century_modern):
  - Popular roughly 1945–1970.
  - Flat rooflines are typical.
  - Alexander homes in the Coachella Valley have "low-pitched roofs, wide eaves".
  - Floor-to-ceiling windows and glass walls.
  - Post-and-beam construction, so walls can be glass.
  - Exposed ceilings and beams.
  - Homes are very wide with a low footprint, with open plans.
  - Walls partly brick or partly glass.
- **Details** (**heuristic**)
  - Carport or garage as an extension of the roof plane.
  - Breeze-block privacy screen at the entry.
  - Exposed post-and-beam ends and a tall chimney (stone or brick).
  - Clerestory strip under the roof edge.
  - Butterfly or folded roof.
  - Entry courtyard.
  - Horizontal board siding.
- **Palette**
  - Redwood or cedar siding (#8C5A3A).
  - Painted post-and-beam (#2B2B2B, or teal/orange accents #3C8F8B / #D9782D).
  - Stone or brick veneer (#A58B6F).
  - Glass.
  - White stucco panel (#EDEAE2).

#### 3. Brutalist (residential)

- **Sourced** (https://en.wikipedia.org/wiki/Brutalist_architecture):
  - Bare, unpainted concrete or brick, with steel, timber and glass.
  - The palette is mostly monochrome.
  - Board-formed concrete keeps the grain of the timber formwork.
  - Angular, geometric, heavy forms.
  - Repeated modular units grouped into a whole.
  - Structure and services shown on the exterior.
  - Projecting volumes.
  - Residential examples: Park Hill (Sheffield), Alexandra Road Estate (London), Robin Hood Gardens (London, demolished 2017), Villa Göth (Uppsala).
- **Details** (**heuristic**)
  - Board-marked concrete texture (horizontal boards ~0.15 m).
  - Exposed concrete lintels.
  - Window reveals 0.3–0.5 m deep.
  - Projecting window boxes.
  - Chunky stair or chimney tower.
  - Dark timber door.
- **Palette**
  - Board-formed concrete (#8F8D88).
  - Raw brick (#7A5C4A).
  - Dark steel (#2A2D30).
  - Weathered timber (#6F5A44).
  - Smoked glass.
- **Practicality note**: a house-scale brutalist form is rare on residential streets. Use it sparingly, or as a stronger version of style 1.

#### 4. Bauhaus / International Style

- **Sourced** (https://en.wikipedia.org/wiki/International_Style_(architecture)):
  - Flat surfaces without ornament, often alternating with glass.
  - The 1932 MoMA principles call for "regularity in the facade" and reject ornament and colour.
  - Haus am Horn (Weimar, 1923, Georg Muche) was the first building entirely on Bauhaus principles.
  - Gropius's Bauhaus building in Dessau dates from 1925–26.
  - Tel Aviv's "White City" has over 4,000 such buildings and is a UNESCO site (1994).
- **Details** (**heuristic**, standard Modern Movement vocabulary, not confirmed from the page):
  - Pilotis (slim columns lifting the upper box).
  - Roof terrace with a railing.
  - Corner windows.
  - Cylindrical stair bay.
  - Balcony with a tubular rail.
  - Thin canopy over the door.
- **Palette**
  - White render (#F4F2EC).
  - Light grey (#C9C7C1).
  - Black steel window frames.
  - Primary-colour accent (door or rail) (#C8372D / #2C5F9E / #E2B93B).
  - Glass.

#### 5. Scandinavian modern (gable "barn" house)

- **Details** (all **heuristic**):
  - One elongated gable volume.
  - Roof and wall clad in the same material.
  - Flush verges with no eave on the gable end.
  - Black or dark timber, or white-painted board.
  - Large glass gable.
  - Deep porch cut into the corner.
  - Flue.
  - Lower annex or a carport in the same cladding.
- **Palette**
  - Black-stained board-and-batten (#1F1F1F).
  - Pale larch or pine (#C9A878).
  - White-painted board (#EDEAE3).
  - Standing-seam grey roof (#4A4E52).
  - Glass.
- **Source note**: the Wikipedia Nordic architecture page returned a 404, so there is no source for these. This is the style most usable for the "barn" silhouette. The gable range of 30–45° is **heuristic**.

#### 6. Tropical modern (Indonesia / Bali / SE Asia)

- **Details** (all **heuristic**):
  - Wide hip roof on slim columns, over an open verandah (teras).
  - Lattice or timber louvre screens (roster, kisi-kisi).
  - Open-air living pavilion.
  - Pool or water court.
  - Raised plinth 0.3–0.6 m.
  - Cross-ventilation openings above doors.
  - Planting.
- **Palette**
  - Dark teak or ironwood (#4E3524).
  - Natural stone (paras/andesite) (#8A8579).
  - White limewash (#EFEDE6).
  - Clay or dark concrete roof tile (#7A3B2A / #3A3B3D).
  - Green screen.
- **Source**: unsourced. I found no authoritative page. For Indonesian lot context, see Part 3.

#### 7. Japanese contemporary minimalist

- **Details** (all **heuristic**):
  - Narrow lot.
  - Small, almost windowless street face.
  - One square or slot window.
  - Carport recessed into the volume.
  - Thin white or black frames.
  - Black, white or cedar boxes.
  - Offset stacked boxes.
  - Small entry court with a gravel strip.
  - Hidden gutters.
- **Palette**
  - Smooth white render (#F2F2F0).
  - Black galvalume panel (#2B2D2F).
  - Cedar (#B88A5A).
  - Pale concrete (#B7B5B0).
  - Gravel.
- **Source**: unsourced.

#### 8. Mediterranean / Spanish

- **Sourced** (https://en.wikipedia.org/wiki/Spanish_Colonial_Revival_architecture):
  - Smooth plaster (stucco) walls and chimney finishes.
  - Low-pitched clay tile, shed, or flat roofs.
  - Rectangular, courtyard or L-shaped plans.
  - Roman or semicircular arcades.
  - Wood casement or tall double-hung windows.
  - Decorative iron trim.
  - Horizontal massing, mostly one storey.
  - Small porches or balconies.
  - Canvas awnings.
  - Terracotta or cast concrete ornament.
- **Details**
  - Arched entry and door.
  - Chimney cap.
  - Tower accent.
  - Wall-top parapet with tile coping.
  - Window grille.
  - Wooden shutters.
- **Palette**
  - Cream or white stucco (#EADFC8).
  - Terracotta barrel tile (#B5532F).
  - Dark wood (#4A3426).
  - Wrought iron (#222).
  - Ochre accent (#C99A4A).

#### 9. Desert modern

- **Sourced** (https://en.wikipedia.org/wiki/Desert_modernism):
  - The page covers mid-century modern examples around Palm Springs and the Coachella Valley.
  - Kaufmann Desert House (Neutra, 1946).
  - Frank Sinatra's Twin Palms house (1946).
  - Steel Developmental Houses (Wexler and Harrison, 1961).
  - Alexander homes with low-pitched roofs and wide eaves.
  - Breeze blocks are not mentioned on that page.
- **Details** (**heuristic**):
  - Breeze-block screen walls.
  - Deep roof overhang over glass.
  - Carport.
  - Stone and stucco walls.
  - Gravel landscape and cacti.
- **Palette**
  - Sand stucco (#D9C7A4).
  - Local stone (#9B8466).
  - Steel frame (#3B3B3B).
  - Breeze block (#E7E2D6).
  - Glass.

#### 10. American craftsman / traditional suburban

- **Sourced** (https://en.wikipedia.org/wiki/American_Craftsman):
  - Low-pitched, usually gabled, occasionally hipped roofs. Shingle roofs are common.
  - Deeply overhanging eaves with exposed rafters or brackets.
  - A wide front porch under an extension of the main roof or a front-facing gable, on tapered square columns.
  - "4-over-1 or 6-over-1 double-hung windows".
  - Shingle siding and stone or woodwork.
  - The style ran from the 1890s to the 1930s.
- **Details**
  - Stone or brick porch piers.
  - Triangular knee brackets.
  - Shed dormer.
  - Exterior chimney.
- **Palette**
  - Earthy green or brown shingle (#6B5B3E).
  - Cream trim (#E8DFC8).
  - Stone pier (#8D8574).
  - Brown roof shingle (#4A3F36).
  - Deep red door (#7A2E26).

#### 11–12. Extra styles (optional)

- **Mid-century ranch.** A long single-storey L with a garage. Hip or low gable of 15–25°. Brick or horizontal siding. Heuristic.
- **Modern farmhouse (gable-and-wing).** Two gables at right angles with a porch. Steep pitch, black frames, white board, standing-seam roof. Heuristic.
- Both are distinct from the other styles in silhouette. Style 11 is the one to add if you want a street of "normal" houses; the 10 styles above skew architectural.

### 1.3 Silhouette variety for a street of 30–60 houses

A street reads as varied when neighbours differ in these four silhouette-level features. Choose one of each per house, seeded.

1. **Roof family:** flat / mono-pitch / gable / hip.
2. **Massing:** single bar / L / stacked offset / courtyard.
3. **Height:** 1 / 1.5 / 2 / 3 storeys.
4. **Edge treatment:** cantilever / porch / carport / blank.

Colour and material alone do not change the silhouette, so use them as the secondary axis. Neighbouring lots should not repeat the same style (heuristic).

---

## Part 2. Procedural building techniques that run in real time

| Technique | Core idea | Variation and plausibility | Practical for ~30–60 houses? |
|---|---|---|---|
| CGA shape grammar | Rules rewrite scoped boxes (split, repeat, comp, extrude, with context queries) | Style = rule set; seed picks stochastic rule branches | Yes. Offline in the paper, but the idea is cheap to run in JS |
| Split grammar | Facade subdivided by split rules into floors, bays, windows | Attribute matching keeps window and floor sizes consistent | Yes. The facade layer of a house |
| Mass-model composition | Union/offset of a few parametric boxes plus a roof | Parameters drawn from per-style ranges | Yes. The best match for this app |
| Facade grammar | Subset of split grammar for a single wall | Per-style rules for bays, openings, trim | Yes |
| WFC / model synthesis | Constraint propagation over a tile grid | Adjacency constraints give local plausibility; random collapse gives variety | Possible, but heavy for this use; best for a façade tile grid |

### 2.1 CGA shape (Müller, Wonka, Haegler, Ulmer, Van Gool 2006)

- A shape grammar for building shells. Rules operate on shapes with a scope (position, orientation, size).
- Operations: split along an axis, repeat, comp (decompose into faces), scope and mass-model operations, context-sensitive rules (occlusion/adjacency queries), stochastic rules.
- It builds large urban models (the paper reconstructs Pompeii).
- Citation: Müller, P., Wonka, P., Haegler, S., Ulmer, A., Van Gool, L. 2006. *Procedural modeling of buildings.* ACM Trans. Graph. 25(3):614–623. DOI 10.1145/1141911.1141931.
- Abstract and citation page: https://history.siggraph.org/?p=113547. The full text I could not open (the Northeastern course copy returned 404), so the operation list above is **from the abstract and memory of the paper**, not from the PDF text I read.
- For this app: use the split/repeat/comp pattern directly in JS. The Müller paper's full CGA engine is overkill for 30–60 houses.

### 2.2 Split grammars (Wonka, Wimmer, Sillion, Ribarsky 2003, "Instant Architecture")

- A parametric set grammar over shapes. Rules split a shape into parts. A separate control grammar chooses which rules apply, and an attribute-matching step keeps the result consistent (window sizes, floor heights).
- Citation: ACM Trans. Graph. 22(3):669–677. Project page: https://cg.tuwien.ac.at/research/publications/2003/Wonka-2003-Ins and https://www.cg.tuwien.ac.at/research/vr/instantarchitecture/instant_architecture.pdf. I read only the search summary, not the PDF.
- For this app: use a split grammar for each facade. The split of a wall into storey, then bay, then window slot, is the one piece worth copying.

### 2.3 Mass-model composition

- Compose the house from a handful of parametric volumes: a base box, an offset second box, an optional wing, a roof volume. Each style supplies parameter ranges (Part 1). This is the approach the CGA paper calls mass modelling.
- Sources: the mass-modelling operations are in Müller et al. 2006 (above). No separate authoritative page found for a house-scale recipe; the recipe is **heuristic**.
- For this app: this is the main technique. A house is 2–4 boxes plus a roof. Plausibility rules: the roof always closes over its box; a cantilever never exceeds about one third of the box depth; windows never straddle a corner unless the style asks for it.

### 2.4 Facade grammars

- A facade grammar is a split grammar restricted to one wall plane: divide into floors, divide floors into tiles, fill tiles with window, door, or wall. Style rules fix window proportion, spacing and trim.
- Source: the Wonka 2003 and Müller 2006 papers above.
- For this app: each style defines a small table (window width, height, sill height, bay spacing, WWR target). The generator fits an integer number of bays to the wall length and stretches them to fit.

### 2.5 Wave function collapse (WFC) and model synthesis

- WFC (Maxim Gumin, 2016) fills a grid by repeatedly collapsing the lowest-entropy cell and propagating adjacency constraints. Merrell's earlier "model synthesis" (2007, thesis 2009) is the same family, using a scanline order.
- Sources: https://github.com/mxgmn/WaveFunctionCollapse and https://paulmerrell.org/model-synthesis/. The Gumin README lists Townscaper among the projects using the algorithm. I found nothing on how Townscaper's building logic works.
- For this app: not a first choice for whole houses. It can work for facade tiles or porch/fence modules. It can contradict and need restarts, which is awkward in a real-time loop.

### 2.6 Keeping results varied but plausible

1. **Style rule sets.** Every house picks one style, which fixes the allowed roof, window rules, materials and palette. No cross-style mixing inside one house.
2. **Parameter ranges, not fixed values.** Draw each dimension from a range in Part 1, using a seeded PRNG (for example mulberry32) keyed on lot index plus the global seed. A given lot then always gets the same house.
3. **Hard constraints.** Footprint inside the setback box. Roof closes over its walls. Door on the street-facing face. Garage or carport reachable from the drive.
4. **Local coherence.** Floor heights and window sizes are shared across a facade (the attribute matching of Wonka 2003).
5. **Neighbour rule.** Adjacent lots must not repeat style or roof family.

### 2.7 What is practical for 30–60 houses, one merged mesh per material

- Use mass-model composition plus a split-based facade pass. Output is axis-aligned boxes, quads and extruded roof prisms.
- Write all vertices into per-material buffers (wall, roof, glass, trim, ground) and merge them. About 6–8 materials per street. A house at roughly 300–800 triangles puts 60 houses near 20–50k triangles. These counts are **heuristic**, not measured.
- Windows can be cut as separate inset quads. You do not need real boolean holes. A recessed quad with a dark glass material reads fine at street distance.
- One InstancedMesh per repeated detail (window, louvre slat, breeze-block) is an alternative if instance counts grow.
- Window cutouts as real geometry holes: skip. They are the costliest part and invisible at distance.

---

## Part 3. Residential street cross-section

### 3.1 Numbers by source

| Item | Value | Source |
|---|---|---|
| Travel lane width (urban, general) | 10 ft (3.05 m) generally adequate and discourages speeding | NACTO USDG, lane width. https://nacto.org/publication/urban-street-design-guide/street-design-elements/lane-width/ **(snippet)** |
| Narrower inside lanes | keep to the minimum possible width; wider lanes only on truck or transit routes | same **(snippet)** |
| Local street carriageway, two-way (UK) | 4.1–4.8 m for two lanes; 3.7 m minimum for one lane | Surrey CC street-type table. https://www.surreycc.gov.uk/land-planning-and-development/healthy-streets/requirements-and-guidance/section?id=4.14 (sourced; derived from *Manual for Streets*) |
| Lightly trafficked two-way secondary street (UK) | 4.1–5.5 m, excluding parking bays | *Manual for Streets*, quoted by Surrey **(snippet)** |
| Avenue, two-way (UK) | 5.5 m minimum (6 m with two-way bus) | Surrey table (sourced) |
| Footway width (UK) | 2.0 m minimum (local streets, one or both sides) | Surrey table (sourced) |
| MfS on footway minimum | "no minimum width for footways"; lightly used streets unobstructed width generally 2000 mm | Quoting *Manual for Streets*. https://www.openspace.eca.ed.ac.uk/resources/idgo-design-guides/the-design-of-streets-with-older-people-in-mind/widths-of-footways-and-footpaths/ (sourced) |
| Fire access | if running carriageway goes below 3.7 m, consult the Fire Safety Officer | *Manual for Streets* **(snippet)** |
| Kerb height (US) | 6 in (152 mm) standard; may be reduced for sidewalk cross-slope, low-impact design, or traffic calming | Seattle Streets Illustrated. https://streetsillustrated.seattle.gov/design-standards/roadway-construction/curbs (sourced) |
| Kerb height at accessible ramps (US) | 5¼ in at curb ramps | Fremont WA standard detail **(snippet)**. https://www.fremont.gov/home/showpublisheddocument/11223/637970457397800000 |
| Kerb height (UK) | unsourced (I believe about 100–125 mm; not confirmed) | — |
| Street cross-fall (crown) | 2% standard, range 1–4%, falls to the gutter | Seattle. https://streetsillustrated.seattle.gov/design-standards/roadway-construction/design-cross-section (sourced) |
| Sidewalk cross-slope | 1.5% standard (0.5–2% range); prose says 2%. Falls toward the planting strip | Seattle, same page (sourced; page is internally inconsistent) |
| Planting strip cross-slope | 2% standard (0.5–4%) | Seattle, same page (sourced) |
| Planting strip width (US) | 4 ft to 4 ft 6 in | Fremont WA **(snippet)** |
| Sidewalk width (US) | 5 ft minimum | Lawrence KS **(snippet)**. https://lawrenceks.gov/wp-content/uploads/2026/02/1400-Concrete-Streets.pdf |
| NACTO sidewalk model | through zone roughly equal to the planted area on ribbon sidewalks (common in residential areas) | NACTO sidewalk design page **(snippet)**. https://nacto.org/publication/urban-street-design-guide/street-design-elements/sidewalks/sidewalk-design/ |
| Kerb and gutter, residential (US) | 2 ft 6 in vertical curb and gutter | Sanford NC **(snippet)**. https://www.sanfordnc.net/DocumentCenter/View/4633/Engineering-Specifications---Streets |
| Gutter width | unsourced as a single number; the 2 ft 6 in above is curb plus gutter pan combined | — |
| Kerb face profile | Seattle names Standard Plan 410B (curb and gutter, flexible pavement) but I did not read the drawing. Vertical face with a rounded top edge is the usual form (heuristic) | unsourced |

### 3.2 Indonesia (user's context)

| Item | Value | Source |
|---|---|---|
| Sidewalk (trotoar) | raised along the road edge; minimum width **1.85 m**; paved top; kerb (kereb) on the inner side | Permen PUPR No. 5/2023, Pasal 29. https://peraturan.go.id/files/permen-pupr-no-5-tahun-2023.pdf (sourced; I extracted the text) |
| Sidewalk must be higher than the traffic lane | "Bagian atas trotoar harus lebih tinggi dari jalur lalu lintas"; kerb on the inner side | Permen PU 19/2011, Pasal 29 (replaced by 5/2023). https://peraturan.bpk.go.id/Download/152622/PermenPU19-2011.pdf (sourced) |
| Driveway crossing | the middle part of the sidewalk is not lowered at a property access; the slope goes sideways across the sidewalk, in the vehicle's direction of entry | Permen PU 19/2011, Pasal 29(7) (sourced). Not confirmed in 5/2023 |
| Shoulder, local-environment road (jalan lingkungan) | at least 0.5 m, paved | Permen PU 19/2011, Pasal 7(5) (sourced) |
| Pedestrian network guideline | 1.8 m minimum path; max 0.2 m height difference between path and carriageway | Permen PUPR 03/PRT/M/2014, secondary summary **(snippet, unverified)**. https://peraturan.bpk.go.id/Details/128205/permen-pupr-no-03prtm2014 |
| Lane width, carriageway total and cross-fall for jalan lingkungan | in tables (Lampiran I) that are images in the PDF; I could not read them | unsourced |
| Left-hand traffic | Indonesia drives on the left; UK conventions (Manual for Streets) match this | well known; not separately cited |

The 1.85 m minimum is the best Indonesian anchor. Use 1.85–2.0 m for sidewalks in the generator.

### 3.3 Centre line and markings

- US MUTCD (2009 edition): a centre line is an option on other paved two-way roads 16 ft (4.9 m) or wider. Below 16 ft, engineering judgement applies (11th edition, via National Academies summary). Both **(snippet)**. https://mutcd.fhwa.dot.gov/HTM/2009/part3/part3b.htm and https://mutcd.fhwa.dot.gov/pdfs/11th_Edition/part3.pdf
- So a centre line is **not** required on a typical residential street. Most low-volume residential streets have none.
- The Surrey table and Manual for Streets contain no centre-line figure I could see (unsourced).
- Generator default: no centre line on a street under about 6 m wide. If you want one, draw it as a 0.1 m wide dashed or solid yellow strip (US) or white (UK, Indonesia: painted by local convention, unsourced).

### 3.4 Street furniture spacing

| Item | Value | Source |
|---|---|---|
| Street tree spacing | LA: about 30 ft (9.1 m) for planning, range 25–40 ft by species. Eugene OR: average 30 ft. NC Forest Service: 25 ft for small trees. Tulare CA: 35 ft for trees under 35 ft tall, 50 ft for taller | search results **(snippet)**. https://streets.lacity.gov/sites/default/files/2026-02/UFD-Tree-Spacing-Guidelines.pdf and https://www.ncagr.gov/divisions/nc-forest-service/NCFS-UCF_Street%20Tree_Planting_Site_Standards.pdf/open |
| Tree to street-light clearance | 15–20 ft (about 4.6–6 m) | LA 20 ft; Fresno 20 ft; NC 15 ft **(snippet)** |
| Street-light spacing, residential | unsourced. Generator default 30–40 m on one side or staggered (heuristic) | — |

### 3.5 Recommended generator defaults (two-way residential, right of way about 12–14 m)

| Element | Value | Basis |
|---|---|---|
| Lane | 2 × 3.0 m (carriageway about 6.0 m) | NACTO 10 ft; UK 4.1–5.5 m minimum for two-way; use 5.5–6.0 m for a clear read |
| Kerb | 0.15 m high, 0.15 m wide, vertical face | Seattle 6 in |
| Gutter | 0.3–0.5 m (heuristic), falling 2–3% toward the kerb | unsourced width |
| Crown | 2%, centre highest | Seattle |
| Sidewalk | 1.85–2.0 m wide, 1.5–2% fall toward the road, flat top at kerb height | PUPR 5/2023, Surrey |
| Planting strip | 1.2–1.5 m (heuristic; US 4–4.5 ft = 1.2–1.4 m) | Fremont (snippet) |
| Driveway crossing | sidewalk stays level across the drive; the kerb is dropped to ~0.02–0.05 m over a 3–4 m wide drive, with 1:8-ish side flares (heuristic). PUPR 19/2011 keeps the middle of the sidewalk at height | Indonesian rule sourced; the flare numbers are unsourced |
| Centre line | none | MUTCD (snippet) |

---

## What I could not verify

- The NACTO sidewalk-zone and curb numbers beyond the 10 ft lane (403 on NACTO pages).
- The DfT *Manual for Streets* kerb height, driveway, lighting and tree figures (PDF fetch failed).
- Primary pages for each architectural style's numbers (pitch, WWR, eaves, footprints).
- The Japanese, Scandinavian and tropical pages. Only the Wikipedia pages for mid-century, brutalist, International Style, Spanish Colonial Revival and Craftsman were fetched.
- Indonesian jalan-lingkungan carriageway and cross-fall tables (images in the PDF).
- Both CGA and Instant Architecture paper full texts.
