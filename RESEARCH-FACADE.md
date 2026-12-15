# RESEARCH-FACADE: parametric facades as a design space for the browser house tool

Date: 2026-12-15. Scope: what "parametric facade" covers, so the tool can model a useful slice of it. Links and short paraphrase only. Labels used below:

- **Opened** = I fetched the page and read it.
- **Snippet** = I only saw a search-result summary of the page, not the page itself. Treat as weaker.
- **Unverified** = I found no primary source. Section 6 lists these.

Many press pages (ArchDaily, Dezeen, Designboom) repeat the architects' own text, so "built" facts below are the architects' account, not independent measurement.

## 1. Summary

- A parametric facade is a building skin made of a **repeated element** (brick, fin, perforated panel, tile, lattice cell) whose **properties vary across the wall under a rule** (a curve, a point, an image, noise, sun exposure) rather than being drawn one by one.
- Independent axes of the design space:
  1. **Element**: solid unit, panel with holes, fin or blade, frame or lattice cell, folded surface.
  2. **Layout**: grid, running-bond stagger, triangle or hex, radial, irregular (Voronoi), or a continuous surface.
  3. **Varied property**: size, rotation, projection depth, opening ratio, spacing, colour.
  4. **Driver**: point or curve attractor, image or greyscale map, noise, a simulated or measured field (sun, view, daylight), height, or the position of openings.
  5. **Material and module size**: brick, ceramic, metal, timber, GRC, glass, mesh, plants. This sets the real limits on the other axes.
  6. **Host and placement**: whole elevation, band, in front of an opening, balcony, fence, roof. Orientation decides which element type makes sense.
- The same driver can feed any element. A brick wall and a perforated screen can both be steered by one image.
- Function matters as much as look: shading, privacy, ventilation, glare, noise. A pattern that ignores orientation is decoration.
- The user's two brick examples sit in family 1 (rotated bricks). The glass-block house sits in family 11.

## 2. Family table

Notes on the table: "Module" gives sizes only where a source gave them. Example links go to the page I used; the Opened/Snippet label is in the notes under the table.

| # | Family | What repeats | Layout | What varies, and the driver | Materials and module sizes | Where it goes and why | Built examples |
|---|---|---|---|---|---|---|---|
| 1 | **Patterned, projecting, rotated brick** (incl. corbelled) | Solid brick unit | Running-bond rows, brick centre fixed, each brick turned or pushed out | Rotation angle, projection depth, mortar height, gap width. Drivers: attractor distance, image, or a simulated field | Fired clay brick; Kolumba brick is 528 x 108 x 37 mm (secondary source). Corbelling limits depend on the code and a tie system | Whole elevation or a band; light and privacy through gaps, texture and shadow | [Gantenbein winery, Flasch, Gramazio Kohler with Bearth & Deplazes, 2006](https://gramaziokohler.arch.ethz.ch/web/e/projekte/52.html); [Kitrvs winery, Pydna, Gramazio Kohler Research with Incon.ai, 2020](https://www.dezeen.com/?p=1535468); [Revolving Bricks Serai, Arak, A.P.P. architects, 2021](https://www.designboom.com/architecture/app-architects-and-associates-revolving-bricks-serai-facade-iran-11-26-2021/) |
| 1b | **Hit-and-miss / perforated brick** | Brick with gaps in place of mortar perpends | Stretcher or Flemish bond with some bricks omitted | Which bricks are left out (density). Driver: pattern, image or daylight need | Brick; gaps typically 30 to 75 mm (trade source) | Screen walls, courtyards, veranda ends; ventilation and light; structural check needed | [BDA hit-and-miss design note](https://www.brick.org.uk/uploads/downloads/bda-hit-and-miss-dn-02.pdf) (Snippet); [Kolumba, Cologne, Zumthor](https://www.archdaily.com/72192/kolumba-musuem-peter-zumthor/) (Snippet) |
| 2 | **Perforated metal screens** | Flat panel with holes | Panel grid; holes on a grid or staggered | Hole size, spacing, density (open area), usually read from an image or gradient | Aluminium, zinc, copper, stainless; open area values only in product examples (58% in one Arrow Metal case) | Whole elevation, screen in front of glazing, parking and plant screens; shade, privacy, air | [Dri-Design Perforated Imaging](https://www.archdaily.com/catalog/us/products/15098/metal-panels-perforated-imaging-dri-design); [Metalli process brochure](https://archipro.co.nz/assets/MemberUploads/Metalli-Perforated-Pictures-Brochure.pdf) (Snippet); [Botany apartments, Arrow Metal](https://architectureanddesign.com.au/suppliers/arrow-metal/luxury-botany-apartments-get-stunning-finish) (Snippet) |
| 3 | **Fins and louvres** | Blade, vertical or horizontal | Linear rhythm along the facade or the opening | Blade angle, depth, spacing. Driver: sun exposure per orientation | Aluminium, steel, glass, timber; per-orientation designs | In front of windows; orientation picks the type (section 4) | [SmithGroup Applied Research Building, fin angles modulated by energy modelling](https://architecturalrecord.com/articles/13379-continuing-education-building-integrated-shading) (Snippet); [Architizer vertical fins collection](https://architizer.com/blog/inspiration/collections/louvers/) (Snippet) |
| 4 | **Slats and battens** | Timber or metal strip | Parallel, even or varied spacing | Spacing, sometimes depth. Driver: privacy need or rhythm | Timber, aluminium look-alikes | Second skin over solid and glazed parts; screens | 11 x 11 House, Titus Bernhard Architekten (varied slat intervals; search snippet from the [Architizer slat article](https://architizer.com/blog/?p=65964), not opened); [Wooden slat facades overview](https://www.archdaily.com/951348/wooden-slat-facades-rhythm-and-translucency) (opened; no dimensions) |
| 5 | **Terracotta baguettes and ceramic tiles** | Hollow ceramic rod, or tile | Horizontal or vertical rods on a rail | Spacing, rotation, overlap. Shading rods can be fixed, tilted or movable | Hollow ceramic rods, square, rectangular, oval or triangular; Moeding lists lengths up to 3,000 mm and heights of 150 to 400 mm; NBK lists a minimum 40 x 40 mm square section | Rain screen, sunshade in front of glass, ceiling soffits | [Moeding BAGUETTE](https://www.archdaily.com/catalog/en/products/35498/tubular-ceramic-elements-for-facade-cladding-baguette-moeding); [NBK TERRART-BAGUETTE](https://baukobox.de/en/produkte/4071-nbk-keramik-gmbh-nbk-terracotta-slabs-terrart-baguette) (Snippet) |
| 6 | **Folded and faceted panels** | Folded or triangulated sheet | Panel grid or triangulated mesh | Fold depth and angle, panel orientation | Folded aluminium or steel trays; GRC | Whole elevation; light and shadow, daylight modulation | [Textilmacher, Tillicharchitektur](https://www.archdaily.com/536964/textilmacher-tillicharchitektur) (Snippet); [Hilti Innovation Centre, Lindner](https://www.architonic.com/fr/project/lindner-group-facade-of-the-hilti-innovation-centre-at-the-kaufering-site/20763542) (Snippet) |
| 7 | **Tessellated 3D tiles and modules** | Relief tile, shingle or pressed panel | Hex, diamond, shingle overlap | Relief depth, tile rotation, glaze | Ceramic tiles (3D-printed ones about 16 x 8 inches in one case), pressed aluminium (2,660 panels on one Brisbane facade) | Whole elevation; texture and shade | [Ammattiopisto Live, Espoo, Linja Arkkitehdit, 2019, KeraShape](https://www.archdaily.com/catalog/us/products/22102/3d-facade-design-in-finland-agrob-buchtal) (Snippet); [Ceramic House, Amsterdam, Studio RAP](https://www.thisiscolossal.com/2024/01/studio-rap-3d-tiles/) (Snippet) |
| 7b | **GRC / GFRC panels** | Cast panel, plain, ribbed or relief | Panel grid with joints (Rieder: 8 mm minimum) | Panel shape and relief, often unique per panel | Glass-fibre concrete; Rieder thin panel 13 mm thick; standard sizes 1200 x 2500, 3100 and 3600 mm | Whole elevation, banding, cills, spandrels | [Rieder Concrete Skin](https://source.thenbs.com/product/rieder-concrete-skin-grc-fibrec/rkxsfTZ5z9FrCnDKsrMFPE/uBZzFkQb4bxBXjxPjTN2gb) (Snippet) |
| 8 | **Mashrabiya / geometric lattice** | Lattice cell or butterfly element | Repeated cell grid, several scales | Opening percentage by orientation; cell size | Aluminium, fibreglass mesh, timber (traditional) | Free-standing screen 1 m or more in front of the glazing; privacy, glare, ventilation | [Institut du Monde Arabe, Paris, Nouvel](https://www.detail.de/de_en/from-our-archives-high-tech-for-cultural-exchange-institut-du-monde-arabe-in-paris-1987) (Snippet); [Doha Tower, Nouvel](https://the.akdn/en/architecture/project/doha-tower) (Snippet); [Mashrabiya overview](https://www.archdaily.com/510226/light-matters-mashrabiyas-translating-tradition-into-dynamic-facades) |
| 9 | **Diagrid / structural grid skins** | Diagonal member plus node | Triangulated grid on the surface | Member spacing and angle, usually fixed by structure | Steel | Whole tower envelope; the skin is the structure | [Hearst Tower, Foster + Partners](https://www.wsp.com/en-us/projects/hearst-tower-new-york) (Snippet) |
| 10 | **Voronoi / irregular cell screens** | Cell of a random partition | Irregular partition | Cell size and density; selected cells become windows | Perforated metal, cut panels | Screens, small facades | [Parametric House Voronoi example](https://www.grasshopper3d.com/video/voronoi-facade) (Snippet; tool, not a building) |
| 11 | **Glass blocks and glass fins** | Block, or a glass fin | Block grid with joints; fins at intervals | Block texture; fin depth is structural | Glass block 190 x 190 x 80 mm (Seves Q19); 1919/8 diffusing and directing blocks 63% light transmission (Seves) | Street walls for privacy plus light; fins give frameless storefronts | [Optical Glass House, Hiroshima, Hiroshi Nakamura & NAP, 2012](https://www.archdaily.com/885674/optical-glass-house-hiroshi-nakamura-and-nap); [Seves block](https://www.sevesglassblock.com/product/19198-light-diffusing/) (Snippet); [Apple Stanford, glass fins, Bohlin Cywinski Jackson](https://www.archdaily.com/870365/stanford-apple-store-bohlin-cywinksi-jackson/) (Snippet) |
| 12 | **Kinetic and responsive shading** (note only) | Moving unit | Triangular or square grid | Open or closed state by sun or sensor | Fibreglass mesh in frames; motorised diaphragms | South or sun-side faces of towers | [Al Bahar Towers, Aedas, 2012](https://www.archdaily.com/270592/al-bahar-towers-responsive-facade-aedas); [Institut du Monde Arabe](https://www.detail.de/de_en/from-our-archives-high-tech-for-cultural-exchange-institut-du-monde-arabe-in-paris-1987) (Snippet) |
| 13 | **Green / planted modules** | Planter or felt pocket module | Rectangular module grid | Plant selection, irrigation zone | Roughly 0.4 to 1 m modules, 8 to 22 cm deep; one felt system under 40 kg per square metre fully wet | Blank walls, screens; irrigation and structure needed | [Terapia Urbana module](https://source.thenbs.com/product/modular-living-green-wall-system-fytotextile/oNnyaXrFmRjBKXrbLFf6o2) (Snippet); [Mobilane WallPlanter](https://mobilane.com/app/uploads/2020/06/A4-Factsheet-WallPlanter-UKweb.pdf) (Snippet) |
| 14 | **Cable and mesh** | Woven or cable mesh sheet | Large sheets hung from top, eyebolt fixed | Open area; mesh size and wire thickness | Stainless steel; GKD cable mesh quoted at 64% open area (Tigris) and 42% (Sambesi) | Sheet hung in front of glass; shade, views, ventilation | [GKD facade mesh](https://www.gkd-group.com/en/glossary/facade-mesh/) (Snippet) |

### Notes on specific rows

- **Row 1, Gantenbein.** Opened ETH's own page. About 20,000 bricks placed by robot at set angles. The pattern came from a simulation of oversized grapes dropped into the concrete frame "basket", mapped onto per-brick rotation. Rotated bricks close the gaps, which gives contrast. Daylight enters through the gaps while direct sun is kept out. Source: https://gramaziokohler.arch.ethz.ch/web/e/projekte/52.html
- **Row 1, Kitrvs.** Opened Dezeen. 13,596 bricks, 225 m2, rotation range given as -20 to +20 degrees and mortar height 5 to 30 mm; set in Grasshopper, Compas and Python; masons used an augmented-reality guide. Dezeen frames the pattern as light on liquid, not a shading function. Source: https://www.dezeen.com/?p=1535468
- **Row 1, Serai.** Opened Designboom. Rippling wave of bricks; coloured brick tops (turquoise and azure); admits light, blocks sight. It does not explain how bricks move, so it is a look-alike for the user's wave example, not a documented method. Source: https://www.designboom.com/architecture/app-architects-and-associates-revolving-bricks-serai-facade-iran-11-26-2021/
- **User example 1 (sawtooth, 45 degrees).** Architizer's brick-extrusion list puts "bricks rotated 45 degrees and staggered" at Hindmans Yard (Foster Lomas, London) and rotated projecting bricks at Ngamwongwan House (Junsekino, Bangkok). Opened: https://architizer.com/blog/inspiration/collections/facing-brick-extrusion . Wienerberger's project page does not mention the rotation, so I label the Hindmans Yard detail as one source only. A different "sawtooth" is a custom sawtooth-profile brick at One Park Point, Brooklyn (FXCollaborative, Belden Brick): [Dezeen](https://www.dezeen.com/2025/05/19/belden-brick-custom-sawtooth-brick-facade/amp/) (Snippet; page returned 403 when fetched).
- **User example 2 (wave of rotation and projection).** Same family as Kitrvs and the Serai. The documented method for it is the attractor-rotation recipe in section 3 (IaaC "Cloaked in Bricks", Snippet).
- **Corbelled brick.** Snippet only: a corbel is a course projecting from the wall face; solid units are recommended; UTS Chau Chak Wing (Gehry Partners, Sydney) needed a custom tie system. Source: [Structure magazine](https://www.structuremag.org/article/masonry-madness/) (Snippet). Another example in the same results: University of Rochester Institute for Data Science (KVA) with bricks turned perpendicular and cantilevered at varying depths, from [Architectural Record](https://www.architecturalrecord.com/articles/10101-continuing-education-innovation-in-brick) (Snippet).
- **Row 2, perforated metal.** Dri-Design (opened): size, location and density of holes make light, dark and mid tones from any digital image; materials aluminium, VMZINC, copper, stainless; the page gives no hole sizes or panel dimensions. Source: https://www.archdaily.com/catalog/us/products/15098/metal-panels-perforated-imaging-dri-design . Metalli's brochure (Snippet) adds that legibility depends on structure colour, structure size, the background behind the holes and image quality.
- **Row 8, mashrabiya.** Traditional function (opened): privacy, glare cut, filtered sun, airflow. Source: https://www.archdaily.com/510226/light-matters-mashrabiyas-translating-tradition-into-dynamic-facades . Doha Tower (Snippet): fixed aluminium screen more than a metre from the curtain wall, perforation varies by orientation; figures of 25% north, 40% south, 60% east and west opacity came from one secondary source and are unverified. IMA counts disagree between sources (113, 240 or 27,000) and Detail says the motors failed over time until a 2017 renovation.
- **Row 9, diagrid.** About 20% less steel at Hearst Tower per the structural press (Snippet); steel erection was slower (about four days a floor against three). Diagrid nodes and members are set by structure, not by freely varied parameters.
- **Row 11, Optical Glass House.** ArchDaily (opened) confirms 2012, Hiroshima, street-side glass facade for privacy and calm, refracting eastern light into patterns indoors. It gives no block size, count or fixing. Other press (Snippet) gives about 6,000 borosilicate glass bricks hung on stainless bolts from a beam, with flat bars every 10 cm, roughly 8.6 x 8.6 m and about 13 tonnes; treat as the architects' account. Source for fact base: https://www.archdaily.com/885674/optical-glass-house-hiroshi-nakamura-and-nap
- **Row 12, Al Bahar.** Opened ArchDaily: Aedas, completed June 2012, panels respond to sun exposure and angle, a parametric model of the panel geometry was used to simulate operation across the year. The unit count (2,098 or 2,099) and the "up to 50% solar gain cut" come from press (Snippet) and are not independently measured.
- **Row 14, mesh.** GKD (Snippet): 50% open mesh keeps clear views; 30% reads from a distance almost as solid metal.

## 3. Drivers

A driver is a function from position on the wall (x, y), or from another field, to a number that sets one property of the element. The same property can be set by any driver.

| Driver | What it computes | Typical property it controls | Source and status |
|---|---|---|---|
| **Point attractor** | Distance from each unit to one or more points | Rotation, size, opening radius, panel tilt | Grasshopper "Parametric House" brick-wall definition is shaped by point attractors (Opened): https://www.grasshopper3d.com/group/parametrichouse/forum/topics/parametric-brick-facade ; point-attractor tutorials via [Grasshopper forum search results](https://www.grasshopper3d.com/video/point-attractor-3) (Snippet) |
| **Curve attractor** | Distance to a curve (a wave, a boundary, an entrance) | Same as above; gives a band or ripple | Curve-attractor example on the Grasshopper forum (Snippet); the brick wave is the "sweeping wave" the user describes |
| **Brick rotation by nearest attractor** | Angle from distance to the closest of several points | Brick rotation about its centre; also row and column count, brick size, a random split | IaaC "Cloaked in Bricks", 2015 (Snippet; page returned 403 when fetched): https://www.iaacblog.com/programs/parametric-facade-cloaked-bricks/ |
| **Image sampling** | Greyscale or colour read at the unit position | Hole size, hole density, brick rotation (grey sets how closed the gaps are) | Dri-Design, Metalli (perforated metal, above); Gantenbein mapped a simulated grape image onto brick rotation (Opened); McNeel forum lists Image Sampler beside Perlin and Simplex noise as sources for a height value ([thread](https://discourse.mcneel.com/t/random-parametric-facade/57220/4.md), Snippet) |
| **Gradient / graph mapper** | A curve that remaps a 0 to 1 value | Reshapes any driver: stronger near the edge, slow in the middle | Graph Mapper used with attractors for louvre heights and opening radius (Snippet, Grasshopper forum search) |
| **Noise / random** | Perlin, Simplex or plain random | Irregular rhythm: slat spacing, brick jitter, height | McNeel thread above (Snippet) |
| **Simulation field** | A physical simulation result mapped to the unit | Gantenbein: gravity-dropped grapes decide brick angle (Opened). Kitrvs: a continuous pattern from parametric rules (Opened) | ETH and Dezeen pages |
| **Sun / solar exposure** | Radiation, sun hours, incidence angle on each surface or window | Fin angle, panel open state, opening ratio per orientation | Ladybug radiation and sunlight-hours studies (Snippet, [Ladybug](https://www.ladybug.tools/ladybug.html)); Al Bahar used a parametric sun model (Opened); Doha Tower's perforation changes with orientation (Snippet) |
| **View / privacy / noise** | Visibility of an opening from the street, sight lines | Opening ratio, density | No solid source; my inference from the screen-wall examples (Optical Glass House, Serai). Marked as inference |
| **Height or storey** | A function of floor level | Density, scale, plant type | No dedicated source; trivial case of a gradient |
| **Distance to openings** | Distance to the nearest window | Opening ratio, density | Voronoi window selection in a Grasshopper example (Snippet) is the closest thing; nothing on daylight-driven versions beyond general papers (see Gaps) |
| **Data / schedule** | Hand-set table by wall segment | Any | My inference: needed for a tool where users type values |

Two mapping steps matter once you have a driver: a **range** (what number means "closed" and what means "open") and a **curve** (linear, eased, stepped). Brick rotation also needs a **limit** so the wall stays buildable: Kitrvs stayed within about plus or minus 20 degrees with mortar height 5 to 30 mm (Opened); Gantenbein bricks sit between plain and fully turned, where fully turned nearly closes the gap (Opened).

## 4. Placement rules of thumb

**Hemisphere caveat first.** Orientation words below are written for the sun side. In the northern hemisphere, the sun side is south and the shaded side is north. In the southern hemisphere, the sun side is north. The Australian guide below says horizontal shading above north-facing windows; the US guide says the same for south-facing windows. The two agree once you swap hemispheres. The tool must store the user's hemisphere (or the building latitude) and rotate the rules accordingly.

| Wall face | Preferred element | Why | Source |
|---|---|---|---|
| **Sun side (south in N hemisphere)** | Horizontal overhang or horizontal louvres | Summer sun is high, winter sun low; a correctly sized overhang blocks the first and admits the second | [PNNL guide](https://basc.pnnl.gov/resource-guides/shading-and-solar-control-windows-and-skylights) (Opened, US, N hemisphere) |
| **Sun side in the southern hemisphere (north)** | Fixed or adjustable horizontal shading, extended past the window on each side | Higher-angle sun needs narrower overhead devices | [YOURHOME](https://www.yourhome.gov.au/passive-design/shading) (Snippet; page returned 403 when fetched) |
| **East and west** | Vertical shading: fins, screens, shutters, trellises; combine with horizontal | Low morning and evening sun comes in from the side | PNNL (Opened); YOURHOME (Snippet) says vertical louvres or blades on east and west openings, adjustable best |
| **Shaded side (north in N hemisphere)** | Vertical side fins or vertical plants; shading is low priority except at very low latitudes | Summer sun reaches these windows only at low angles from the east or west | PNNL (Opened) |
| **Street side, privacy** | Glass block, perforated or hit-and-miss screens, lattice, slats | Light stays, sight lines go | Optical Glass House (privacy and calm on a busy street; Opened); Serai (light in, view blocked; Opened) |
| **Ventilation screens** | Hit-and-miss brick, mesh, perforated sheet | Air passes through gaps | BDA note (Snippet); GKD says open area can be set for ventilation (Snippet) |
| **Wine-making or sun-sensitive rooms** | Rotated brick screen that closes gaps | Daylight in, direct sun out | Gantenbein (Opened) |

Other checks:

- **Double-skin gap.** One review gives a cavity width from about 10 cm to more than 2 m (Snippet: https://prometheus.library.iit.edu/index.php/journal/article/download/20/6/17 ). A Mediterranean high-rise study found cooling loads fall as the cavity grows from 0.2 to 0.5 m, with smaller gains out to 2 m (Snippet: https://cris.iucc.ac.il/en/publications/studies-on-the-optimum-double-skin-curtain-wall-design-for-high-r-2/ ). The Doha Tower screen sits more than 1 m from the glass to allow cleaning access (Snippet: https://the.akdn/en/architecture/project/doha-tower ). For a house tool, I would offer 0.1 to 1 m, default to 0.3 m for slats and screens, and say it is my choice, not a rule from a source.
- **Wrong geometry for the face.** One shading guide (Snippet) warns that horizontal louvres on a west wall and vertical fins on a sun-side wall are poor choices. The guide is a weaker source ([Studio Matrx](https://www.studiomatrx.org/guides/brise-soleil-louvre-facades-india)). The PNNL rules above give the same direction.
- **Contrast and legibility.** A perforated image reads only with a dark background behind the holes (Metalli, Snippet). In a house tool, an image-driven screen needs a background colour.
- **Structure.** Hit-and-miss brick has had little structural analysis and wants an engineer (BDA, Snippet). Corbelling limits and ties are a real constraint (Structure magazine, Snippet). Warn rather than block.
- **Weight.** Green modules under 40 kg per square metre wet for a felt system (Terapia Urbana, Snippet); planter boxes need a crane (Mobilane, Snippet).

## 5. What a modelling tool needs

My synthesis, not a sourced result. The minimum independent set:

1. **Element**
   - `kind`: brick, panel (with a hole shape), blade, rod, tile, cell, mesh sheet, block, plant module.
   - Size in three axes, plus an origin (centre or face) so rotations behave.
2. **Layout**
   - `grid` (with pitch x and y), `running bond` (row offset), `hex`, `triangle`, `radial`, `scatter`.
   - Gap or joint size.
3. **Variation**: a list of `(property, driver, range, curve)` entries.
   - Properties: scale, rotation (each axis), projection depth, opening ratio, spacing, colour, omit/keep.
   - Drivers: constant, point attractor, curve attractor, image, noise (with seed), gradient (by height or width), sun exposure, distance to openings, manual table.
   - Each driver outputs 0 to 1; the range maps it to real units.
4. **Material**: colour, roughness, plus constraints (minimum thickness or joint, maximum rotation, maximum corbel).
5. **Host and placement**: which wall face or opening, offset from the wall (the cavity), band extent in x and y, orientation (for sun-driven drivers and for hints).

### Which families fit "a unit repeated on a grid with per-unit variation"

| Fit | Families |
|---|---|
| Fits directly | Rotated and projecting brick; hit-and-miss brick; perforated panels (as a texture or hole map); fins and louvres; slats; baguettes; tiles; glass blocks; mesh (as one unit); green modules; kinetic units (a state value per unit). User examples 1 and 2 fit here. |
| Fits with a twist | Mashrabiya cells (a unit with a hole shape, grid scale varies per orientation); GRC panels (unique units, so the per-unit variation is the whole shape); perforated metal where hole size varies inside one panel (needs a texture, not per-unit scaling; one sheet is one mesh). |
| Does not fit the unit-on-a-grid model | Continuous folded or faceted surfaces (the units share edges, so the parameters change a surface, not instances); Voronoi cells (layout is a point set, not a grid); diagrid (members, nodes and the shape of the whole building are coupled); glass fins used structurally. These need their own generator. |

Notes for the build:

- Instanced meshes cover the first row: one geometry, a per-instance matrix, optionally a per-instance colour. Brick walls reach thousands of units (Kitrvs 13,596; Gantenbein about 20,000), so instancing is needed.
- Perforated image panels are best as a shader or a bump texture over a plane, not a mesh with thousands of holes.
- Show a **constraint warning** layer for the limits in section 4 (rotation range, corbel, joint size), as an advisory.
- Sun drivers need latitude, hemisphere and wall azimuth. Keep a "none" option for users who want only appearance.

## 6. Gaps

Searched for, no solid source found:

- **Primary architect pages.** I did not reach Gramazio Kohler's page for Kitrvs, nor Foster Lomas, A.P.P., or Hiroshi Nakamura's own pages. I used press and the ETH group's Gantenbein page.
- **Hindmans Yard 45-degree rotation.** Architizer's list says it; Wienerberger's project page does not mention it. One source only.
- **One Park Point (Dezeen) and IaaC "Cloaked in Bricks".** Both returned 403 on fetch; claims come from search snippets.
- **YOURHOME shading page.** 403 on fetch. The Australian rule comes from a search snippet. PNNL is the opened source.
- **Perforated metal limits.** No manufacturer page gave minimum hole size, minimum bridge, or the maximum open area for an image panel. Dri-Design says "most sizes and shapes".
- **Open-area values.** The only numbers are 58% (Arrow Metal pattern in one project), 64% and 42% (GKD cable mesh), 30% and 50% (GKD mesh guidance). None is a design rule.
- **Doha Tower opacity percentages** (25, 40, 60) rest on one secondary source (e-architect via search). Unverified.
- **Voronoi built examples.** No full-scale, documented, named-architect Voronoi facade found. The one hit was a Grasshopper definition and a small study model.
- **Folded panel manufacturer data.** Examples (Textilmacher, Hilti Innovation Centre) from snippets only; no fold-depth, panel-size or fixing data.
- **Tessellated pyramid or hex facade with a named architect.** I found KeraShape, a 3D-printed ceramic house, and a Brisbane pressed-aluminium facade, but no clear pyramid module with dimensions.
- **Glass block catalogue for Pittsburgh Corning.** No size or transmission figures. Seves figures are from product listings.
- **Slat/batten spacing values.** The ArchDaily slat article had no dimensions, and I could not confirm the 11 x 11 House text from that page; the claim comes from a search snippet.
- **Daylight-driven and view-driven drivers.** Only general papers were found, none read. My table rows for "view/privacy" and "height" are inference.
- **Kinetic facades.** Only Al Bahar and IMA, press-level. The 50% solar gain cut and the IMA unit counts are unverified; reports disagree on whether the IMA diaphragms worked.
- **Double-skin gap depths for houses.** The sources are for towers and studies; no house-scale design guide found. My 0.1 to 1 m range is a choice.
- **Hit-and-miss gap widths (30 to 75 mm).** From a trade source in a snippet; I did not open the BDA note.
- **Green module specs.** Spec sheets only (Snippet); nothing on Bosco Verticale was found.
- **Not covered**: fire rules, wind loads, planning rules, cost, and embodied carbon for any family.
