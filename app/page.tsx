import Link from "next/link";

import { Logo } from "@/components/brand/logo";

const Home = () => {
  return (
    <main className="container-page flex flex-1 flex-col items-center justify-center gap-6 py-16">
      <Logo withTagline />
      <Link
        href="/design-system"
        className="text-body-md text-muted-foreground underline-offset-4 transition-colors hover:text-accent hover:underline"
      >
        View the design system
      </Link>
    </main>
  );
};

export default Home;
