# Earth Phases 2027

**[Ulrich Warring](https://uwarring82.github.io/me/)** · Physikalisches Institut, University of Freiburg, Germany

**Version 1.1.0** adds fields to both tables. [Validation and archive notes](VALIDATION.md) explain the two JPL range conventions. The links below point to the public site and the original v1.0.0 release. The rebuilt A3 plates and 4K frames belong to the 1.1.0 archive deposit.

[Open the calendar](https://uwarring82.github.io/earth-phases/) · [Live Earth](https://uwarring82.github.io/earth-phases/live.html) · [Design history](https://uwarring82.github.io/earth-phases/history.html) · [Sources](https://uwarring82.github.io/earth-phases/sources.html) · [Download the release](https://github.com/uwarring82/earth-phases/releases/tag/v1.0.0)

What would a lunar calendar show if you kept it on the Moon? This outreach prototype uses [Moon Twin](https://github.com/uwarring82/moon-twin) to look back at Earth from the Apollo 11 landing site, one day at a time. Try [2 August](https://uwarring82.github.io/earth-phases/#2027-08-02) and [31 August](https://uwarring82.github.io/earth-phases/#2027-08-31). Both dates have a full Earth. The 2 August noon view omits the Moon’s shadow during a total solar eclipse.

[![January calendar with the view of Earth from Eagle on 1 January 2027](docs/assets/preview.png)](https://uwarring82.github.io/earth-phases/)

## Editions

| Edition | How to use it |
| --- | --- |
| [Interactive calendar](https://uwarring82.github.io/earth-phases/) | Choose a day, use arrow keys in the grid or jump by month. Copy the address to share the selected date. |
| [Monthly wall calendar](https://uwarring82.github.io/earth-phases/print/earth-phases-2027-a3.pdf) | Twelve A3 portrait pages. Print on A3 or fit to A4, single-sided. |
| [Year poster](https://uwarring82.github.io/earth-phases/print/earth-phases-2027-year-a2.pdf) | A2 portrait. Read down each month. Colored weekday abbreviations mark weekends. |
| [Large year poster](https://uwarring82.github.io/earth-phases/print/earth-phases-2027-year-a0.pdf) | A0 portrait with a 12 mm white border for roll printers without borderless printing. |
| [4K portrait ZIP](https://github.com/uwarring82/earth-phases/releases/download/v1.0.0/earth-phases-2027-4k.zip) · [Individual months](docs/frames/) | Twelve sRGB JPEGs at 2160 × 3840 for portrait displays such as The Frame. Use a 9:16 screen and fit the whole image. Portrait display and import options depend on the device. |
| [Companion booklet](https://uwarring82.github.io/earth-phases/print/earth-phases-2027-guide.pdf) | Two A4 pages cover Bethge’s original, the observing site and references. |

The lunar-gray QR codes and their clickable equivalents open [Moon Twin’s surface explorer](https://uwarring82.github.io/moon-twin/surface.html?time=2027-01-01T12:00:00Z&target=Earth). Each monthly code follows the large view, the poster uses 1 January and the interactive code follows the selected date. The guide uses the first sample on each page. Some readers may need support for light-on-dark codes. The explorer needs WebGL 2.

## Live Earth

[Live Earth](https://uwarring82.github.io/earth-phases/live.html) simulates the view from **Tranquility Base, Apollo 11**. The globe is drawn in one finish, gold on graphite: a silver-to-gold dayside and a marine-blue night with gold city lights on a graphite background. The [renderer](docs/live-render.mjs) keeps the two earlier studies on marine blue, which the page no longer offers.

The page reads from top to bottom. Title and clock come first, then the globe, then three readings: lit fraction, centre-to-centre distance and altitude. **Phase cycle**, **Distance cycle** and **From Eagle** follow in the same order, and the notes open on request. The lettering is [Jost](docs/assets/fonts/jost-OFL.txt), an open typeface in the manner of Futura, which NASA used on the [Apollo 11 lunar plaque](https://fontsinuse.com/uses/56966). The calendar, plates and booklet keep their own typefaces.

The top of the globe points towards the observer’s zenith, so Earth’s north pole can appear near the side of the disk. Under **From Eagle**, **To Earth’s centre** is the geometric distance from the Apollo 11 site in kilometres, rounded to the nearest kilometre. **Sources and further reading** opens the simulation notes, design history, credits, Moon Twin comparison and the infrared map when available.

### Telescope

The globe itself comes from [Earth Twin](https://github.com/uwarring82/earth-twin). Live Earth loads its [telescope module](https://github.com/uwarring82/earth-twin/blob/main/docs/scope.md) from the Earth Twin site and hands it three things through the [bridge](docs/live-twin.mjs): the view from Eagle, the subsolar point and the cloud image. Pinch, double tap, double click or scroll with Ctrl or ⌘ to magnify, up to 3,072×. The observer stays on the Moon. Places near the edge of the disc remain foreshortened and the far side stays out of reach. A line under the globe gives the magnification, the place at the centre, its angle from vertical and the spacing of the terrain grid in use.

Earth Twin supplies all surface detail: ETOPO 2022 relief, terrain tiles, seafloor grids and contours. This repository keeps the lunar geometry, every reading and their checks. The picture therefore changes when Earth Twin publishes a release, and [docs/SHA256SUMS](docs/SHA256SUMS) cannot cover the module. Earth Twin pins and lists its own files. Live Earth accepts interface 1 only and shows the loaded release under **Sources and further reading**.

The page draws its [own globe](docs/live-render.mjs) first. It keeps that globe, without magnification, when the module fails to load within 30 seconds, when the interface differs, and while the Moon’s shadow crosses Earth, because Earth Twin has no eclipse. From 4× the module requests terrain and depths from Mapterhorn, Mapzen Terrain Tiles on AWS, NOAA NCEI, EMODnet and jsDelivr. These requests reveal the viewed region to those services. The page says so beside the globe.

**Now** is the device clock in UTC, updated every second. The [camera](docs/live-geometry.mjs) and [renderer](docs/live-render.mjs) recompute the globe every five seconds while visible. Earth turns at its light-time-corrected orientation. The Sun sets the day–night boundary. The Moon Twin link uses the UTC of the rendered frame. The [eclipse model](docs/live-shadow.mjs) approximates the Moon’s shadow on a spherical Earth using the overlap of uniform solar and lunar disks. The percentage is the geometric phase, independent of eclipse darkening.

**Phase cycle** lists the five events from one New Earth to the next, found as in the calendar. **Distance cycle** gives the rate of change of the distance between the two centres. A curve follows the current orbit from perigee to perigee. Hover, touch or use the arrow keys to read other instants. **From Eagle** adds the light time to Earth’s centre and Earth’s apparent diameter. The [orbit module](docs/live-orbit.mjs) computes both from the same frame as the globe.

These readings are model values. The distance carries the offset given under [Distance accuracy](#distance-accuracy). Against JPL DE421, perigee and apogee times agree within 3 minutes and phase times within 11 s. **Accuracy and laser ranging** sets these figures beside lunar laser ranging on a logarithmic scale, with numbered references as on the Sources page, and links the [ILRS data sources](https://ilrs.gsfc.nasa.gov/science/scienceContributions/lunar_data.html). By the [NASA table](https://nssdc.gsfc.nasa.gov/planetary/lunar/lunar_sites.html) that gives the viewpoint, Apollo 11’s retroreflector at 0.67345° N, 23.47307° E stands about 22 m away. [Comparison record](docs/data/live-reference.json) · [Validation notes](VALIDATION.md)

The globe carries an Earth-fixed layer of **satellite clouds** from EUMETSAT’s [Geostationary Ring 10.8 µm infrared composite](https://view.eumetsat.int/productviewer/productDetails/mumi%3Aworldcloudmap_ir108). The browser reads the [WMS catalogue](https://view.eumetsat.int/geoserver/mumi/worldcloudmap_ir108/ows?service=WMS&request=GetCapabilities&version=1.3.0) every 15 minutes while the page is visible. It requests a dated, north-up world map when a new composite appears. **Cloud composite** is the nominal UTC of this three-hourly product. Individual exposures can differ in age. The observed patterns stay fixed to the map between updates. The simulation makes no weather prediction.

The [cloud overlay](docs/live-clouds.mjs) estimates opacity from infrared image brightness with latitude-dependent suppression of cold ground. Cold surfaces can still resemble clouds, and warmer low clouds may be missed. Transparent polar gaps have no overlay. If the feed fails, the last image remains eligible for up to six hours from its nominal time. Otherwise the simulation continues without a cloud layer. Uncovered areas do not imply clear skies. The land and city lights are static. Only the optional cloud layer needs an external connection.

## Design credit

The [Bethge Mondkalender](https://www.bethge.store/mondkalender-2027-phases-of-the-moon/509119/) inspired the daily sequence and changes of color. This independent calendar uses a lunar observing frame, orbital sight marks, rendered terrestrial maps and a Monday-first grid. No Bethge images, templates or logos are included. The [history](https://uwarring82.github.io/earth-phases/history.html) follows the 2017 anniversary edition, the [2026 Gmund Award](https://www.gmund.com/en_int/magazine/make-your-work-famous-the-winners-have-been-announced/) and the 2027 edition. No affiliation or endorsement is implied.

## Calendar method

The [NASA lunar module coordinates](https://nssdc.gsfc.nasa.gov/planetary/lunar/lunar_sites.html) are 0.67416° N, 23.47314° E. [Moon Twin at short commit hash 475b3bd](https://github.com/uwarring82/moon-twin/blob/475b3bdd06d4c5416c42562e6b0f6dd127fc92d9/explorer/ephemeris.mjs) places the observer on a 1737.4 km sphere, the Moon’s [volumetric mean radius](https://nssdc.gsfc.nasa.gov/planetary/factsheet/moonfact.html). Its skyAt routine uses [Astronomy Engine 2.1.19](https://github.com/cosinekitty/astronomy) and evaluates Earth orientation at emission time. The assumed Earth radius is 6378.137 km, the [equatorial radius](https://nssdc.gsfc.nasa.gov/planetary/factsheet/earthfact.html). Horizons states the same two radii in its [archived response](docs/data/horizons.json). Astronomy Engine itself derives the lunar distance with 6378.1366 km. The 0.4 m difference does not matter here. The projected local zenith points up in each picture. Earth’s north can point sideways.

At **12:00 UTC** each day the [forecast](tools/forecast.mjs) records topocentric geometry. If the light vector points from Earth to the Sun and the positive camera z axis points to the observer, the illuminated fraction is (1 + light_z) / 2. The [renderer](tools/globes.py) samples equirectangular maps on an orthographic sphere. Disk sizes are normalized for comparison. Rotation and the direction of sunlight come from the simulation. The 2027 calendar uses static cloud and city-light maps. Color, brightness, atmospheric glow and the decorative stars are illustrative. No predicted weather, terrain occultation or eclipse shadow appears on the globe.

The [event table](docs/data/events-2027.csv) uses solarAt to refine daily brackets of maxima (full), minima (new) and 50% crossings (first quarter when increasing, last when decreasing). Times are rounded to the nearest minute. The event names apply to the UTC day containing the event. The disk and percentage always refer to noon. Extrema need not reach exactly 0% or 100%. Lunar phases seen from Earth are approximately complementary. [USNO’s January dates](https://aa.usno.navy.mil/calculated/moon/phases?date=2026-08-12&format=p&nump=50&submit=Get+Data) provide a sanity check.

We compared all 365 noon samples to [NASA/JPL Horizons](https://ssd.jpl.nasa.gov/horizons/manual.html), DE441, with the same lunar coordinates. Maximum absolute differences were 0.003043 percentage points in illumination, 0.002771° in altitude and 0.007171° in azimuth, rounded upward. This compares two computed models with different frames and apparent-position conventions. It does not establish observational errors or event-time accuracy. [Request and comparison](docs/data/comparison.json) · [Comparison script](tools/horizons.py)

### Distance accuracy

Every distance in the calendar and on Live Earth is a model value that runs short of JPL’s ephemerides. No offset is added back.

| Reference | Sample | Mean | Range |
| --- | --- | ---: | ---: |
| JPL Horizons, DE441, geometric range | 365 noons of 2027 | 10.6 km short | 6.5 to 13.8 km short |
| [JPL DE421](https://ipnpr.jpl.nasa.gov/progress_report/42-178/178C.html) | every ten minutes, 2026 to 2028 | 10.5 km short | 6.5 to 14.4 km short |

The two ephemerides agree within 45 m at those noons, so both rows describe one offset. It sits in the lunar series of Astronomy Engine. The 51.75 km published with v1.0.0 compares with Horizons’ apparent range, which includes light time and is not a like-for-like distance. [Horizons record](docs/data/comparison.json) · [DE421 record](docs/data/live-reference.json) · [Validation notes](VALIDATION.md)

## Open data and citation

Every print file carries a references block with the v1.1.0 DOI and the DOI for all versions. The current print files are newer than the v1.1.0 deposit and go into the next Zenodo version.

For this edition cite **Warring, U. (2026). Earth Phases 2027: Tranquility Base, v1.1.0. Zenodo. [https://doi.org/10.5281/zenodo.25245420](https://doi.org/10.5281/zenodo.25245420)**. For the original edition cite **Earth Phases contributors (2026). Earth Phases 2027, v1.0.0.** [Versioned release](https://github.com/uwarring82/earth-phases/releases/tag/v1.0.0). Candidate metadata is in [CITATION.cff](CITATION.cff) · [Schema.org Dataset metadata](docs/data/metadata.jsonld) · [SHA-256 manifest](docs/SHA256SUMS). Include the [pinned Moon Twin revision](https://github.com/uwarring82/moon-twin/tree/475b3bdd06d4c5416c42562e6b0f6dd127fc92d9) for scientific reuse.

The release provides versioned HTTPS identifiers and open formats working towards the [FAIR principles](https://www.go-fair.org/fair-principles/). GitHub hosts the source, metadata and data. Release 1.1.0 is archived on Zenodo under the DOI [10.5281/zenodo.25245420](https://doi.org/10.5281/zenodo.25245420).

- Daily predictions are available in [CSV](docs/data/earth-2027.csv) and [JSON](docs/data/earth-2027.json).
- Phase events are available in [CSV](docs/data/events-2027.csv) and [JSON](docs/data/events-2027.json).
- The Live Earth comparison with JPL DE421 is available in [JSON](docs/data/live-reference.json).

| Field | Meaning |
| --- | --- |
| utc | ISO 8601 UTC instant. Noon in daily records, event minute in the event file. |
| phase | Event name or waxing/waning crescent/gibbous. Waxing means increasing illuminated area. |
| event_utc | Event time on the same UTC date, otherwise empty. On 13 April the last quarter occurs at 23:08 UTC while the noon disk is 55.3% lit. |
| eclipse | Earth-based eclipse type on that date, otherwise empty. These five flags do not imply local visibility or shadow at noon. |
| fraction | Illuminated area fraction, 0 to 1, evaluated at the listed instant. |
| altitude_deg, azimuth_deg | Earth’s center in degrees above the reference horizon and clockwise from local north. |
| distance_km, diameter_deg | Observer-to-center range in km and apparent angular diameter in degrees. |
| light, prime, pole | Unit vectors toward the Sun, the equator at Greenwich longitude and the north pole. JSON arrays and CSV suffixes x, y, z give image right, image up, toward Eagle. |

## Run and rebuild

Serve the checked-in site without a build step using `python3 -m http.server 8000 --bind 127.0.0.1 --directory docs` and open [localhost](http://127.0.0.1:8000/). The core calendar runs locally. External links require a connection.

The offline checks include the live camera against 365 daily records, JPL Horizons and 49 phase events, eclipse examples, map alignment and cloud age. They hold the distance and cycle readings to stored DE421 apsides and samples. For the optional Live Earth browser test, run `node tools/test_live.cjs` with Playwright and its Chromium installed. Set `CHROMIUM_PATH` to use an existing Chromium executable. Set `BROWSER=firefox` or `BROWSER=webkit` to test another installed engine. The test serves local files and synthetic infrared data offline, including a failed update, expiration and a UTC year boundary in a non-UTC time zone.

To regenerate the release from the project root, use Python 3.12, Node.js 22 or newer and Poppler with pdftoppm. The initial fetch uses the public repositories and map provider. Substitute `python tools/inputs.py --moon-twin /path/to/clone` to read Moon Twin from local Git objects. Module and map hashes are checked before use.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python tools/inputs.py
node tools/forecast.mjs
python tools/horizons.py
python tools/globes.py
python tools/live_maps.py
python tools/codes.py
python tools/plates.py
python tools/guide.py
python tools/check.py
python tools/scan.py
python tools/manifest.py
```

The cache and screen ZIP are in `tmp/`. The comparison reads the two frozen Horizons responses offline. Run `python tools/horizons.py --check` to verify the daily residuals and summary. After a full build, `tmp/earth-phases-textures.zip` contains the three credited maps. Pass `--maps-archive PATH` to inputs.py to restore them without the provider. Font files ship locally. Compression, library versions and floating-point rounding can change output hashes on other systems. To check a fresh checkout without rebuilding, run `python tools/check.py` and `(cd docs && shasum -a 256 -c SHA256SUMS)`.

To repeat the DE421 comparison, install `skyfield==1.55` and `skyfield-data==7.0.0`, which bundles the ephemeris. Then run `node tools/live_reference.mjs` and `python tools/live_reference.py`. The script checks the SHA-256 of de421.bsp before use.

## Related

[Human Vision Model](https://github.com/uwarring82/human-vision-model) is a research prototype that may later help to ask what an observer on the Moon would see; this calendar does not use it and predicts no visibility.

## Reuse

| Paths | Terms |
| --- | --- |
| tools/, docs/*.js, docs/live-*.mjs, stylesheet code and docs/assets/grain.svg | [MIT](LICENSES/MIT.txt) |
| Original numerical tables, metadata and derived residuals in docs/data/ | [CC0 1.0](LICENSES/CC0-1.0.txt) |
| docs/data/horizons*.json | NASA/JPL Horizons responses with original notices |
| Writing, preview, docs/assets/earth/, docs/assets/month/, docs/frames/ and docs/print/ | [CC BY 4.0](LICENSES/CC-BY-4.0.txt), with the credits below |
| docs/assets/live/ | Day and night textures adapted under [CC BY 4.0](LICENSES/CC-BY-4.0.txt) |
| docs/vendor/ | Astronomy Engine 2.1.19, MIT, [notice and module hash](docs/vendor/NOTICE.txt) |
| docs/assets/fonts/ | SIL OFL 1.1, see bundled notices |

- Original calendar software is [MIT licensed](LICENSE). Numerical tables and dataset metadata are released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
- Original writing, layout, calendar plates and renders are [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Credit Earth Phases contributors and the texture authors. State any changes.
- Map credit for reuse is **Solar System Scope / INOVE, Earth Day Map, Earth Clouds and Earth Night Map, based on NASA imagery, projected, composited and relit for Earth Phases 2027**. [Sources and license](https://www.solarsystemscope.com/textures/) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · [Map hashes](tools/inputs.py)
- For Live Earth, [live_maps.py](tools/live_maps.py) downsamples the verified day and night maps to WebP and retains the red channel for city lights. When satellite clouds are shown, the view contains modified EUMETSAT data from the year displayed. The browser requests these directly from [EUMETView](https://view.eumetsat.int/). No satellite composites are bundled.
- [Chakra Petch](docs/assets/fonts/chakra-OFL.txt) and [Space Mono](docs/assets/fonts/space-OFL.txt) are from [Google Fonts](https://github.com/google/fonts) under SIL OFL 1.1.
- [Jost](docs/assets/fonts/jost-OFL.txt), Latin subset of the variable font from [Fontsource](https://fontsource.org/fonts/jost) 6.0.1, is by the Jost Project Authors under SIL OFL 1.1. Live Earth uses it.
- Moon Twin is an external build input. Its original code is neither bundled nor relicensed. See [Moon Twin credits](https://uwarring82.github.io/moon-twin/docs/reuse.html). The comparison credits NASA/JPL Horizons. Third-party sources retain their respective terms.
