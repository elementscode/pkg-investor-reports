/*
 * A small Markdown reader for the written update of a report. It turns
 * the text into a list of blocks, and a template writes each block with
 * ordinary tags. No HTML is ever built from the text: every character the
 * founder typed reaches the page as text, which the template escapes, so
 * a tag or a script in an update is shown as the characters it is.
 *
 * What it reads: headings (#, ##, ###), paragraphs, bullet lists (- or *),
 * numbered lists (1.), **bold**, *italic*, `code` and [links](https://...).
 * A link is kept only when its address starts with https://, http:// or
 * mailto:. Any other address, such as javascript:, leaves the link as the
 * plain text that was typed.
 */

/** The kinds of block in an update. */
export enum BlockKind {
  Heading = "heading",
  Paragraph = "paragraph",
  BulletList = "bulletList",
  NumberedList = "numberedList",
}

/** A run of text with one style. href is "" for text that is not a link. */
export interface Span {
  text: string;
  bold: boolean;
  italic: boolean;
  code: boolean;
  href: string;
}

/** One block of an update. A heading or paragraph has spans. A list has items, each a list of spans. */
export interface Block {
  kind: BlockKind;

  /** 1 for a heading written with # or ##, 2 for ###. 0 for a block that is not a heading. */
  level: number;
  spans: Span[];
  items: Span[][];
}

const SAFE_ADDRESS = /^(https:\/\/|http:\/\/|mailto:)/i;

const WHITESPACE = /\s/;

function plain(text: string): Span {
  return { text, bold: false, italic: false, code: false, href: "" };
}

/*
 * Finds the next place at or after a position where a test holds, for
 * positions that only go forward. It remembers the last answer, so every
 * search of one line together reads each character once: a line of
 * 200,000 "[" with no "]" is read once, not once for each "[".
 */
function forwardFinder(text: string, stops: (char: string) => boolean): (from: number) => number {
  let searchedFrom = -1;
  let found = -1;

  return (from: number): number => {
    // The last answer still holds when it lies at or after this position,
    // and so does "none" from an earlier position.
    if (searchedFrom !== -1 && from >= searchedFrom && (found === -1 || found >= from)) {
      return found;
    }

    searchedFrom = from;
    found = -1;

    for (let at = from; at < text.length; at++) {
      if (stops(text[at])) {
        found = at;

        break;
      }
    }

    return found;
  };
}

/**
 * The spans of one line of text. A styled piece is `code`, a
 * [link](address), **bold** or *italic*, each with at least one character
 * inside and none of its own closing character. The line is read once from
 * left to right, in time that grows with its length and no faster.
 */
export function spansOf(text: string): Span[] {
  const spans: Span[] = [];
  const nextBacktick = forwardFinder(text, (char) => char === "`");
  const nextBracket = forwardFinder(text, (char) => char === "]");
  const nextStar = forwardFinder(text, (char) => char === "*");
  const nextAddressEnd = forwardFinder(text, (char) => char === ")" || WHITESPACE.test(char));
  let from = 0;
  let at = 0;

  // Writes the plain text before a styled piece, the piece, and moves past it.
  function add(span: Span, end: number): void {
    if (at > from) {
      spans.push(plain(text.slice(from, at)));
    }

    spans.push(span);
    from = end;
    at = end;
  }

  while (at < text.length) {
    const char = text[at];

    if (char === "`") {
      const close = nextBacktick(at + 1);

      if (close > at + 1) {
        add({ ...plain(text.slice(at + 1, close)), code: true }, close + 1);

        continue;
      }
    }

    if (char === "[") {
      const close = nextBracket(at + 1);

      if (close > at + 1 && text[close + 1] === "(") {
        const end = nextAddressEnd(close + 2);

        if (end > close + 2 && text[end] === ")") {
          const address = text.slice(close + 2, end);

          // A link whose address is not allowed stays as the text that was typed.
          const span = SAFE_ADDRESS.test(address)
            ? { ...plain(text.slice(at + 1, close)), href: address }
            : plain(text.slice(at, end + 1));

          add(span, end + 1);

          continue;
        }
      }
    }

    if (char === "*") {
      // Bold first: two stars, text with no star, two stars.
      if (text[at + 1] === "*") {
        const close = nextStar(at + 2);

        if (close > at + 2 && text[close + 1] === "*") {
          add({ ...plain(text.slice(at + 2, close)), bold: true }, close + 2);

          continue;
        }
      }

      // Italic: one star, text with no star, one star. A second star here
      // is no italic, and it is not searched from, so each finder is only
      // ever asked about a later position than the time before.
      const close = text[at + 1] === "*" ? -1 : nextStar(at + 1);

      if (close > at + 1) {
        add({ ...plain(text.slice(at + 1, close)), italic: true }, close + 1);

        continue;
      }
    }

    at++;
  }

  if (from < text.length) {
    spans.push(plain(text.slice(from)));
  }

  return spans;
}

const HEADING = /^(#{1,6})\s+(.*)$/;
const BULLET = /^[-*]\s+(.*)$/;
const NUMBERED = /^\d+[.)]\s+(.*)$/;

function block(kind: BlockKind): Block {
  return { kind, level: 0, spans: [], items: [] };
}

/**
 * The blocks of an update, in order. Empty for no text. A line that is
 * not a heading or a list item continues the paragraph before it, and an
 * empty line ends a paragraph or a list.
 */
export function blocksOf(text: string | null): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let list: Block | null = null;

  function endParagraph(): void {
    if (paragraph.length > 0) {
      blocks.push({ ...block(BlockKind.Paragraph), spans: spansOf(paragraph.join(" ")) });
      paragraph = [];
    }
  }

  function endList(): void {
    if (list) {
      blocks.push(list);
      list = null;
    }
  }

  function addItem(kind: BlockKind, itemText: string): void {
    endParagraph();

    if (list && list.kind !== kind) {
      endList();
    }

    list = list ?? block(kind);
    list.items.push(spansOf(itemText));
  }

  for (const raw of (text ?? "").split("\n")) {
    const line = raw.trim();
    const heading = HEADING.exec(line);
    const bullet = BULLET.exec(line);
    const numbered = NUMBERED.exec(line);

    if (line === "") {
      endParagraph();
      endList();
    } else if (heading) {
      endParagraph();
      endList();
      blocks.push({ ...block(BlockKind.Heading), level: heading[1].length <= 2 ? 1 : 2, spans: spansOf(heading[2]) });
    } else if (bullet) {
      addItem(BlockKind.BulletList, bullet[1]);
    } else if (numbered) {
      addItem(BlockKind.NumberedList, numbered[1]);
    } else {
      endList();
      paragraph.push(line);
    }
  }

  endParagraph();
  endList();

  return blocks;
}
