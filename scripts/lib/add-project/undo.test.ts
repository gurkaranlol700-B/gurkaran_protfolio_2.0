import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Undo, placeCover } from "./undo";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "add-project-undo-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const bytes = (f: string) => readFileSync(f).toString("utf8");

describe("placeCover + rollback", () => {
  it("puts back a cover that was already in media-src", () => {
    const srcDir = path.join(dir, "media-src", "snake");
    mkdirSync(srcDir, { recursive: true });
    writeFileSync(path.join(srcDir, "cover.jpg"), "the owner's own capture");
    writeFileSync(path.join(srcDir, "crop.json"), '{"x":0}');
    const shot = path.join(dir, "shot.png");
    writeFileSync(shot, "new screenshot");

    const undo = new Undo();
    const { dest, backups } = placeCover(srcDir, shot, undo);
    expect(dest).toBe(path.join(srcDir, "cover.png"));
    // the old cover is kept on disk, out of media.ts's way
    expect(backups).toEqual([path.join(srcDir, "cover.jpg.bak")]);
    expect(readdirSync(srcDir).sort()).toEqual([
      "cover.jpg.bak",
      "cover.png",
      "crop.json",
    ]);

    undo.rollback();
    expect(readdirSync(srcDir).sort()).toEqual(["cover.jpg", "crop.json"]);
    expect(bytes(path.join(srcDir, "cover.jpg"))).toBe(
      "the owner's own capture"
    );
  });

  it("restores the old bytes when the new cover has the same name", () => {
    const srcDir = path.join(dir, "snake");
    mkdirSync(srcDir);
    writeFileSync(path.join(srcDir, "cover.png"), "old");
    const shot = path.join(dir, "shot.PNG");
    writeFileSync(shot, "new");

    const undo = new Undo();
    placeCover(srcDir, shot, undo);
    expect(bytes(path.join(srcDir, "cover.png"))).toBe("new");
    expect(bytes(path.join(srcDir, "cover.png.bak"))).toBe("old");
    undo.rollback();
    expect(bytes(path.join(srcDir, "cover.png"))).toBe("old");
    expect(readdirSync(srcDir)).toEqual(["cover.png"]);
  });

  it("never overwrites an earlier backup, and keeps backups on success", () => {
    const srcDir = path.join(dir, "snake");
    mkdirSync(srcDir);
    writeFileSync(path.join(srcDir, "cover.png"), "second");
    writeFileSync(path.join(srcDir, "cover.png.bak"), "first");
    const shot = path.join(dir, "shot.png");
    writeFileSync(shot, "third");

    const { backups } = placeCover(srcDir, shot, new Undo());
    expect(backups).toEqual([path.join(srcDir, "cover.png.bak2")]);
    expect(bytes(path.join(srcDir, "cover.png.bak"))).toBe("first");
    expect(bytes(path.join(srcDir, "cover.png.bak2"))).toBe("second");
  });

  it("removes a media-src folder it created", () => {
    const srcDir = path.join(dir, "media-src", "fresh");
    const shot = path.join(dir, "shot.webp");
    writeFileSync(shot, "x");

    const undo = new Undo();
    placeCover(srcDir, shot, undo);
    expect(existsSync(path.join(srcDir, "cover.webp"))).toBe(true);
    undo.rollback();
    expect(existsSync(srcDir)).toBe(false);
  });
});

describe("Undo", () => {
  it("restores changed files, removes created ones, newest first", () => {
    const meta = path.join(dir, "project-meta.ts");
    const covers = path.join(dir, "covers.json");
    const entry = path.join(dir, "entry.md");
    writeFileSync(meta, "before");

    const undo = new Undo();
    undo.snapshot(meta);
    writeFileSync(meta, "after");
    undo.snapshot(covers); // did not exist
    writeFileSync(covers, "{}");
    undo.created(entry);
    writeFileSync(entry, "---");

    undo.rollback();
    expect(bytes(meta)).toBe("before");
    expect(existsSync(covers)).toBe(false);
    expect(existsSync(entry)).toBe(false);
  });

  it("never deletes something that existed before the run", () => {
    const kept = path.join(dir, "kept");
    mkdirSync(kept);
    const undo = new Undo();
    undo.created(kept);
    undo.rollback();
    expect(existsSync(kept)).toBe(true);
  });
});
