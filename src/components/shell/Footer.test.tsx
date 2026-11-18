import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { INTRO_REPLAY } from "@/components/motion/engine";
import { installMatchMedia } from "@/components/motion/testing/match-media";

import { site } from "../../../content/site";
import { splitEmail } from "./email";
import { EmailPill } from "./EmailPill";
import { Footer } from "./Footer";
import { INTRO_SEEN_KEY, ReplayIntroPill } from "./ReplayIntroPill";

const synced = vi.hoisted(() => ({ value: "2026-10-31" as string | null }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/content.server", () => ({
  getLastSynced: () => synced.value,
}));

let media: ReturnType<typeof installMatchMedia>;

beforeEach(() => {
  media = installMatchMedia();
  synced.value = "2026-10-31";
});

afterEach(() => {
  media.restore();
  window.sessionStorage.clear();
});

describe("Footer", () => {
  it("is the dark #contact panel that slides over the scene before it", () => {
    render(<Footer />);
    const footer = screen.getByRole("contentinfo");
    expect(footer).toHaveAttribute("id", "contact");
    expect(footer).toHaveAttribute("data-scene", "dark");
    expect(footer).toHaveAttribute("data-panel");
    expect(footer).toHaveAttribute("data-panel-slide");
  });

  it("says LET'S BUILD with the coral dot", () => {
    render(<Footer />);
    const title = screen.getByRole("heading", { level: 2 });
    expect(title).toHaveTextContent(/^Let’s build$/);
    expect(title.querySelector("[data-dot]")).toHaveAttribute(
      "aria-hidden",
      "true"
    );
    expect(screen.getByRole("contentinfo")).toHaveAccessibleName("Let’s build");
  });

  it("links both GitHub profiles and offers email and the intro as buttons", () => {
    render(<Footer />);
    for (const { handle, url } of site.contact.github) {
      expect(
        screen.getByRole("link", { name: `GitHub (${handle})` })
      ).toHaveAttribute("href", url);
    }
    expect(screen.getByRole("button", { name: "Email" })).toHaveAttribute(
      "type",
      "button"
    );
    expect(screen.getByRole("button", { name: "Replay intro" })).toBeEnabled();
  });

  it("ends with © year · name · studio · last synced DD MON YYYY", () => {
    const { container } = render(<Footer />);
    const year = new Date().getUTCFullYear();
    expect(container.querySelector("footer > p:last-child")).toHaveTextContent(
      `© ${year} Gurkaran · Boost Channel · last synced 31 OCT 2026`
    );
  });

  it("leaves the last-synced fragment out entirely when nothing is dated", () => {
    synced.value = null;
    const { container } = render(<Footer />);
    const legal = container.querySelector("footer > p:last-child")!;
    expect(legal).toHaveTextContent(/Boost Channel$/);
    expect(legal).not.toHaveTextContent(/synced/i);
  });

  it("never puts the email address in the HTML as one string", () => {
    const html = renderToString(<Footer />);
    expect(html).not.toContain(site.contact.email);
    expect(html).not.toContain(`mailto:`);
    const { user, domain } = splitEmail(site.contact.email);
    // the no-JavaScript fallback spells it out instead
    expect(html).toContain(
      `email: ${user} at ${domain.split(".").join(" dot ")}`
    );
  });
});

describe("EmailPill", () => {
  it("joins the address only on click: opens mailto: and shows it", async () => {
    const onOpen = vi.fn();
    const { container } = render(
      <EmailPill user="ada.l" domain="example.org" onOpen={onOpen} />
    );
    const address = ["ada.l", "example.org"].join("@");
    expect(container).not.toHaveTextContent(address);

    await userEvent.click(screen.getByRole("button", { name: "Email" }));

    expect(onOpen).toHaveBeenCalledWith(`mailto:${address}`);
    expect(screen.getByRole("status")).toHaveTextContent(address);
  });
});

describe("ReplayIntroPill", () => {
  it("forgets the intro was seen and asks it to replay", async () => {
    window.sessionStorage.setItem(INTRO_SEEN_KEY, "1");
    const replays = vi.fn();
    window.addEventListener(INTRO_REPLAY, replays);
    render(<ReplayIntroPill />);

    await userEvent.click(screen.getByRole("button", { name: "Replay intro" }));

    expect(window.sessionStorage.getItem(INTRO_SEEN_KEY)).toBeNull();
    expect(replays).toHaveBeenCalledTimes(1);
    window.removeEventListener(INTRO_REPLAY, replays);
  });

  it("is held (disabled, unseen) where the intro never plays: reduced motion", () => {
    media.setMatches("(prefers-reduced-motion: reduce)", true);
    render(<ReplayIntroPill />);
    expect(screen.getByRole("button", { name: "Replay intro" })).toBeDisabled();
  });

  it("is held on the server render (before the client knows)", () => {
    expect(renderToString(<ReplayIntroPill />)).toMatch(/disabled=""/);
  });
});
