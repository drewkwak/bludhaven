#!/usr/bin/env bash
# Inter subset for spike A: ASCII + a few UI symbols, wght axis pinned to 400..600.
set -euo pipefail
SRC=node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2
U="U+0020-007E,U+00A0,U+00B0,U+00B1,U+00B7,U+00D7,U+2013,U+2014,U+2018,U+2019,U+201C,U+201D,U+2022,U+2026,U+2191,U+2192,U+2193,U+2212"
pyftsubset "$SRC" --unicodes="$U" --flavor=woff2 --layout-features='kern,tnum,liga,calt' --output-file=/tmp/inter-var.woff2
python3 -c "
from fontTools.ttLib import TTFont; from fontTools.varLib import instancer
f=instancer.instantiateVariableFont(TTFont('/tmp/inter-var.woff2'),{'wght':(400,600)}); f.flavor='woff2'; f.save('public/fonts/inter-sub.woff2')"
ls -l public/fonts/inter-sub.woff2
