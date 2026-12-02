# Inter subsets

The app ships two slices of Inter 4 (OFL-1.1, from `@fontsource-variable/inter` 5.3.0,
`files/inter-latin-wght-normal.woff2`), both with the weight axis pinned to 400–600 and the
features kern, tnum, liga and calt.

| File | Characters | Loaded |
| --- | --- | --- |
| `apps/web/src/fonts/inter-sub.woff2` | ASCII and the UI symbols (– — ' " • … − → ↑ ↓ ± × °) | every page (preloaded) |
| `apps/web/src/fonts/inter-latin1.woff2` | ¡ « » ¿ and À–ÿ (Spanish and accented names) | only when a page has one of them (`unicode-range`) |

Rebuild the accented slice (needs `pip install fonttools brotli`):

```sh
fonttools varLib.instancer inter-latin-wght-normal.woff2 wght=400:600 -o inter-400-600.ttf
pyftsubset inter-400-600.ttf --unicodes="U+00A1,U+00AB,U+00BB,U+00BF,U+00C0-00FF" \
  --layout-features="kern,tnum,liga,calt" --flavor=woff2 --output-file=inter-latin1.woff2
```

Chinese and other languages Inter does not cover use the system font stack (PingFang SC,
Microsoft YaHei, Noto Sans CJK), never a downloaded font: a CJK web font is megabytes. See ADR 0037.
