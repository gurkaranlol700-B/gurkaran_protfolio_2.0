/**
 * Reading facts out of a project's own files, without inventing any: the
 * README (title, first paragraph, feature bullets), the dependency manifests,
 * the file types, the git remote and the matching memory note. Pure: the
 * caller reads the files and passes their text in.
 */
import { toPlainText, truncateWords } from "../../../src/lib/content-core";

export const SUMMARY_MAX = 140;

// ------------------------------------------------------------ process claims

/**
 * Phrases the owner does not want in his copy ("from scratch", "by hand",
 * "hand-built"...). README text loses them before it is used; `copyLint`
 * flags them in copy someone wrote.
 */
const PROCESS_CLAIMS: ReadonlyArray<{ re: RegExp; to: string }> = [
  { re: /\s*\bfrom scratch\b/gi, to: "" },
  { re: /\s*\bby hand\b/gi, to: "" },
  {
    re: /\bhand[- ]?(built|made|written|coded|crafted|drawn|typeset|rolled)\b/gi,
    to: "$1",
  },
];

export function stripProcessClaims(text: string): {
  text: string;
  removed: boolean;
} {
  let out = text;
  for (const { re, to } of PROCESS_CLAIMS) out = out.replace(re, to);
  const removed = out !== text;
  out = out
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
  return { text: out, removed };
}

// -------------------------------------------------------------------- README

export type ReadmeFact = { section: string; text: string };
export type ReadmeInfo = {
  title?: string;
  /** First real paragraph as plain text (process claims removed). */
  paragraph?: string;
  /** Bullets and table rows from the descriptive sections. */
  facts: ReadmeFact[];
  /** True when a process claim was removed from the paragraph or a fact. */
  strippedClaims: boolean;
};

/** Sections that describe setup rather than the project itself. */
const SKIP_SECTION =
  /\b(install\w*|setup|set up|getting started|run|running|usage|build\w*|licen[cs]e|contribut\w*|requirements?|prerequisites?|development|deploy\w*|credits?|acknowledg\w*|support|faq|troubleshoot\w*|changelog|todo|roadmap|config\w*|environment)\b/i;
const MAX_FACTS = 15;

function normalise(md: string): string {
  return md
    .replace(/^﻿/, "")
    .replace(/\r\n?/g, "\n")
    .replace(/<!--[\s\S]*?-->/g, "\n")
    .replace(/```[\s\S]*?```/g, "\n")
    .replace(/~~~[\s\S]*?~~~/g, "\n");
}

/** `[text](url)` -> text, images dropped, whitespace collapsed. Keeps `code`. */
function inline(md: string): string {
  return md
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/(\*\*|__)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** "Skybound — Endless Runner" -> "Skybound". */
function mainTitle(heading: string): string {
  const plain = toPlainText(heading);
  return plain.split(/\s+[—–|]\s+/)[0].trim();
}

function isListLine(l: string): boolean {
  return /^\s{0,3}(?:[-*+]|\d+[.)])\s+/.test(l);
}

export function parseReadme(markdown: string): ReadmeInfo {
  const md = normalise(markdown);
  const lines = md.split("\n");
  let strippedClaims = false;

  // title: first ATX `# ` heading, or a setext one (`Title` over `===`)
  let title: string | undefined;
  for (let i = 0; i < lines.length; i++) {
    const atx = /^\s{0,3}#\s+(.+?)\s*#*\s*$/.exec(lines[i]);
    if (atx) {
      title = mainTitle(atx[1]);
      break;
    }
    if (
      i + 1 < lines.length &&
      lines[i].trim() &&
      /^\s{0,3}=+\s*$/.test(lines[i + 1])
    ) {
      title = mainTitle(lines[i]);
      break;
    }
  }

  // first real paragraph: not a heading, list, table, quote or badge row
  let paragraph: string | undefined;
  for (const block of md.split(/\n\s*\n/)) {
    const kept = block
      .split("\n")
      .filter((l) => !/^\s{0,3}#{1,6}(\s|$)/.test(l))
      .filter((l) => !/^\s{0,3}(?:=+|-+|\*{3,}|_{3,})\s*$/.test(l));
    if (kept.length === 0) continue;
    const first = kept[0];
    if (/^\s*\|/.test(first) || isListLine(first) || /^\s*>/.test(first)) {
      continue;
    }
    const text = toPlainText(kept.join("\n"));
    // badge rows and lines that are only a label ("Play it here: soon")
    if (!/\p{L}/u.test(text) || text.split(/\s+/).length < 6) continue;
    const s = stripProcessClaims(text);
    strippedClaims ||= s.removed;
    paragraph = s.text;
    break;
  }

  // facts: bullets and table rows outside the setup sections
  const facts: ReadmeFact[] = [];
  let section = "";
  let skip = false;
  let inTable = false;
  let tableHeader = true;
  let current: string[] | undefined;
  const flush = () => {
    if (!current) return;
    const s = stripProcessClaims(inline(current.join(" ")));
    strippedClaims ||= s.removed;
    if (s.text && /\p{L}/u.test(s.text)) facts.push({ section, text: s.text });
    current = undefined;
  };
  for (const line of lines) {
    const heading = /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
    if (heading) {
      flush();
      inTable = false;
      section = toPlainText(heading[1]);
      skip = SKIP_SECTION.test(section);
      continue;
    }
    if (skip) continue;
    if (/^\s*\|/.test(line)) {
      flush();
      if (!inTable) {
        inTable = true;
        tableHeader = true;
      }
      const cells = line
        .trim()
        .replace(/^\||\|$/g, "")
        .split("|")
        .map((c) => inline(c));
      if (cells.every((c) => /^:?-{2,}:?$/.test(c) || c === "")) continue;
      if (tableHeader) {
        tableHeader = false;
        continue;
      }
      const [head, ...rest] = cells.filter(Boolean);
      if (head && rest.length > 0) {
        const s = stripProcessClaims(`${head}: ${rest.join(", ")}`);
        strippedClaims ||= s.removed;
        facts.push({ section, text: s.text });
      }
      continue;
    }
    inTable = false;
    const bullet = /^\s{0,3}(?:[-*+]|\d+[.)])\s+(.+)$/.exec(line);
    if (bullet) {
      flush();
      current = [bullet[1]];
      continue;
    }
    if (current && /^\s{2,}\S/.test(line) && !isListLine(line)) {
      current.push(line.trim()); // wrapped bullet text
      continue;
    }
    flush();
  }
  flush();

  return {
    title,
    paragraph,
    facts: facts.slice(0, MAX_FACTS),
    strippedClaims,
  };
}

/**
 * A summary of at most 140 characters from a README paragraph: whole
 * sentences while they fit, otherwise the first sentence cut on a word.
 */
export function summaryFrom(paragraph: string): {
  summary: string;
  truncated: boolean;
} {
  const text = stripProcessClaims(paragraph).text;
  if (text.length <= SUMMARY_MAX) return { summary: text, truncated: false };
  const sentences = text.split(/(?<=[.!?])\s+/);
  let out = "";
  for (const s of sentences) {
    const next = out ? `${out} ${s}` : s;
    if (next.length > SUMMARY_MAX) break;
    out = next;
  }
  if (out) return { summary: out, truncated: false };
  return { summary: truncateWords(text, SUMMARY_MAX), truncated: true };
}

// --------------------------------------------------------------------- stack

export type StackItem = { name: string; source: string };

type Tech = {
  name: string;
  re: RegExp;
  /** Smaller names this one already says ("HTML5 Canvas" says "HTML"). */
  covers?: string[];
};

/** Technology names looked for in README and memory-note prose. */
const TECH: readonly Tech[] = [
  {
    name: "HTML5 Canvas",
    re: /\bHTML5? Canvas\b|\bCanvas API\b/i,
    covers: ["HTML"],
  },
  { name: "TypeScript", re: /\bTypeScript\b/i },
  { name: "JavaScript", re: /\bJavaScript\b/i },
  { name: "HTML", re: /\bHTML5?\b/ },
  { name: "CSS", re: /\bCSS3?\b/ },
  { name: "Python", re: /\bPython\b/i },
  { name: "C++17", re: /\bC\+\+17\b/, covers: ["C++"] },
  { name: "C++20", re: /\bC\+\+20\b/, covers: ["C++"] },
  { name: "C++", re: /(?<![\w+])C\+\+(?![\w+])/ },
  { name: "C#", re: /(?<![\w#])C#(?![\w#])/ },
  { name: "Rust", re: /\bRust\b/ },
  { name: "Kotlin", re: /\bKotlin\b/ },
  { name: "Lua", re: /\bLua\b/ },
  { name: "HLSL", re: /\bHLSL\b/ },
  { name: "GLSL", re: /\bGLSL\b/ },
  { name: "PowerShell", re: /\bPowerShell\b/i },
  { name: "Next.js", re: /\bNext\.js\b/i },
  { name: "React", re: /\bReact\b(?![- ]?(Three|Native))/ },
  { name: "Vite", re: /\bVite\b/ },
  { name: "Svelte", re: /\bSvelte\b/ },
  { name: "Vue", re: /\bVue(\.js)?\b/ },
  { name: "Tailwind CSS", re: /\bTailwind\b/i, covers: ["CSS"] },
  { name: "three.js", re: /\bthree\.js\b|\bthreejs\b/i },
  { name: "GSAP", re: /\bGSAP\b/ },
  { name: "WebGL", re: /\bWebGL\b/i },
  { name: "Node.js", re: /\bNode\.js\b/i },
  { name: "Express", re: /\bExpress(\.js)?\b(?= (server|app|API))/ },
  { name: "Electron", re: /\bElectron\b/ },
  { name: "FastAPI", re: /\bFastAPI\b/i },
  { name: "Flask", re: /\bFlask\b/ },
  { name: "Django", re: /\bDjango\b/ },
  { name: "SQLite", re: /\bSQLite\b/i },
  { name: "PostgreSQL", re: /\bPostgre(SQL|s)\b/i },
  { name: "Supabase", re: /\bSupabase\b/i },
  { name: "Firebase", re: /\bFirebase\b/i },
  { name: "Docker", re: /\bDocker\b/i },
  { name: "faster-whisper", re: /\bfaster-whisper\b/i, covers: ["Whisper"] },
  { name: "Whisper", re: /\bWhisper\b/ },
  { name: "CUDA", re: /\bCUDA\b/ },
  { name: "PyTorch", re: /\bPyTorch\b/i },
  { name: "Ollama", re: /\bOllama\b/i },
  { name: "ComfyUI", re: /\bComfyUI\b/i },
  { name: "Hunyuan3D", re: /\bHunyuan3D\b/i },
  { name: "n8n", re: /\bn8n\b/i },
  { name: "Direct3D 11", re: /\bDirect3D ?11\b|\bD3D11\b/i },
  { name: "Direct3D 12", re: /\bDirect3D ?12\b|\bD3D12\b/i },
  { name: "Win32", re: /\bWin32\b/i },
  { name: "Unreal Engine 5", re: /\bUnreal Engine ?5\b|\bUE ?5(\.\d+)?\b/ },
  { name: "Unity", re: /\bUnity\b(?= (engine|game|project|3D|2D))/i },
  { name: "Godot", re: /\bGodot\b/i },
  { name: "Blender", re: /\bBlender\b/ },
  { name: "FFmpeg", re: /\bFFmpeg\b/i },
  { name: "Playwright", re: /\bPlaywright\b/i },
  { name: "discord.py", re: /\bdiscord\.py\b/i },
  { name: "Discord.js", re: /\bdiscord\.js\b/i },
  { name: "PyInstaller", re: /\bPyInstaller\b/i },
];

/** npm package -> display name. */
const NPM: Record<string, string> = {
  next: "Next.js",
  react: "React",
  vue: "Vue",
  svelte: "Svelte",
  three: "three.js",
  "@react-three/fiber": "React Three Fiber",
  gsap: "GSAP",
  vite: "Vite",
  typescript: "TypeScript",
  tailwindcss: "Tailwind CSS",
  electron: "Electron",
  express: "Express",
  fastify: "Fastify",
  "discord.js": "Discord.js",
  "socket.io": "Socket.IO",
  prisma: "Prisma",
  "@prisma/client": "Prisma",
  "@supabase/supabase-js": "Supabase",
  firebase: "Firebase",
  "better-sqlite3": "SQLite",
  sqlite3: "SQLite",
  pg: "PostgreSQL",
  "fluent-ffmpeg": "FFmpeg",
  "@google/generative-ai": "Gemini API",
  "@google/genai": "Gemini API",
  openai: "OpenAI API",
};

/** Python distribution -> display name (names normalised to lower-case, `-`). */
const PYPI: Record<string, string> = {
  fastapi: "FastAPI",
  flask: "Flask",
  django: "Django",
  "faster-whisper": "faster-whisper",
  "openai-whisper": "Whisper",
  torch: "PyTorch",
  "discord-py": "discord.py",
  "google-generativeai": "Gemini API",
  "google-genai": "Gemini API",
  openai: "OpenAI API",
  ollama: "Ollama",
  pyinstaller: "PyInstaller",
  "opencv-python": "OpenCV",
  pygame: "Pygame",
  playwright: "Playwright",
  sqlalchemy: "SQLAlchemy",
  "yt-dlp": "yt-dlp",
  "silero-vad": "Silero VAD",
};

/** File extension -> language, for the file-type census. */
const EXT: Record<string, string> = {
  ts: "TypeScript",
  tsx: "TypeScript",
  js: "JavaScript",
  mjs: "JavaScript",
  jsx: "JavaScript",
  py: "Python",
  cpp: "C++",
  cc: "C++",
  hpp: "C++",
  c: "C",
  cs: "C#",
  rs: "Rust",
  go: "Go",
  java: "Java",
  kt: "Kotlin",
  swift: "Swift",
  lua: "Lua",
  gd: "GDScript",
  hlsl: "HLSL",
  glsl: "GLSL",
  html: "HTML",
  css: "CSS",
  ps1: "PowerShell",
  uproject: "Unreal Engine 5",
};

export const MAX_STACK = 6;

/** Technology names in prose, in order of first appearance. */
export function techInText(text: string): string[] {
  const hits: { name: string; at: number }[] = [];
  for (const t of TECH) {
    const m = t.re.exec(text);
    if (m) hits.push({ name: t.name, at: m.index });
  }
  return hits.sort((a, b) => a.at - b.at).map((h) => h.name);
}

function coveredBy(name: string): string[] {
  return TECH.filter((t) => t.covers?.includes(name)).map((t) => t.name);
}

function pep503(name: string): string {
  return name.toLowerCase().replace(/[-_.]+/g, "-");
}

/** Dependency names in a requirements.txt. */
export function requirementsNames(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/#.*/, "").trim())
    .filter((l) => l && !l.startsWith("-"))
    .map((l) => pep503(l.split(/[<>=!~;\[\s]/)[0]))
    .filter(Boolean);
}

/** Dependency names in a pyproject.toml (PEP 621 list or Poetry table). */
export function pyprojectNames(text: string): string[] {
  const names: string[] = [];
  const list = /^\s*dependencies\s*=\s*\[([\s\S]*?)\]/m.exec(text);
  if (list) {
    for (const m of list[1].matchAll(/["']([A-Za-z0-9_.-]+)/g)) {
      names.push(pep503(m[1]));
    }
  }
  const poetry =
    /^\[tool\.poetry\.dependencies\]\s*\n([\s\S]*?)(?=^\[|$(?![\s\S]))/m.exec(
      text
    );
  if (poetry) {
    for (const m of poetry[1].matchAll(/^\s*([A-Za-z0-9_.-]+)\s*=/gm)) {
      if (m[1].toLowerCase() !== "python") names.push(pep503(m[1]));
    }
  }
  return names;
}

export type StackInput = {
  readme?: string;
  /** Raw package.json text. */
  packageJson?: string;
  pyproject?: string;
  requirements?: string;
  /** Counts of files by lower-case extension (no dot). */
  extensions?: Record<string, number>;
  memoryNote?: string;
};

/**
 * The proposed stack, each item with where it came from. README mentions
 * come first (that is how the owner describes the project), then declared
 * dependencies, then the file types, then the memory note; at most six.
 */
export function detectStack(input: StackInput): StackItem[] {
  const out: StackItem[] = [];
  const has = (name: string) =>
    out.some((s) => s.name.toLowerCase() === name.toLowerCase());
  const add = (name: string, source: string) => {
    if (has(name)) return;
    if (coveredBy(name).some(has)) return;
    // "HTML5 Canvas" arriving after "HTML" replaces it
    const covers = TECH.find((t) => t.name === name)?.covers ?? [];
    for (let i = out.length - 1; i >= 0; i--) {
      if (covers.includes(out[i].name)) out.splice(i, 1);
    }
    out.push({ name, source });
  };

  if (input.readme) {
    const prose = toPlainText(normalise(input.readme));
    for (const n of techInText(prose)) add(n, "README");
  }

  if (input.packageJson) {
    try {
      const pkg = JSON.parse(input.packageJson) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      const deps = [
        ...Object.keys(pkg.dependencies ?? {}),
        ...Object.keys(pkg.devDependencies ?? {}),
      ];
      for (const d of deps) if (NPM[d]) add(NPM[d], "package.json");
    } catch {
      // unreadable package.json: no stack from it
    }
  }

  const py = [
    ...(input.pyproject ? pyprojectNames(input.pyproject) : []),
    ...(input.requirements ? requirementsNames(input.requirements) : []),
  ];
  if (input.pyproject || input.requirements) {
    const src = input.pyproject ? "pyproject.toml" : "requirements.txt";
    add("Python", src);
    for (const d of py) if (PYPI[d]) add(PYPI[d], src);
  }

  if (input.extensions) {
    const ext = input.extensions;
    const count = (lang: string) =>
      Object.entries(ext)
        .filter(([e]) => EXT[e] === lang)
        .reduce((n, [, c]) => n + c, 0);
    const langs = [...new Set(Object.keys(ext).map((e) => EXT[e]))]
      .filter((l): l is string => !!l)
      .sort((a, b) => count(b) - count(a));
    for (const lang of langs) {
      // a TypeScript project's few .js/.mjs config files are not "JavaScript"
      if (lang === "JavaScript" && count("TypeScript") > 0) {
        if (count("JavaScript") < count("TypeScript") * 0.3) continue;
      }
      add(lang, "file types");
    }
  }

  if (input.memoryNote) {
    for (const n of techInText(input.memoryNote)) add(n, "memory note");
  }

  return out.slice(0, MAX_STACK);
}

// --------------------------------------------------------------- git remote

export type RemoteRepo = { owner: string; name: string };

/** `https://github.com/o/n(.git)`, `git@github.com:o/n.git`, `ssh://...`. */
export function parseGithubRemote(url: string): RemoteRepo | undefined {
  const u = url.trim();
  const m =
    /^(?:https?:\/\/(?:[^@/]+@)?(?:www\.)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/i.exec(
      u
    );
  if (!m) return undefined;
  return { owner: m[1], name: m[2] };
}

/** Distinct `github.com/<owner>/<name>` repos named in a piece of text. */
export function githubReposIn(text: string): RemoteRepo[] {
  const seen = new Map<string, RemoteRepo>();
  for (const m of text.matchAll(
    /github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?=[\s)\]"'`>,;]|\/|$)/gi
  )) {
    const name = m[2].replace(/[.]+$/, "");
    const key = `${m[1]}/${name}`.toLowerCase();
    if (!seen.has(key)) seen.set(key, { owner: m[1], name });
  }
  return [...seen.values()];
}

// -------------------------------------------------------------- memory note

export type NoteFile = { file: string; text: string };

/**
 * The memory note about this project: the one that names its folder or its
 * GitHub repo most clearly. Undefined when none does.
 */
export function matchMemoryNote(
  notes: readonly NoteFile[],
  project: { folder: string; repo?: RemoteRepo }
): NoteFile | undefined {
  const folder = project.folder.replace(/[\\/]+$/, "");
  const forward = folder.replace(/\\/g, "/").toLowerCase();
  const back = folder.replace(/\//g, "\\").toLowerCase();
  const base = forward.split("/").pop() ?? "";
  const repoKey = project.repo
    ? `${project.repo.owner}/${project.repo.name}`.toLowerCase()
    : undefined;

  let best: { note: NoteFile; score: number } | undefined;
  for (const note of [...notes].sort((a, b) => a.file.localeCompare(b.file))) {
    if (/^memory\.md$/i.test(note.file.split(/[\\/]/).pop() ?? "")) continue;
    const t = note.text.toLowerCase();
    const tf = t.replace(/\\\\/g, "\\");
    let score = 0;
    if (tf.includes(forward) || tf.includes(back)) score += 3;
    if (repoKey && t.includes(repoKey)) score += 3;
    if (
      base.length >= 3 &&
      new RegExp(
        `[\\\\/]${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[\\\\/\`'"\\s]`
      ).test(tf)
    ) {
      score += 1;
    }
    if (score > 0 && (!best || score > best.score)) best = { note, score };
  }
  return best?.note;
}
