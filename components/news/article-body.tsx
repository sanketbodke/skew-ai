import { splitIntoBlocks } from "@/lib/format";

export interface ArticleBodyProps {
  rawText: string;
}

/**
 * The stored article body. Text is rendered as React text nodes only — never
 * `dangerouslySetInnerHTML` — so scraped content cannot inject markup.
 */
export function ArticleBody({ rawText }: ArticleBodyProps) {
  const paragraphs = splitIntoBlocks(rawText);

  if (paragraphs.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-col gap-4">
      {paragraphs.map((paragraph, index) => (
        <p key={index} className="text-body-lg leading-[1.75]">
          {paragraph}
        </p>
      ))}
    </div>
  );
}
