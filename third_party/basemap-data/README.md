
# Physical coastline source

`lsmask_5min_h.bin` is the original compressed 5-arcminute land/sea/lake mask
from the installed `basemap-data` 2.0.0 distribution (GSHHG/GSHHS physical data,
high shoreline resolution source). The package is licensed LGPL-3.0-or-later.
Its supplied COPYING and COPYING.LESSER notices are included here.
Upstream sources: https://github.com/matplotlib/basemap
and https://www.soest.hawaii.edu/wessel/gshhg/ .
The derivation used in OpenWDT-X is reproducible in `scripts/refine-atlas.py`:
mark land, average 2x2 raster samples, encode the resulting 2160x1080 mask.
No political borders, country attributes or jurisdictional claims are read
from this source. The physical data and its derivative retain their applicable
upstream license; the project's own source license is a separate decision.
The bundled v004 Earth source geometry is the previously documented Natural
Earth public-domain derivative, retained for reproducibility and tests.


## v006 vector addition

`gshhs_i.dat` and `gshhsmeta_i.dat` are the original intermediate-resolution
physical shoreline binary and metadata from the same installed basemap-data
distribution. They contain physical coastline/lake rings, not political
borders. `scripts/vector-atlas.py` validates, clips and simplifies these
geographic rings into the shipped two-level vector pack. Original data and
applicable LGPL notices accompany the derivative. The authored vector
geometry is not a claim of authoritative modern shoreline or legal boundaries.
