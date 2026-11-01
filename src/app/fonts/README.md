# Vendored fonts

Latin-subset variable woff2 files, committed so the build fetches nothing from
the network. Loaded via `next/font/local`. All three are licensed under the
SIL Open Font License 1.1 (full text in the `*-OFL.txt` files). None of the
licences declares a Reserved Font Name, so modified copies may keep the name.

| File                             | Family         | Axes                       | Size     | npm package                           | Version | Source file                              |
| -------------------------------- | -------------- | -------------------------- | -------- | ------------------------------------- | ------- | ---------------------------------------- |
| `archivo-latin-var.woff2`        | Archivo        | wght 400-700, wdth 100-125 | 53,840 B | `@fontsource-variable/archivo`        | 5.3.0   | `archivo-latin-wdth-normal.woff2`        |
| `jetbrains-mono-latin-var.woff2` | JetBrains Mono | wght 100-800               | 40,404 B | `@fontsource-variable/jetbrains-mono` | 5.3.0   | `jetbrains-mono-latin-wght-normal.woff2` |
| `jost-latin-var.woff2`           | Jost           | wght 100-900               | 26,576 B | `@fontsource-variable/jost`           | 5.3.0   | `jost-latin-wght-normal.woff2`           |

- **Archivo** is the site family (display and text). It is preloaded on every
  page, so it is cut down to the axes the site uses: the fontsource file
  (90,104 B; wght 100-900, wdth 62-125) was partially instanced and re-subset
  to the Google Fonts "latin" range (below), giving 53,840 B (-40%).
- **Jost** is only used by the `/specimen` comparison (`src/app/specimen/fonts.ts`).
- The fontsource packages were downloaded with `npm pack` into a temp folder
  and are not dependencies of this project.

## How `archivo-latin-var.woff2` was made

fontTools 4.68.0 with brotli 1.2.1 (`py -3.12 -m pip install --user fonttools brotli`),
from the fontsource file `archivo-latin-wdth-normal.woff2`:

```sh
# 1. Limit the axes (default instance stays wght 600, wdth 100).
py -3.12 -m fontTools.varLib.instancer archivo-latin-wdth-normal.woff2 \
  wght=400:700 wdth=100:125 -o archivo-inst.ttf

# 2. Re-subset to Latin, keep every OpenType feature, drop hinting, write woff2.
py -3.12 -m fontTools.subset archivo-inst.ttf \
  --unicodes="U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD" \
  --layout-features='*' --no-hinting --desubroutinize \
  --flavor=woff2 --output-file=archivo-latin-var.woff2
```

Checked after cutting: 224 mapped characters, features
`ccmp dnom frac liga locl numr pnum rvrn tnum kern mark mkmk` intact, and at
five sample locations (400/100, 500/100, 600/112, 650/125, 700/125) every
glyph's outline matches the original to within 1.25 font units (of 1000) and
every advance to within 1 unit.
