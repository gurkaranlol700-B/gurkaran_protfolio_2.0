# Cover sources

Every `public/media/<slug>/` was produced by `npx tsx scripts/media.ts` from
`media-src/<slug>/cover.*` (git-ignored). This file records where each raw
input came from and the crop used (`media-src/<slug>/crop.json`, `{x,y,w,h}` in
source pixels). Typographic covers are drawn by
`npx tsx scripts/cover-template/render-covers.ts` before `media.ts` runs.

`captures/...` is relative to `C:\Users\Intel\Desktop\claude\portfolio-media-src\`.

## Photographs and screenshots

| Slug                | Source file                                                                                                       | Source size   | crop.json                                                                             | Notes                                                                                                                                                                                                                                                                                                                               |
| ------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vaid-jewellers`    | `captures/vaid-v4/scroll-1.png`                                                                                   | 2880x1800     | `{"x":940,"y":288,"w":1720,"h":1075}`                                                 | V4's 3D ring viewer. Cropped to the ring and the metal/size picker so the demo price lines stay out of frame. `gallery-v2-hero.png`, `gallery-v3-hero.png`, `gallery-v4-hero.png` (the v2, v3 and v4 hero captures) are kept in `media-src/` only. The V1 desktop hero is deliberately not used: it shows the shop's phone numbers. |
| `seawall`           | `D:\UnrealProjects\Seawall\Art\Preview\ue_room2.png`                                                              | 1503x862      | `{"x":110,"y":0,"w":1379,"h":862}`                                                    | Cropped to drop the editor axis widget (bottom-left).                                                                                                                                                                                                                                                                               |
| `reread`            | `captures/reread/hero.png`                                                                                        | 2880x1800     | `{"x":518,"y":216,"w":1843,"h":1152}`                                                 | Logged-out landing. Cropped above the stats row: those numbers are seeded demo data and are not shown.                                                                                                                                                                                                                              |
| `journey-of-words`  | `C:\Users\Intel\Desktop\claude\journey-of-words\qa\station-4-final-desktop.png`                                   | 1440x1000     | `{"mode":"contain","background":"night","padding":48,"x":0,"y":118,"w":1405,"h":783}` | Whole viewport (including the full pager and its chip) on a night canvas; drops the header strip with the school name, the blank band under the viewport and the scrollbar.                                                                                                                                                         |
| `indigo-deck`       | `C:\Users\Intel\Desktop\claude\indigo-english-ppt\qa\slide_01.png`                                                | 1920x1080     | `{"mode":"contain","background":"night","padding":80,"x":0,"y":28,"w":1904,"h":1024}` | Slide 1 only (title slide, no names of classmates), whole slide with its own margins at 0.76x on a night canvas; the slide's black frame bands are trimmed.                                                                                                                                                                         |
| `blender-mcp-robot` | `C:\Users\Intel\Desktop\claude\blender-mcp\robot_hero.png`                                                        | 1920x1080     | `{"x":335,"y":140,"w":1280,"h":800}`                                                  | Cropped in on the robot.                                                                                                                                                                                                                                                                                                            |
| `ai-3d-lab`         | `D:\AI\output3d\blender_render.png`                                                                               | 1000x700      | `{"mode":"contain","background":"night","padding":60,"maxScale":1}`                   | Blender render of one generated mesh, whole frame at 1x (no upscale) on a night canvas.                                                                                                                                                                                                                                             |
| `cambrian-quill`    | three of `C:\Users\Intel\Desktop\claude\traverse-site\img\*-front.jpg`: `04-summit`, `q03-the-light`, `03-ridges` | 820x1150 each | none                                                                                  | Composed on paper with `scripts/cover-template/cambrian.html` (via `render-covers.ts`), 1600x1000.                                                                                                                                                                                                                                  |

## Typographic covers (`kind: "type"`)

No usable screenshot exists yet, so these are drawn from the site's own tokens
and fonts (Archivo title, JetBrains Mono labels, one coral dot). They are
listed in `public/media/covers.json` with `"kind": "type"`; replace one by
dropping a real capture at `media-src/<slug>/cover.png`, setting `kind: "photo"`
in `scripts/lib/media/project-meta.ts`, and rerunning `media.ts`.

`skybound`, `classic-snake`, `voice-typer`, `ai-email-agent`, `claude-skills`,
`boost-beats-bot`, `beacon`, `wukong-exp-dial`, `bst-deck`.

`bst-deck` was a crop of slide 1 (`bst-marketing-ppt\slides\s01.png`) until review:
that slide carries a film still (a third-party image) and no crop of it composes
well, so the cover is drawn instead. Code tags on typographic covers and OG cards
show the code and slashes only (`GAME//`), never a number.

## Not processed

`wukong-ngplus-research` is hidden: `media.ts` refuses it, and it is not in the
list of known media projects.
