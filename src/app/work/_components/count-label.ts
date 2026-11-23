/** "1 project" / "17 projects". */
export function countLabel(n: number): string {
  return `${n} ${n === 1 ? "project" : "projects"}`;
}
