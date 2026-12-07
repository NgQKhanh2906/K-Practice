export interface MdastNode {
  type: string;
  value?: string;
  data?: Record<string, unknown>;
  children?: MdastNode[];
}

type HighlightToken = { kind: "delim" } | { kind: "node"; node: MdastNode };

const SKIP_NODE_TYPES = new Set([
  "code",
  "inlineCode",
  "math",
  "inlineMath",
  "osHighlight",
  "html",
]);

function tokenizeTextWithDelims(value: string): HighlightToken[] {
  const tokens: HighlightToken[] = [];
  let bufStart = 0;
  let i = 0;

  while (i < value.length) {
    if (value[i] === "=") {
      let runEnd = i + 1;
      while (runEnd < value.length && value[runEnd] === "=") {
        runEnd += 1;
      }
      // Split only exact `==` runs; keep `===` or `====` as literal text.
      if (runEnd - i === 2) {
        if (i > bufStart) {
          tokens.push({
            kind: "node",
            node: { type: "text", value: value.slice(bufStart, i) },
          });
        }
        tokens.push({ kind: "delim" });
        bufStart = runEnd;
      }
      i = runEnd;
      continue;
    }
    i += 1;
  }

  if (bufStart < value.length) {
    tokens.push({
      kind: "node",
      node: { type: "text", value: value.slice(bufStart) },
    });
  }

  return tokens;
}

function isValidHighlightInner(inner: HighlightToken[]): boolean {
  if (inner.length === 0) return false;

  const first = inner[0];
  if (
    first?.kind === "node" &&
    first.node.type === "text" &&
    typeof first.node.value === "string" &&
    /^\s/.test(first.node.value)
  ) {
    return false;
  }

  const last = inner[inner.length - 1];
  if (
    last?.kind === "node" &&
    last.node.type === "text" &&
    typeof last.node.value === "string" &&
    /\s$/.test(last.node.value)
  ) {
    return false;
  }

  for (const token of inner) {
    if (
      token.kind === "node" &&
      token.node.type === "text" &&
      typeof token.node.value === "string" &&
      token.node.value.includes("\n")
    ) {
      return false;
    }
  }

  return true;
}

/**
 * Converts `==...==` highlight spans into `<mark class="os-key-highlight">`,
 * supporting both single text nodes and spans crossing sibling inline nodes
 * such as `inlineCode`, `inlineMath`, `strong`, or `emphasis`.
 */
export function transformMdastHighlights(node: MdastNode): void {
  if (!Array.isArray(node.children) || SKIP_NODE_TYPES.has(node.type)) {
    return;
  }

  const tokens: HighlightToken[] = [];
  for (const child of node.children) {
    if (
      child.type === "text" &&
      typeof child.value === "string" &&
      child.value.includes("==")
    ) {
      tokens.push(...tokenizeTextWithDelims(child.value));
    } else {
      tokens.push({ kind: "node", node: child });
    }
  }

  const nextChildren: MdastNode[] = [];
  let i = 0;

  while (i < tokens.length) {
    const token = tokens[i];
    if (token.kind === "node") {
      nextChildren.push(token.node);
      i += 1;
      continue;
    }

    let closeIdx = -1;
    for (let j = i + 1; j < tokens.length; j += 1) {
      if (tokens[j].kind === "delim") {
        closeIdx = j;
        break;
      }
    }

    if (closeIdx !== -1) {
      const inner = tokens.slice(i + 1, closeIdx);
      if (isValidHighlightInner(inner)) {
        nextChildren.push({
          type: "osHighlight",
          data: {
            hName: "mark",
            hProperties: { className: ["os-key-highlight"] },
          },
          children: inner.map(
            (item) => (item as { kind: "node"; node: MdastNode }).node
          ),
        });
        i = closeIdx + 1;
        continue;
      }
    }

    nextChildren.push({ type: "text", value: "==" });
    i += 1;
  }

  node.children = nextChildren;
  for (const child of nextChildren) {
    if (child.type !== "osHighlight") {
      transformMdastHighlights(child);
    }
  }
}

export function remarkHighlightMark() {
  return (tree: MdastNode) => {
    transformMdastHighlights(tree);
  };
}
