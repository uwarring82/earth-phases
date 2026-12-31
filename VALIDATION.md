# Earth Phases 2027 comparison record

The published v1.0.0 response is unavailable. A fresh request on 15 December 2026 agrees with the four rounded maxima published for v1.0.0. That agreement is not a reproduction of the original bytes, and the new response has a different hash. Both new raw JPL responses are preserved with the query URLs that `tools/horizons.py` builds from its settings. The request log itself was not kept. Their SHA-256 sums are in [the comparison record](docs/data/comparison.json). The replay checks table headers, 365 epochs and column layout before computing. Replay with `python tools/horizons.py --check`. The [daily differences](docs/data/residuals-2027.csv) are signed. Positive means Moon Twin is larger, except for the explicitly labelled difference between Horizons outputs. Azimuth wraps to [−180°, 180°).

## Distance offset in one place

Model minus reference in km. The sections below derive each row.

| Reference | Sample | Mean | Range |
|---|---|---:|---:|
| Horizons DE441, geometric | 365 noons, 2027 | −10.566 | −13.826 to −6.481 |
| JPL DE421 | 157,825 instants, 2026 to 2028 | −10.528 | −14.403 to −6.515 |
| DE421 with the model site, minus Horizons DE441 | 365 noons, 2027 | 0.009 | −0.019 to 0.044 |
| Horizons DE441, apparent | 365 noons, 2027 | −10.957 | −51.746 to 30.129 |

The first two rows show one offset against two JPL ephemerides, which agree within 45 m in the third row. The README, the Sources page and Live Earth quote these two rows. The fourth row includes light time and is not a like-for-like distance. It is the source of the 51.75 km published with v1.0.0.

The site sphere of 1737.4 km and the Earth radius of 6378.137 km match the radii printed in the [archived Horizons response](docs/data/horizons.json) and the NASA fact sheets for the [Moon](https://nssdc.gsfc.nasa.gov/planetary/factsheet/moonfact.html) and [Earth](https://nssdc.gsfc.nasa.gov/planetary/factsheet/earthfact.html). Astronomy Engine derives the lunar distance with 6378.1366 km.

## Why the range comparison changes

At [the pinned revision](https://github.com/uwarring82/moon-twin/blob/475b3bdd06d4c5416c42562e6b0f6dd127fc92d9/explorer/ephemeris.mjs), observerAt adds the site offset to GeoMoon at reception. bodyAt uses the geocentric origin for Earth. The resulting range is geometric. Emission time is used for orientation. The [Horizons observer table](docs/data/horizons.json) defines delta as apparent, accounting for light travel. The [second query](docs/data/horizons-geometric.json) uses VECTORS, table 6, VEC_CORR=NONE, the same lunar site, DE441 and the same 365 noon UT epochs.

| Signed difference in km | Mean | RMS | Maximum absolute |
|---|---:|---:|---:|
| Moon Twin − apparent | −10.957 | 28.954 | 51.746 |
| Geometric − apparent within Horizons | −0.391 | 26.942 | 40.335 |
| Moon Twin − geometric | −10.566 | 10.626 | 13.826 |

The first row equals the sum of the other two **per epoch**. The first residual changes sign 25 times. On 30 March, −51.74559 km decomposes into −39.78143 km from the range convention and −11.96416 km remaining. The Moon Twin minus geometric series has a standard deviation of about 1.13 km about its mean over the year. Its bias warrants investigation of the lunar position and site frames. Both Horizons queries place the site at the same body-fixed coordinates on the Moon (Horizons mean-Earth frame, a 1737.4 km sphere, height 0). Moon Twin places it on a 1737.4 km sphere, and its lunar orientation model was not examined here. Identical numbers do not prove identical inertial site positions. The remaining bias is not attributed to the lunar ephemeris or to the site frame. A matched lunar-centre comparison, then a site-offset comparison, would separate them. The Live Earth section below carries out that separation. A diagnostic request on 15 December 2026 with VEC_CORR=LT (not archived) reproduced the observer-table range for all 365 epochs to within 5 mm, so the roughly 40 km difference is the light-time term, mostly Earth's barycentric motion along the line of sight during about 1.3 s of light travel. AIRLESS in the observer table removes refraction only. Azimuth and altitude are compared as outputs of the two models. No empirical offset was subtracted. These are model differences, not observational uncertainties. The noon comparison does not validate the times of extrema or eclipse visibility.

## Live Earth globe from Earth Twin

Live Earth shows Earth Twin's surface through its telescope module. The module is loaded when the page runs and lies outside this repository's manifest. Three checks cover the join.

- `node tools/test_live_twin.mjs` writes out Earth Twin's documented camera independently and compares it with this page's own renderer: 654 pixel directions on 109 dates agree within 10⁻⁹° in latitude and 10⁻⁸° in longitude, and the cosine of the solar zenith angle within 10⁻¹².
- `node tools/test_live.cjs` runs the page against a stand-in module. It checks the observer and Sun sent for each frame, the readout, the credits, the return to the page's own globe during the eclipse of 2 August 2027, and the refusal of another interface.
- On 31 December 2026 the page ran against a local build of Earth Twin 0.13.0. For 17:20 UTC its globe and the page's own differed by 5.5 of 255 levels on average, from relief shading. 0.17% of pixels differed by more than 60 levels.

Terrain tiles, seafloor grids and contours are Earth Twin's and are checked there. No reading on this page depends on them.

## Live Earth distance and cycles

Live Earth shows the centre-to-centre distance, its rate, perigee and apogee, and the phase events of the current cycle. [The comparison script](tools/live_reference.py) sets these against JPL DE421 as bundled with skyfield-data 7.0.0 (de421.bsp, SHA-256 `a20a7139da04cbc462454634918e9a9ca69127044e2cc9d4f9c16e238d2deedc`) at 157,825 instants, every ten minutes from 2026 to 2028. DE421 is read at TT = UTC + 69.184 s. The model takes TT from the ΔT extrapolation in Astronomy Engine, which runs 5.9 to 7.8 s ahead of that over these years. All differences are model minus DE421. [Record](docs/data/live-reference.json)

| Quantity | Mean | SD | Range |
|---|---:|---:|---:|
| Centre distance, km | −10.528 | 1.270 | −14.403 to −6.515 |
| Range rate, m/s | 0.000 | 0.008 | −0.036 to 0.033 |
| Perigee time, min (40) | 0.12 | 1.09 | −2.28 to 2.82 |
| Apogee time, min (40) | 0.10 | 0.89 | −1.63 to 2.58 |
| Full, New and quarter times, s (149) | −5.0 | 2.0 | −10.5 to 0.4 |
| Lit fraction, percentage points | 0.00001 | 0.00045 | −0.0009 to 0.0013 |

### Where the range bias sits

The comparison above left the bias of about −10.6 km unattributed. Placing the model's own site vector on the DE421 lunar centre reproduces all 365 archived Horizons DE441 site ranges to within 45 m (mean 9 m, SD 14 m). The site frame therefore contributes tens of metres along the line of sight, and the bias belongs to the lunar centre. With DE421 read at the model's own TT the centre distance is still 10.53 km short (SD 1.34 km), so ΔT does not explain it either.

The mean inverse distance of the model is 2.74 × 10⁻⁵ too large. That equals 0.094″ on the 3422.7″ leading term of the sine-parallax series in the vendored module. Over three years a constant offset and a pure scale factor fit about equally well (residual SD 1.34 and 1.39 km). The periodic remainder has its largest lines near 27 and 14.6 days, each below 1 km. The record lists these under offset_shape_matched_tt. Linking the bias to that constant is a diagnosis from the code and the residuals. The library's author has not confirmed it.

### Limits

DE421 dates from 2008, and its lunar orbit is extrapolated here. JPL quotes submetre accuracy for the fitted orbit. The Horizons DE441 check bounds the combined difference at 45 m for the 365 noons of 2027, far inside the offset under test. Phase times and the lit fraction use the model's site vector on both sides. They test the positions of the Sun and Moon, not the lunar rotation model or the definition of the events. The 69.184 s offset is 32.184 s by definition plus the 37 leap seconds in [IERS Bulletin C](https://datacenter.iers.org/data/latestVersion/bulletinC.txt). It assumes no further leap second through 2028. The page shows the model value without correction. Lunar laser ranging figures on the page are quoted from [Battat et al. 2023](https://doi.org/10.1088/1538-3873/aceb2f) and [Park et al. 2021](https://doi.org/10.3847/1538-3881/abd414). They describe station-to-reflector ranges, not the centre-to-centre distance.

## Release boundaries

- The NASA [2027 eclipse list](https://eclipse.gsfc.nasa.gov/OH/OH2027.html) supplies Earth-based date flags. Local solar contacts at Eagle and spatially resolved shadows are outside this model.
- The standing print plates and portrait frames in Git are v1.0.0. The updated booklet and the web calendar carry the new interpretation. Rebuild the candidate plates and frames using the README or the workflow artifact. Do not mix the old downloads with the candidate deposit.
- Before archiving, confirm creator names and identifiers, the final tag and deposition date. Reserve the version DOI, update the citation, metadata and distribution URLs, then recreate and verify the manifests. Include the verified texture ZIP with credits, both raw comparisons, the source snapshot and the pinned dependency record. CI artifacts are temporary.
- Retain the 2027 regression cases pending a second edition. A future year needs a reviewed eclipse list, independent ephemerides, a leap-year test and new artwork selections.
