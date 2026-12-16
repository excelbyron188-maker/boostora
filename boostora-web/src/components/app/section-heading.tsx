import Link from "next/link";

export function SectionHeading({ title, href, linkLabel = "See all" }: { title: string; href?: string; linkLabel?: string }) {
  return (
    <div className="mb-3 flex items-end justify-between">
      <h2 className="text-section font-bold">{title}</h2>
      {href && <Link href={href} className="text-small font-semibold text-brand-link">{linkLabel}</Link>}
    </div>
  );
}
