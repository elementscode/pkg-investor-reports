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

/* One styled piece of a line: code, a link, bold, or italic. */
const STYLED = /`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|\*([^*]+)\*/g;

function plain(text: string): Span {
  return { text, bold: false, italic: false, code: false, href: "" };
}

/** The spans of one line of text. */
export function spansOf(text: string): Span[] {
  const spans: Span[] = [];
  let from = 0;

  for (const match of text.matchAll(STYLED)) {
    const at = match.index ?? 0;

    if (at > from) {
      spans.push(plain(text.slice(from, at)));
    }

    const [whole, code, linkText, address, bold, italic] = match;

    if (code !== undefined) {
      spans.push({ ...plain(code), code: true });
    } else if (linkText !== undefined && SAFE_ADDRESS.test(address)) {
      spans.push({ ...plain(linkText), href: address });
    } else if (bold !== undefined) {
      spans.push({ ...plain(bold), bold: true });
    } else if (italic !== undefined) {
      spans.push({ ...plain(italic), italic: true });
    } else {
      // A link whose address is not allowed stays as the text that was typed.
      spans.push(plain(whole));
    }

    from = at + whole.length;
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
