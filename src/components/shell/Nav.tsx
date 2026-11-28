import { Wordmark } from "@/components/hud";

import { site } from "../../../content/site";
import { GitHubMark, githubLabel } from "./GitHubMark";
import { MenuSheet, type MenuLink } from "./MenuSheet";
import { NavBackdrop } from "./NavBackdrop";
import { SceneHeader } from "./SceneHeader";
import { SkipLink } from "./SkipLink";
import styles from "./Nav.module.css";

/** The nav's sections, in the nav's order (not the page's). */
export const NAV_LINKS: readonly MenuLink[] = [
  { href: "/#work", label: "Work" },
  { href: "/#about", label: "About" },
  { href: "/#timeline", label: "Timeline" },
  { href: "/#studio", label: "Studio" },
  { href: "/#contact", label: "Contact" },
];

/**
 * The sticky top bar: wordmark (home), the section links, the two GitHub
 * profiles. At the very top of the page it paints nothing; once scrolled, a
 * backdrop (NavBackdrop) keeps passing content from colliding with it. It
 * takes the colours of the scene beneath it (SceneHeader). Below 768px the links fold into a MENU
 * sheet. Links are `/#id`, so they work from any page; on the home page they
 * glide (anchor-links.ts). The skip link comes first.
 */
export function Nav() {
  const github = site.contact.github;
  return (
    <>
      <SkipLink />
      <SceneHeader className={styles.nav}>
        <NavBackdrop />
        <div className={styles.bar}>
          {/* An in-page fragment link, not a page change: a plain anchor works
              without JavaScript, and anchor-links.ts glides it with Lenis. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a className={styles.home} href="/#top">
            <Wordmark dotProps={{ "data-logo-dot": "" }} />
          </a>

          <nav className={styles.links} aria-label="Primary">
            <ul className={styles.list}>
              {NAV_LINKS.map((link) => (
                <li key={link.href}>
                  <a className={styles.link} href={link.href}>
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <ul className={styles.profiles}>
            {github.map((profile) => (
              <li key={profile.url}>
                <a
                  className={styles.profile}
                  href={profile.url}
                  aria-label={githubLabel(profile.handle)}
                >
                  <GitHubMark className={styles.mark} />
                </a>
              </li>
            ))}
          </ul>

          <MenuSheet
            links={NAV_LINKS}
            github={github.map(({ handle, url }) => ({ handle, url }))}
          />
        </div>
      </SceneHeader>
    </>
  );
}
