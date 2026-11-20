import type { Metadata } from "next";

import { QaModels } from "./QaModels";

export const metadata: Metadata = {
  title: "Model stages (QA)",
  description: "Temporary QA page for the project model stages.",
  robots: { index: false, follow: false },
};

/**
 * Temporary QA route (Task 18a): every model stage on one page, for e2e,
 * screenshots, Lighthouse and the poster capture (`?capture=<slug>`). The
 * project pages take the stages over later; then this route goes.
 */
export default function QaModelsPage() {
  return <QaModels />;
}
