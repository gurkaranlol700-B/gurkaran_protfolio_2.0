"use client";

import { useState } from "react";
import { Rail, type RailItem } from "@/components/hud/Rail";

// One dot per home scene, in the reel's order.
const SCENES: readonly RailItem[] = [
  { id: "hero", label: "Hero" },
  { id: "about", label: "About" },
  { id: "timeline", label: "Timeline" },
  { id: "work", label: "Work" },
  { id: "studio", label: "Studio" },
  { id: "contact", label: "Contact" },
];

/** A live Rail for the specimen: clicking a dot moves the active state. */
export function RailDemo({
  initialIndex = 0,
  label,
  className,
}: {
  initialIndex?: number;
  label: string;
  className?: string;
}) {
  const [active, setActive] = useState(initialIndex);
  return (
    <Rail
      items={SCENES}
      activeIndex={active}
      onSelect={setActive}
      label={label}
      className={className}
    />
  );
}
