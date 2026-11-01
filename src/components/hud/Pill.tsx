import type {
  AnchorHTMLAttributes,
  ButtonHTMLAttributes,
  HTMLAttributes,
  ReactNode,
} from "react";
import { cx } from "@/lib/cx";
import styles from "./Pill.module.css";

export type PillVariant = "active" | "outline" | "solid";

type PillOwnProps = {
  children: ReactNode;
  variant: PillVariant;
  className?: string;
};

/** No `href`, no `as`: a static label (a span). */
type PillSpanProps = PillOwnProps &
  Omit<HTMLAttributes<HTMLSpanElement>, keyof PillOwnProps> & {
    as?: "span";
    href?: undefined;
  };

/** With `href`: a link (with a 44px hit area). */
type PillLinkProps = PillOwnProps &
  Omit<AnchorHTMLAttributes<HTMLAnchorElement>, keyof PillOwnProps> & {
    as?: "a";
    href: string;
  };

/** `as="button"`: a real button (with a 44px hit area); `type` defaults to "button". */
type PillButtonProps = PillOwnProps &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, keyof PillOwnProps> & {
    as: "button";
    href?: undefined;
  };

/**
 * Every other attribute (aria-*, data-*, id, handlers, ...) goes on the
 * rendered element.
 */
export type PillProps = PillSpanProps | PillLinkProps | PillButtonProps;

/**
 * Small mono capsule. `active` carries the coral state dot; `solid` is the
 * inverted (filled) capsule; `outline` is the quiet default. A span by
 * default, a link with `href`, a button with `as="button"`.
 */
export function Pill(props: PillProps) {
  const { children, variant, className, as, ...attributes } = props;
  const interactive = as === "button" || props.href !== undefined;
  const classes = cx(
    styles.pill,
    styles[variant],
    interactive && styles.interactive,
    className
  );
  const content = (
    <>
      {variant === "active" && (
        <span className={styles.dot} aria-hidden="true" data-pill-dot="" />
      )}
      <span className={styles.label}>{children}</span>
    </>
  );

  if (as === "button") {
    const { type = "button", ...rest } =
      attributes as ButtonHTMLAttributes<HTMLButtonElement>;
    return (
      <button {...rest} type={type} className={classes}>
        {content}
      </button>
    );
  }

  if (props.href !== undefined) {
    return (
      <a
        {...(attributes as AnchorHTMLAttributes<HTMLAnchorElement>)}
        className={classes}
      >
        {content}
      </a>
    );
  }

  return (
    <span
      {...(attributes as HTMLAttributes<HTMLSpanElement>)}
      className={classes}
    >
      {content}
    </span>
  );
}
