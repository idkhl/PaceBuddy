import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

export default function LegacyMarkdownPlan({ content }: { content: string }) {
  return (
    <div className="prose prose-stone prose-p:text-foreground/80 prose-li:text-foreground/80 prose-headings:font-display prose-headings:font-black prose-headings:tracking-tight prose-a:text-primary max-w-none">
      <div className="markdown-body">
        <Markdown remarkPlugins={[remarkGfm]}>{content}</Markdown>
      </div>
    </div>
  );
}
