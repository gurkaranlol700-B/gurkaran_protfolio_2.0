import { codeNumbers } from "@/components/project/project-meta";
import { PanelSlide } from "@/components/shell/PanelSlide";
import { sceneOf, slidesOver } from "@/components/shell/scenes";
import {
  getPublicProjects,
  getRecentlyShipped,
  getTimeline,
} from "@/lib/content.server";

import { NOW_COUNT, buildTimeline } from "./timeline-data";
import { TimelineView } from "./TimelineView";

/**
 * Scene 3, Where I've been (#timeline, night). Slides are generated from the
 * content getters (getTimeline for the months, getRecentlyShipped for NOW)
 * and handed to the view as plain data: the island never sees the parser.
 */
export function Timeline() {
  const projects = getPublicProjects();
  const data = buildTimeline({
    groups: getTimeline(),
    recent: getRecentlyShipped(NOW_COUNT),
    tags: codeNumbers(projects),
  });

  return (
    <PanelSlide
      id="timeline"
      scene={sceneOf("timeline")}
      slide={slidesOver("timeline")}
      aria-labelledby="timeline-title"
    >
      <TimelineView data={data} />
    </PanelSlide>
  );
}
