# Hanken Grotesk subsets

The app ships two slices of Hanken Grotesk (OFL-1.1, from `@fontsource-variable/hanken-grotesk`
5.3.0, `files/hanken-grotesk-latin-wght-normal.woff2`), both with the weight axis pinned to 400–600
and the features kern, liga, calt and locl. Its figures are tabular by default, so columns of
numbers line up without a `tnum` feature.

| File | Characters | Loaded |
| --- | --- | --- |
| `apps/web/src/fonts/hanken-sub.woff2` | ASCII and the UI symbols (– — ' " • … − ↑ ↓ ± × ° ·) | every page (preloaded) |
| `apps/web/src/fonts/hanken-latin1.woff2` | ¡ « » ¿ and À–ÿ (Spanish and accented names) | only when a page has one of them (`unicode-range`) |

Rebuild both (needs `pip install fonttools brotli`):

```sh
fonttools varLib.instancer hanken-grotesk-latin-wght-normal.woff2 wght=400:600 -o hk-400-600.ttf
pyftsubset hk-400-600.ttf --unicodes="U+0020-007E,U+00A0,U+00B0,U+00B1,U+00B7,U+00D7,U+2013,U+2014,U+2018,U+2019,U+201C,U+201D,U+2022,U+2026,U+2191,U+2193,U+2212" \
  --layout-features="kern,liga,calt,locl" --flavor=woff2 --output-file=hanken-sub.woff2
pyftsubset hk-400-600.ttf --unicodes="U+00A1,U+00AB,U+00BB,U+00BF,U+00C0-00FF" \
  --layout-features="kern,liga,calt" --flavor=woff2 --output-file=hanken-latin1.woff2
```

The fallback face in `app.css` scales Arial to Hanken Grotesk's average width (size-adjust 100.6%)
and line box (ascent 99.4%, descent 30.1%), so swapping in the web font shifts no text.

Arrows (→ ↵) and ⌘ are not in the font; they come from the system font. Chinese and other
languages it does not cover use the system font stack (PingFang SC, Microsoft YaHei, Noto Sans
CJK), never a downloaded font: a CJK web font is megabytes. See ADR 0037.

The share cards (`apps/og/fonts`) use static 400, 500 and 600 instances of the same font as WOFF (satori reads no variable fonts and no WOFF2), cut from the same source with `fonttools varLib.instancer ... wght=N` and `pyftsubset --flavor=woff` over Latin-1 plus the UI symbols.
