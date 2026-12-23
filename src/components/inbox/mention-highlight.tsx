"use client";

import React from "react";

const MENTION_SPLIT_RE = /(@[a-zA-Z0-9._+-]+(?:@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})?)/g;

export function HighlightedNoteText({ text }: { text: string }) {
  const parts = text.split(MENTION_SPLIT_RE);
  return (
    <>
      {parts.map((part, idx) =>
        part.startsWith("@") && part.length > 1 ? (
          <span
            key={idx}
            className="rounded bg-primary/15 px-1 py-0.5 font-medium text-primary"
          >
            {part}
          </span>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        ),
      )}
    </>
  );
}
