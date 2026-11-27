import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { FactsStrip } from "@/components/project/FactsStrip";
import { Gallery } from "@/components/project/Gallery";
import { NextProject } from "@/components/project/NextProject";
import { PageFrame } from "@/components/project/PageFrame";
import { ProjectModel } from "@/components/project/ProjectModel";
import { ProjectHero } from "@/components/project/ProjectHero";
import { Story } from "@/components/project/Story";
import { stageForProject } from "@/components/project/ModelStagePresets";
import { ogImage } from "@/components/project/cover";
import { codeNumbers, nextInOrder } from "@/components/project/project-meta";
import { PanelSlide } from "@/components/shell/PanelSlide";
import { projectHref } from "@/components/works/ProjectCard.data";
import { getProject, getPublicProjects } from "@/lib/content.server";

import styles from "./page.module.css";

type Params = { slug: string };

/** Only public and no-link projects have pages; hidden ones never exist. */
export const dynamicParams = false;

export function generateStaticParams(): Params[] {
  return getPublicProjects().map(({ slug }) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const project = getProject((await params).slug);
  if (!project) return {};
  const title = `${project.title} · Gurkaran`;
  const description = project.summary;
  const url = projectHref(project.slug);
  const image = ogImage(project);
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      url,
      type: "article",
      ...(image ? { images: [image] } : {}),
    },
    twitter: {
      card: image ? "summary_large_image" : "summary",
      title,
      description,
      ...(image ? { images: [image.url] } : {}),
    },
  };
}

export default async function ProjectPage({
  params,
}: {
  params: Promise<Params>;
}) {
  const { slug } = await params;
  const project = getProject(slug);
  if (!project) notFound();

  const all = getPublicProjects();
  const tags = codeNumbers(all);
  const next = nextInOrder(all, slug);
  // From the content (its `model` field, or a procedural preset): no list of slugs here.
  const stage = stageForProject(project);

  return (
    <PageFrame>
      <PanelSlide id="project" scene="light" className={styles.panel}>
        <article className={styles.article} data-project={project.slug}>
          <ProjectHero
            slug={project.slug}
            title={project.title}
            summary={project.summary}
            cover={project.cover}
          >
            <FactsStrip project={project} tag={tags.get(project.slug)!} />
          </ProjectHero>
          <Story bodyHtml={project.bodyHtml} facts={project.facts} />
          {stage ? <ProjectModel preset={stage} /> : null}
          <Gallery images={project.gallery} />
        </article>

        {next ? (
          <div className={styles.article}>
            <NextProject
              slug={next.slug}
              title={next.title}
              tag={tags.get(next.slug)!}
              cover={next.cover}
            />
          </div>
        ) : null}
      </PanelSlide>
    </PageFrame>
  );
}
