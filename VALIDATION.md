# Earth Phases 2027 comparison record

The published v1.0.0 response is unavailable. A fresh request on 15 December 2026 reproduced its four reported maxima to the recorded precision. The new response has a different hash. Both new raw JPL responses are preserved with headers and exact query URLs in [the comparison record](docs/data/comparison.json). Replay with `python tools/horizons.py --check`. The [daily differences](docs/data/residuals-2027.csv) are signed. Positive means Moon Twin is larger, except for the explicitly labelled difference between Horizons outputs. Azimuth wraps to [−180°, 180°).

## Why the range comparison changes

At [the pinned revision](https://github.com/uwarring82/moon-twin/blob/475b3bdd06d4c5416c42562e6b0f6dd127fc92d9/explorer/ephemeris.mjs), observerAt adds the site offset to GeoMoon at reception. bodyAt uses the geocentric origin for Earth. The resulting range is geometric. Emission time is used for orientation. The [Horizons observer table](docs/data/horizons.json) defines delta as apparent, accounting for light travel. The [second query](docs/data/horizons-geometric.json) uses VECTORS, table 6, VEC_CORR=NONE, the same lunar site, DE441 and the same 365 noon UT epochs.

| Signed difference in km | Mean | RMS | Maximum absolute |
|---|---:|---:|---:|
| Moon Twin − apparent | −10.957 | 28.954 | 51.746 |
| Geometric − apparent within Horizons | −0.391 | 26.942 | 40.335 |
| Moon Twin − geometric | −10.566 | 10.626 | 13.826 |

The first row equals the sum of the other two **per epoch**. The first residual changes sign 25 times. On 30 March, −51.74559 km decomposes into −39.78143 km from the range convention and −11.96416 km remaining. The Moon Twin minus geometric series has a standard deviation of about 1.13 km about its mean over the year. Its bias warrants investigation of the lunar position and site frames. No empirical offset was subtracted. These are model differences, not observational uncertainties. The noon comparison does not validate the times of extrema or eclipse visibility.

## Release boundaries

- The NASA [2027 eclipse list](https://eclipse.gsfc.nasa.gov/OH/OH2027.html) supplies Earth-based date flags. Local solar contacts at Eagle and spatially resolved shadows are outside this model.
- The standing print plates and portrait frames in Git are v1.0.0. The updated booklet and the web calendar carry the new interpretation. Rebuild the candidate plates and frames using the README or the workflow artifact. Do not mix the old downloads with the candidate deposit.
- Before archiving, confirm creator names and identifiers, the final tag and deposition date. Reserve the version DOI, update the citation, metadata and distribution URLs, then recreate and verify the manifests. Include the verified texture ZIP with credits, both raw comparisons, the source snapshot and the pinned dependency record. CI artifacts are temporary.
- Retain the 2027 regression cases pending a second edition. A future year needs a reviewed eclipse list, independent ephemerides, a leap-year test and new artwork selections.
