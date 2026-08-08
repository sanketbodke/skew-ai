/**
 * One line, and that is the whole footer.
 *
 * The reference comp drew a four-column band — brand, Company and Help link
 * lists, social icons — but none of those destinations exist (AGENTS.md §1) and
 * every one of them rendered as a button that did nothing on click. The brand
 * lockup went with them: the header already carries it, and repeating it above a
 * copyright line was the only thing giving this band any height.
 */
export function SiteFooter() {
  return (
    <footer className="border-t border-band-foreground/10 bg-band text-band-foreground">
      <div className="container-page py-4 text-caption text-band-foreground/60">
        © {new Date().getFullYear()} SKEW News. All rights reserved.
      </div>
    </footer>
  );
}
