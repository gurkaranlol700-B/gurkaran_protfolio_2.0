/**
 * The undo journal for one add-project run. Every file the run creates or
 * changes is recorded first, so `rollback()` can put the portfolio back
 * exactly, including untracked files in media-src/ that git cannot restore.
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

export const COVER_EXTS = ["png", "jpg", "jpeg", "webp"] as const;

export class Undo {
  private steps: (() => void)[] = [];

  /** A file or folder this run is about to create: removed on rollback. */
  created(p: string): void {
    if (existsSync(p)) return; // not ours to delete
    this.steps.push(() => rmSync(p, { recursive: true, force: true }));
  }

  /** Remember a file's bytes (or that it is absent): put back on rollback. */
  snapshot(file: string): void {
    const bytes = existsSync(file) ? readFileSync(file) : undefined;
    this.steps.push(() => {
      if (bytes === undefined) rmSync(file, { force: true });
      else {
        mkdirSync(path.dirname(file), { recursive: true });
        writeFileSync(file, bytes);
      }
    });
  }

  /** `from` was renamed to `to`: renamed back on rollback. */
  renamed(from: string, to: string): void {
    this.steps.push(() => {
      rmSync(from, { force: true });
      renameSync(to, from);
    });
  }

  /** Undo everything, newest first. Safe to call once. */
  rollback(): void {
    for (const step of this.steps.reverse()) {
      try {
        step();
      } catch {
        // keep going: put back as much as possible
      }
    }
    this.steps = [];
  }
}

/** `cover.jpg` -> `cover.jpg.bak`, or `.bak2`, `.bak3`... if that is taken. */
function backupName(file: string): string {
  let n = 1;
  let name = `${file}.bak`;
  while (existsSync(name)) name = `${file}.bak${++n}`;
  return name;
}

/**
 * Puts `coverSrc` in place as `<srcDir>/cover.<ext>`. A cover.* already
 * there would be picked up by media.ts instead, so it is renamed to
 * `cover.<ext>.bak` (on disk, so even an interrupted run never loses it);
 * rollback renames it back. Returns the new file and any backups made.
 */
export function placeCover(
  srcDir: string,
  coverSrc: string,
  undo: Undo
): { dest: string; backups: string[] } {
  undo.created(srcDir);
  mkdirSync(srcDir, { recursive: true });
  const backups: string[] = [];
  for (const ext of COVER_EXTS) {
    const old = path.join(srcDir, `cover.${ext}`);
    if (existsSync(old)) {
      const bak = backupName(old);
      renameSync(old, bak);
      undo.renamed(old, bak);
      backups.push(bak);
    }
  }
  const dest = path.join(
    srcDir,
    `cover${path.extname(coverSrc).toLowerCase()}`
  );
  undo.created(dest);
  copyFileSync(coverSrc, dest);
  return { dest, backups };
}
