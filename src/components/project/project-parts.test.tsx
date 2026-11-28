import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Gallery } from "./Gallery";
import { NextProject } from "./NextProject";
import { ProjectCover } from "./ProjectCover";
import { Story } from "./Story";

const cover = {
  src: "/media/skybound/cover.webp",
  alt: "A runner leaping a gap",
  w: 1600,
  h: 1000,
};

describe("ProjectCover", () => {
  it("offers AVIF as a source and WebP as the img, at the cover's size", () => {
    const { container } = render(
      <ProjectCover
        slug="skybound"
        cover={cover}
        widths={[640, 960, 1600]}
        sizes="92vw"
        priority
      />
    );
    const source = container.querySelector("picture > source")!;
    expect(source).toHaveAttribute("type", "image/avif");
    expect(source.getAttribute("srcset")).toContain(
      "/media/skybound/cover.avif 1600w"
    );
    const img = screen.getByRole("img", { name: cover.alt });
    expect(img).toHaveAttribute("src", "/media/skybound/cover-640.webp");
    expect(img.getAttribute("srcset")).toContain(
      "/media/skybound/cover-960.webp 960w"
    );
    expect(img).toHaveAttribute("width", "1600");
    expect(img).toHaveAttribute("height", "1000");
    expect(img).toHaveAttribute("loading", "eager");
    expect(img).toHaveAttribute("fetchpriority", "high");
  });

  it("is lazy by default and can be decorative", () => {
    const { container } = render(
      <ProjectCover
        slug="skybound"
        cover={cover}
        widths={[640]}
        sizes="50vw"
        alt=""
      />
    );
    const img = container.querySelector("img")!;
    expect(img).toHaveAttribute("alt", "");
    expect(img).toHaveAttribute("loading", "lazy");
    expect(img).not.toHaveAttribute("fetchpriority");
  });

  it("serves a non-conventional cover as it is, without a source", () => {
    const { container } = render(
      <ProjectCover
        slug="repo"
        cover={{ src: "/media/gh/o-repo.png", alt: "repo", w: 1200, h: 630 }}
        widths={[640, 960]}
        sizes="50vw"
      />
    );
    expect(container.querySelector("source")).toBeNull();
    const img = container.querySelector("img")!;
    expect(img).toHaveAttribute("src", "/media/gh/o-repo.png");
    expect(img).not.toHaveAttribute("srcset");
    expect(img).not.toHaveAttribute("sizes");
  });
});

describe("Story", () => {
  it("renders the body HTML and the facts beside it", () => {
    render(
      <Story
        bodyHtml="<h2>What it is</h2><p>A game.</p>"
        facts={[{ label: "Frame rate", value: "60 fps", source: "notes.md" }]}
      />
    );
    expect(
      screen.getByRole("heading", { level: 2, name: "What it is" })
    ).toBeInTheDocument();
    expect(screen.getByText("A game.")).toBeInTheDocument();
    const numbers = screen.getByRole("complementary", { name: "In numbers" });
    expect(numbers).toHaveTextContent("Frame rate");
    expect(numbers).toHaveTextContent("60 fps");
    // a fact's source is provenance for the content files, not page copy
    expect(numbers).not.toHaveTextContent("notes.md");
  });

  it("renders nothing without a body or facts", () => {
    const { container } = render(<Story bodyHtml="" facts={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("Gallery", () => {
  it("renders nothing without images", () => {
    const { container } = render(<Gallery images={undefined} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders each image at its size, lazily, under a heading", () => {
    render(
      <Gallery
        title="Versions"
        images={[
          { src: "/media/v/v1.webp", alt: "Version 1", w: 1600, h: 1000 },
          { src: "/media/v/v2.webp", alt: "Version 2", w: 1600, h: 1000 },
        ]}
      />
    );
    expect(
      screen.getByRole("region", { name: "Versions" })
    ).toBeInTheDocument();
    const imgs = screen.getAllByRole("img");
    expect(imgs.map((i) => i.getAttribute("alt"))).toEqual([
      "Version 1",
      "Version 2",
    ]);
    for (const img of imgs) {
      expect(img).toHaveAttribute("loading", "lazy");
      expect(img).toHaveAttribute("width", "1600");
    }
  });

  it("gives each item its own aspect, so a phone capture is not stretched to a desktop's shape", () => {
    const { container } = render(
      <Gallery
        images={[
          { src: "/media/v/phone.webp", alt: "A phone", w: 739, h: 1600 },
          { src: "/media/v/desk.webp", alt: "A desktop", w: 1600, h: 1000 },
        ]}
      />
    );
    const [phone, desk] = [...container.querySelectorAll("li")].map((li) =>
      Number(li.style.getPropertyValue("--ar"))
    );
    expect(phone).toBeCloseTo(739 / 1600, 5);
    expect(desk).toBeCloseTo(1.6, 5);
  });
});

describe("NextProject", () => {
  it("links the next project by its title, under a 'Next project' landmark", () => {
    render(
      <NextProject
        slug="skybound"
        title="Skybound"
        tag="GAME//01"
        cover={cover}
      />
    );
    const nav = screen.getByRole("navigation", { name: "Next project" });
    expect(nav).toHaveTextContent("GAME//01");
    expect(screen.getByRole("link", { name: "Skybound" })).toHaveAttribute(
      "href",
      "/projects/skybound/"
    );
  });
});
