import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import {
  InstagramIcon,
  LinkedInIcon,
  XIcon,
  YouTubeIcon,
} from "@/components/layout/social-icons";

/** Marketing surfaces that do not exist yet, so the links are inert. */
const LINK_COLUMNS = [
  { heading: "Company", links: ["About", "Careers", "Press", "Contact"] },
  {
    heading: "Help",
    links: ["Help Center", "Guides", "Privacy Policy", "Terms of Service"],
  },
];

const SOCIALS = [
  { label: "X", Icon: XIcon },
  { label: "LinkedIn", Icon: LinkedInIcon },
  { label: "Instagram", Icon: InstagramIcon },
  { label: "YouTube", Icon: YouTubeIcon },
];

export function SiteFooter() {
  return (
    <footer className="bg-surface-dark text-background">
      <div className="container-page grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <Logo size="sm" align="start" inverted />
          <p className="mt-4 max-w-[14rem] text-body-sm text-background/70">
            Balanced news coverage powered by AI.
          </p>
          {/* `primary` is near-black on near-black here, so the fill is inverted
              for the dark band. Still inert — subscriptions are out of scope. */}
          <Button className="mt-5 bg-background text-foreground hover:bg-background/90">
            Subscribe
          </Button>
        </div>

        {LINK_COLUMNS.map((column) => (
          <div key={column.heading}>
            <h2 className="text-body-sm font-semibold text-background">
              {column.heading}
            </h2>
            <ul className="mt-4 flex flex-col gap-2.5">
              {column.links.map((link) => (
                <li key={link}>
                  <button
                    type="button"
                    className="text-body-sm text-background/70 transition-colors hover:text-background"
                  >
                    {link}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}

        <div>
          <h2 className="text-body-sm font-semibold text-background">Connect</h2>
          <div className="mt-4 flex items-center gap-4">
            {SOCIALS.map(({ label, Icon }) => (
              <button
                key={label}
                type="button"
                className="text-background/70 transition-colors hover:text-background"
              >
                <Icon className="size-5" />
                <span className="sr-only">{label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="border-t border-background/10">
        <div className="container-page py-4 text-caption text-background/60">
          © {new Date().getFullYear()} SKEW News. All rights reserved.
        </div>
      </div>
    </footer>
  );
}
