import type { Site } from "../src/lib/site-schema";

const bio: Site["bio"] = {
  class: "Class 12",
  school: "Cambridge International School",
  town: "Dasuya",
  region: "Punjab",
  country: "India",
};

export const site: Site = {
  name: "Gurkaran",
  bio,
  // Headline option B, chosen by the owner on 2026-11-01. The meta line is
  // built from `bio` (HudMeta sets it in capitals), so it cannot drift.
  hero: {
    line1: "Code, games,",
    line2: "agents, 3D",
    tag: "AI//00",
    meta: [
      bio.class,
      `${bio.school}, ${bio.town}`,
      `${bio.region}, ${bio.country}`,
    ].join(" · "),
  },
  studio: {
    name: "Boost Channel",
    partner: null, // owner decided not to name a partner (2026-11-01)
  },
  contact: {
    email: "gurkaranlol900@gmail.com",
    github: [
      {
        handle: "gurkaranlol800-oss",
        url: "https://github.com/gurkaranlol800-oss",
      },
      {
        handle: "gurkaranlol700-B",
        url: "https://github.com/gurkaranlol700-B",
      },
    ],
  },
  services: [
    {
      id: "websites",
      title: "Websites & stores",
      description: "We build marketing websites and online stores.",
    },
    {
      id: "ai-automation",
      title: "AI agents & automation",
      description: "We build AI agents and automations for repetitive work.",
    },
    {
      id: "games",
      title: "Games & interactive",
      description: "We build games and interactive experiences.",
    },
    {
      id: "3d",
      title: "3D / CGI",
      description: "We make 3D models, renders and animation.",
    },
    {
      id: "design",
      title: "Decks & graphic design",
      description: "We design presentation decks and graphics.",
    },
    {
      id: "webapps",
      title: "Web apps / SaaS",
      description: "We build web apps and SaaS products.",
    },
  ],
};

export default site;
