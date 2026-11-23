import type { Metadata } from "next";

import { getPublicProjects } from "@/lib/content.server";

import { WorkArchive } from "./_components/WorkArchive";
import { countLabel } from "./_components/count-label";

export function generateMetadata(): Metadata {
  const n = getPublicProjects().length;
  const title = "Work · Gurkaran";
  const description = `All ${countLabel(n)} by Gurkaran: AI, automation, games, web, design and 3D.`;
  return {
    title,
    description,
    alternates: { canonical: "/work/" },
    openGraph: { title, description, url: "/work/", type: "website" },
  };
}

export default function WorkPage() {
  return <WorkArchive code="all" />;
}
