import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CODES, CODE_LABEL, CODE_NAME, type Code } from "@/lib/codes";
import { getByCode } from "@/lib/content.server";

import { WorkArchive } from "../_components/WorkArchive";
import { countLabel } from "../_components/count-label";
import { workHref } from "../_components/work-routes";

type Params = { code: string };

/** The six codes are the only pages; anything else is a 404. */
export const dynamicParams = false;

export function generateStaticParams(): Params[] {
  return CODES.map((code) => ({ code }));
}

function toCode(value: string): Code | undefined {
  return (CODES as readonly string[]).includes(value)
    ? (value as Code)
    : undefined;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const code = toCode((await params).code);
  if (!code) return {};
  const title = `${CODE_NAME[code]} (${CODE_LABEL[code]}//) · Work · Gurkaran`;
  const description = `${CODE_NAME[code]}: ${countLabel(getByCode(code).length)} by Gurkaran.`;
  const url = workHref(code);
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: "website" },
  };
}

export default async function WorkCodePage({
  params,
}: {
  params: Promise<Params>;
}) {
  const code = toCode((await params).code);
  if (!code) notFound();
  return <WorkArchive code={code} />;
}
