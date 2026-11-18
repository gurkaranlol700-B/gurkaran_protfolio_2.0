// The contact address travels to the page in two parts and is joined only
// when someone asks for it (a click), so the HTML, the RSC payload and the JS
// never hold it as one scrapable string.

export type EmailParts = { user: string; domain: string };

/** Split at the last "@". Throws on anything that is not user@domain. */
export function splitEmail(email: string): EmailParts {
  const at = email.lastIndexOf("@");
  if (at <= 0 || at === email.length - 1) {
    throw new Error("not an email address");
  }
  return { user: email.slice(0, at), domain: email.slice(at + 1) };
}

export function joinEmail({ user, domain }: EmailParts): string {
  return `${user}@${domain}`;
}

export function mailtoHref(parts: EmailParts): string {
  return `mailto:${joinEmail(parts)}`;
}

/** The address read aloud, for the no-JavaScript fallback: "name at example dot com". */
export function spokenEmail({ user, domain }: EmailParts): string {
  return `${user} at ${domain.split(".").join(" dot ")}`;
}
