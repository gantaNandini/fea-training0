import * as React from 'react'
import { splitBold, type BioBlock } from '@/lib/bio-format'

function Inline({ text }: { text: string }) {
  return (
    <>
      {splitBold(text).map((p, i) => (p.bold ? <strong key={i}>{p.text}</strong> : <React.Fragment key={i}>{p.text}</React.Fragment>))}
    </>
  )
}

/** Shows a parsed biography: paragraphs, bold headings and bullet lists. */
export function BioText({ blocks, className }: { blocks: BioBlock[]; className?: string }) {
  return (
    <div className={className}>
      {blocks.map((b, i) =>
        b.kind === 'heading' ? (
          <h4 key={i} className="mt-5 text-base font-semibold text-foreground">
            <Inline text={b.text} />
          </h4>
        ) : b.kind === 'list' ? (
          <ul key={i} className="mt-2 list-disc space-y-1 pl-5">
            {b.items.map((it, j) => (
              <li key={j}>
                <Inline text={it} />
              </li>
            ))}
          </ul>
        ) : (
          <p key={i} className="mt-3 first:mt-0">
            <Inline text={b.text} />
          </p>
        ),
      )}
    </div>
  )
}
