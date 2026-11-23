import type { Code } from "@/lib/codes";

/** The archive page for all work or one code (folders: trailing slash). */
export function workHref(code: Code | "all"): string {
  return code === "all" ? "/work/" : `/work/${code}/`;
}
