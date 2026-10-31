# Vendored fonts

Latin-subset variable woff2 files, committed so the build fetches nothing from
the network. Loaded via `next/font/local`. All three are licensed under the
SIL Open Font License 1.1 (full text in the `*-OFL.txt` files).

| File                             | Family         | Axes                                   | npm package                           | Version | Source file                              |
| -------------------------------- | -------------- | -------------------------------------- | ------------------------------------- | ------- | ---------------------------------------- |
| `jost-latin-var.woff2`           | Jost           | wght 100-900                           | `@fontsource-variable/jost`           | 5.3.0   | `jost-latin-wght-normal.woff2`           |
| `jetbrains-mono-latin-var.woff2` | JetBrains Mono | wght 100-800                           | `@fontsource-variable/jetbrains-mono` | 5.3.0   | `jetbrains-mono-latin-wght-normal.woff2` |
| `archivo-latin-wdth-var.woff2`   | Archivo        | wght 100-900, wdth 62-125% (full axes) | `@fontsource-variable/archivo`        | 5.3.0   | `archivo-latin-wdth-normal.woff2`        |

Archivo is used only on `/specimen`. The fontsource packages were downloaded
with `npm pack` into a temp folder and are not dependencies of this project.
