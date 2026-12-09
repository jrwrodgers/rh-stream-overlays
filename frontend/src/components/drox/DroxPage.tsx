import type { ComponentChildren } from "preact";
import { useEffect } from "preact/hooks";
import type { ConnectionState } from "../../core/raceStore";
import { themePageClasses } from "../../themes/index";
import { ConnectionWarning } from "../ConnectionWarning";

type Props = {
  theme: string;
  connection: ConnectionState;
  /** Extra class on <main>, e.g. "page-last-heat". */
  pageClass: string;
  lead: string;
  title: string;
  /** Meta chips under the title; empty values are skipped. */
  chips?: (string | null | undefined)[];
  children: ComponentChildren;
};

/** Apex-style canvas shared by the DROx-only overlays (§3.3). */
export function DroxPage({ theme, connection, pageClass, lead, title, chips = [], children }: Props) {
  useEffect(() => {
    const classes = themePageClasses(theme);
    document.documentElement.classList.add(...classes);
    return () => document.documentElement.classList.remove(...classes);
  }, [theme]);

  const visibleChips = chips.filter((chip): chip is string => Boolean(chip));

  return (
    <>
      <ConnectionWarning connection={connection} />
      <main class={`page-streamheat theme-apex theme-drox ${pageClass}`}>
        <div class="apex-canvas">
          <header class="apex-header">
            <div class="apex-header__primary">
              <p class="lead-label">{lead}</p>
              <h1>{title}</h1>
            </div>
            {visibleChips.length > 0 && (
              <div class="apex-header__meta">
                {visibleChips.map((chip) => (
                  <span class="meta-chip" key={chip}>
                    {chip}
                  </span>
                ))}
              </div>
            )}
          </header>
          <section class="apex-body">{children}</section>
        </div>
      </main>
    </>
  );
}

export function DroxEmpty({ text }: { text: string }) {
  return <p class="drox-empty">{text}</p>;
}
