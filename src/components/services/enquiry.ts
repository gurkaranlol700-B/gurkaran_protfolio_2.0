import { mailtoHref, type EmailParts } from "@/components/shell/email";

/**
 * The "Enquire ↗" link for one service: the footer's mailto (built from the
 * split address, so the address is never one string in the page) with the
 * service named in the subject line. Built when clicked, not before.
 */
export function enquiryHref(parts: EmailParts, serviceTitle: string): string {
  const subject = encodeURIComponent(`Enquiry: ${serviceTitle}`);
  return `${mailtoHref(parts)}?subject=${subject}`;
}
