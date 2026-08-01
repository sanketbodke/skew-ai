import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * The type scale in `globals.css` adds custom `text-*` sizes. tailwind-merge
 * only knows the stock scale, so it reads `text-caption` as a *color* and lets
 * a later `text-white` drop it. Registering the sizes keeps size and color
 * independent.
 */
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [
        {
          text: [
            "h1",
            "h2",
            "h3",
            "h4",
            "body-lg",
            "body-md",
            "body-sm",
            "caption",
          ],
        },
      ],
    },
  },
});

/** Merge conditional class names, letting later Tailwind utilities win. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
