import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface NewsletterBandProps {
  className?: string;
}

/**
 * Subscription band from the reference comp. Newsletters are outside the SKEW
 * scope (AGENTS.md §1), so the field is uncontrolled and there is no `<form>` —
 * nothing can submit or navigate.
 */
export function NewsletterBand({ className }: NewsletterBandProps) {
  return (
    <section
      aria-labelledby="newsletter-heading"
      className={cn(
        "flex flex-col gap-4 rounded-lg border border-border bg-background px-6 py-5 md:flex-row md:items-center md:justify-between",
        className,
      )}
    >
      <div>
        <h2 id="newsletter-heading" className="text-h4 font-semibold">
          Stay Informed. Stay Balanced.
        </h2>
        <p className="mt-1 text-body-sm text-muted-foreground">
          Get the top stories and bias analysis delivered to your inbox.
        </p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <label htmlFor="newsletter-email" className="sr-only">
          Email address
        </label>
        <input
          id="newsletter-email"
          type="email"
          placeholder="Enter your email"
          className="h-10 w-full rounded-md border border-border px-3 text-body-md placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent md:w-72"
        />
        <Button className="shrink-0">Subscribe</Button>
      </div>
    </section>
  );
}
