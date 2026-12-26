import { Chess } from 'chess.js';
import {
  applyMoveToPieces,
  createInitialPieces,
  DEFAULT_FEN,
} from './pieceTracker';
import type {
  BoardShape,
  Color,
  GameHeaders,
  MoveNode,
  MoveTreeState,
  PieceSymbol,
  ShapeColor,
  Square,
} from './types';

let idCounter = 0;
function nextNodeId(): string {
  idCounter += 1;
  return `n_${Date.now().toString(36)}_${idCounter}`;
}

export function createTreeFromFen(
  fen: string = DEFAULT_FEN,
  headers: GameHeaders = {}
): MoveTreeState {
  const chess = new Chess(fen);
  const normalizedFen = chess.fen();
  const rootId = nextNodeId();
  const plyOffset =
    (chess.moveNumber() - 1) * 2 + (chess.turn() === 'b' ? 1 : 0);

  const root: MoveNode = {
    id: rootId,
    parentId: null,
    childrenIds: [],
    fen: normalizedFen,
    pieces: createInitialPieces(normalizedFen),
    san: null,
    uci: null,
    from: null,
    to: null,
    color: null,
    movedPiece: null,
    capturedPiece: null,
    promotion: null,
    flags: '',
    isCheck: chess.inCheck(),
    isCheckmate: chess.isCheckmate(),
    ply: plyOffset,
    moveNumber: chess.moveNumber(),
    comment: '',
    nags: [],
    shapes: [],
  };

  const finalHeaders: GameHeaders = { ...headers };
  if (normalizedFen !== DEFAULT_FEN && !finalHeaders.FEN) {
    finalHeaders.FEN = normalizedFen;
    finalHeaders.SetUp = '1';
  }

  return {
    rootId,
    currentNodeId: rootId,
    nodes: { [rootId]: root },
    headers: finalHeaders,
  };
}

export interface PlayMoveResult {
  tree: MoveTreeState;
  moveNode: MoveNode;
  capturedPieceId: string | null;
  capturedTrackedPiece: ReturnType<typeof applyMoveToPieces>['capturedPiece'];
  alreadyExisted: boolean;
}

export function playMove(
  tree: MoveTreeState,
  move: { from: Square; to: Square; promotion?: PieceSymbol }
): PlayMoveResult | null {
  const current = tree.nodes[tree.currentNodeId];
  if (!current) return null;

  const chess = new Chess(current.fen);
  let executed;
  try {
    executed = chess.move({
      from: move.from,
      to: move.to,
      promotion: move.promotion,
    });
  } catch {
    return null;
  }
  if (!executed) return null;

  const uci = `${executed.from}${executed.to}${executed.promotion ?? ''}`;

  // Check if this move already exists as a child
  for (const childId of current.childrenIds) {
    const child = tree.nodes[childId];
    if (child && child.uci === uci) {
      return {
        tree: {
          ...tree,
          currentNodeId: child.id,
        },
        moveNode: child,
        capturedPieceId: null,
        capturedTrackedPiece: null,
        alreadyExisted: true,
      };
    }
  }

  const { nextPieces, capturedPiece } = applyMoveToPieces(current.pieces, {
    from: executed.from as Square,
    to: executed.to as Square,
    color: executed.color as Color,
    piece: executed.piece as PieceSymbol,
    promotion: executed.promotion as PieceSymbol | undefined,
    flags: executed.flags,
  });

  const newId = nextNodeId();
  const nextPly = current.ply + 1;
  const moveNumber = Math.floor((nextPly - 1) / 2) + 1;
  const newNode: MoveNode = {
    id: newId,
    parentId: current.id,
    childrenIds: [],
    fen: chess.fen(),
    pieces: nextPieces,
    san: executed.san,
    uci,
    from: executed.from as Square,
    to: executed.to as Square,
    color: executed.color as Color,
    movedPiece: executed.piece as PieceSymbol,
    capturedPiece: (executed.captured as PieceSymbol | undefined) ?? null,
    promotion: (executed.promotion as PieceSymbol | undefined) ?? null,
    flags: executed.flags,
    isCheck: chess.inCheck(),
    isCheckmate: chess.isCheckmate(),
    ply: nextPly,
    moveNumber,
    comment: '',
    nags: [],
    shapes: [],
  };

  const updatedParent: MoveNode = {
    ...current,
    childrenIds: [...current.childrenIds, newId],
  };

  return {
    tree: {
      ...tree,
      currentNodeId: newId,
      nodes: {
        ...tree.nodes,
        [current.id]: updatedParent,
        [newId]: newNode,
      },
    },
    moveNode: newNode,
    capturedPieceId: capturedPiece?.id ?? null,
    capturedTrackedPiece: capturedPiece,
    alreadyExisted: false,
  };
}

export function navigateTo(
  tree: MoveTreeState,
  targetNodeId: string
): { tree: MoveTreeState; animate: boolean } {
  if (!tree.nodes[targetNodeId] || targetNodeId === tree.currentNodeId) {
    return { tree, animate: false };
  }
  const current = tree.nodes[tree.currentNodeId];
  const target = tree.nodes[targetNodeId];
  const isAdjacent =
    current?.parentId === targetNodeId || target?.parentId === tree.currentNodeId;

  return {
    tree: {
      ...tree,
      currentNodeId: targetNodeId,
    },
    animate: isAdjacent,
  };
}

export function stepForward(tree: MoveTreeState): {
  tree: MoveTreeState;
  animate: boolean;
  movedNode: MoveNode | null;
} {
  const current = tree.nodes[tree.currentNodeId];
  if (!current || current.childrenIds.length === 0) {
    return { tree, animate: false, movedNode: null };
  }
  const nextId = current.childrenIds[0];
  return {
    tree: { ...tree, currentNodeId: nextId },
    animate: true,
    movedNode: tree.nodes[nextId] ?? null,
  };
}

export function stepBackward(tree: MoveTreeState): {
  tree: MoveTreeState;
  animate: boolean;
} {
  const current = tree.nodes[tree.currentNodeId];
  if (!current || !current.parentId) {
    return { tree, animate: false };
  }
  return {
    tree: { ...tree, currentNodeId: current.parentId },
    animate: true,
  };
}

export function goToStart(tree: MoveTreeState): {
  tree: MoveTreeState;
  animate: boolean;
} {
  const current = tree.nodes[tree.currentNodeId];
  const isAdjacent = current?.parentId === tree.rootId;
  return {
    tree: { ...tree, currentNodeId: tree.rootId },
    animate: isAdjacent,
  };
}

export function goToEnd(tree: MoveTreeState): {
  tree: MoveTreeState;
  animate: boolean;
} {
  let cursor = tree.nodes[tree.currentNodeId];
  let steps = 0;
  while (cursor && cursor.childrenIds.length > 0) {
    cursor = tree.nodes[cursor.childrenIds[0]];
    steps += 1;
  }
  if (!cursor || cursor.id === tree.currentNodeId) {
    return { tree, animate: false };
  }
  return {
    tree: { ...tree, currentNodeId: cursor.id },
    animate: steps === 1,
  };
}

export function switchVariation(
  tree: MoveTreeState,
  direction: 'next' | 'prev'
): MoveTreeState {
  const current = tree.nodes[tree.currentNodeId];
  if (!current || !current.parentId) return tree;
  const parent = tree.nodes[current.parentId];
  if (!parent || parent.childrenIds.length <= 1) return tree;

  const idx = parent.childrenIds.indexOf(current.id);
  if (idx === -1) return tree;
  const delta = direction === 'next' ? 1 : -1;
  const nextIdx =
    (idx + delta + parent.childrenIds.length) % parent.childrenIds.length;
  return {
    ...tree,
    currentNodeId: parent.childrenIds[nextIdx],
  };
}

export function promoteVariation(
  tree: MoveTreeState,
  nodeId: string
): MoveTreeState {
  const node = tree.nodes[nodeId];
  if (!node || !node.parentId) return tree;
  const parent = tree.nodes[node.parentId];
  if (!parent) return tree;
  const idx = parent.childrenIds.indexOf(nodeId);
  if (idx <= 0) return tree;

  const nextChildren = [...parent.childrenIds];
  [nextChildren[idx - 1], nextChildren[idx]] = [
    nextChildren[idx],
    nextChildren[idx - 1],
  ];

  return {
    ...tree,
    nodes: {
      ...tree.nodes,
      [parent.id]: { ...parent, childrenIds: nextChildren },
    },
  };
}

export function makeMainline(tree: MoveTreeState, nodeId: string): MoveTreeState {
  let cursorId: string | null = nodeId;
  const updatedNodes = { ...tree.nodes };

  while (cursorId) {
    const node: MoveNode | undefined = updatedNodes[cursorId];
    if (!node || !node.parentId) break;
    const parent: MoveNode | undefined = updatedNodes[node.parentId];
    if (!parent) break;
    const idx = parent.childrenIds.indexOf(cursorId);
    if (idx > 0) {
      const nextChildren = [
        cursorId,
        ...parent.childrenIds.filter((id) => id !== cursorId),
      ];
      updatedNodes[parent.id] = { ...parent, childrenIds: nextChildren };
    }
    cursorId = parent.id;
  }

  return {
    ...tree,
    nodes: updatedNodes,
  };
}

export function deleteFromHere(
  tree: MoveTreeState,
  nodeId: string
): MoveTreeState {
  if (nodeId === tree.rootId) return tree;
  const target = tree.nodes[nodeId];
  if (!target || !target.parentId) return tree;

  const nextNodes = { ...tree.nodes };
  const deletedIds = new Set<string>();

  const collect = (id: string) => {
    deletedIds.add(id);
    const n = nextNodes[id];
    if (!n) return;
    for (const cid of n.childrenIds) {
      collect(cid);
    }
    delete nextNodes[id];
  };
  collect(nodeId);

  const parent = nextNodes[target.parentId];
  if (parent) {
    nextNodes[parent.id] = {
      ...parent,
      childrenIds: parent.childrenIds.filter((id) => id !== nodeId),
    };
  }

  const nextCurrentId = deletedIds.has(tree.currentNodeId)
    ? target.parentId
    : tree.currentNodeId;

  return {
    ...tree,
    currentNodeId: nextCurrentId,
    nodes: nextNodes,
  };
}

export function setNodeComment(
  tree: MoveTreeState,
  nodeId: string,
  comment: string
): MoveTreeState {
  const node = tree.nodes[nodeId];
  if (!node) return tree;
  return {
    ...tree,
    nodes: {
      ...tree.nodes,
      [nodeId]: { ...node, comment },
    },
  };
}

export function toggleNodeNag(
  tree: MoveTreeState,
  nodeId: string,
  nag: number
): MoveTreeState {
  const node = tree.nodes[nodeId];
  if (!node) return tree;
  const exists = node.nags.includes(nag);
  const nextNags = exists ? [] : [nag];
  return {
    ...tree,
    nodes: {
      ...tree.nodes,
      [nodeId]: { ...node, nags: nextNags },
    },
  };
}

function shapesEqual(a: BoardShape, b: BoardShape): boolean {
  return (
    a.kind === b.kind &&
    a.from === b.from &&
    a.to === b.to &&
    a.color === b.color
  );
}

export function toggleNodeShape(
  tree: MoveTreeState,
  nodeId: string,
  shape: BoardShape
): MoveTreeState {
  const node = tree.nodes[nodeId];
  if (!node) return tree;
  const exists = node.shapes.some((s) => shapesEqual(s, shape));
  const nextShapes = exists
    ? node.shapes.filter((s) => !shapesEqual(s, shape))
    : [
        ...node.shapes.filter(
          (s) => !(s.kind === shape.kind && s.from === shape.from && s.to === shape.to)
        ),
        shape,
      ];
  return {
    ...tree,
    nodes: {
      ...tree.nodes,
      [nodeId]: { ...node, shapes: nextShapes },
    },
  };
}

export function clearNodeShapes(
  tree: MoveTreeState,
  nodeId: string
): MoveTreeState {
  const node = tree.nodes[nodeId];
  if (!node || node.shapes.length === 0) return tree;
  return {
    ...tree,
    nodes: {
      ...tree.nodes,
      [nodeId]: { ...node, shapes: [] },
    },
  };
}

// ---------- PGN Parsing & Exporting ----------

const CODE_TO_COLOR: Record<string, ShapeColor> = {
  G: 'green',
  R: 'red',
  B: 'blue',
  Y: 'yellow',
  O: 'orange',
};

const COLOR_TO_CODE: Record<ShapeColor, string> = {
  green: 'G',
  red: 'R',
  blue: 'B',
  yellow: 'Y',
  orange: 'O',
};

function parseCommentAndTags(raw: string): {
  comment: string;
  shapes: BoardShape[];
} {
  const shapes: BoardShape[] = [];
  let text = raw;

  text = text.replace(/\[%cal\s+([^\]]+)\]/g, (_, list: string) => {
    for (const token of list.split(',')) {
      const trimmed = token.trim();
      if (trimmed.length >= 5) {
        const color = CODE_TO_COLOR[trimmed[0].toUpperCase()] ?? 'orange';
        const from = trimmed.slice(1, 3) as Square;
        const to = trimmed.slice(3, 5) as Square;
        shapes.push({ kind: 'arrow', from, to, color });
      }
    }
    return '';
  });

  text = text.replace(/\[%csl\s+([^\]]+)\]/g, (_, list: string) => {
    for (const token of list.split(',')) {
      const trimmed = token.trim();
      if (trimmed.length >= 3) {
        const color = CODE_TO_COLOR[trimmed[0].toUpperCase()] ?? 'red';
        const from = trimmed.slice(1, 3) as Square;
        shapes.push({ kind: 'highlight', from, color });
      }
    }
    return '';
  });

  // Strip other [%clk ...] / [%eval ...] metadata gracefully
  text = text.replace(/\[%[a-zA-Z]+\s+[^\]]*\]/g, '').trim();

  return { comment: text, shapes };
}

type Token =
  | { type: 'comment'; value: string }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'nag'; value: number }
  | { type: 'result'; value: string }
  | { type: 'word'; value: string };

const GLYPH_TO_NAG: Record<string, number> = {
  '!': 1,
  '?': 2,
  '!!': 3,
  '??': 4,
  '!?': 5,
  '?!': 6,
};

function tokenizePgnMoves(movetext: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const len = movetext.length;

  while (i < len) {
    const ch = movetext[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === '{') {
      const end = movetext.indexOf('}', i + 1);
      if (end === -1) {
        tokens.push({ type: 'comment', value: movetext.slice(i + 1) });
        break;
      }
      tokens.push({ type: 'comment', value: movetext.slice(i + 1, end) });
      i = end + 1;
      continue;
    }
    if (ch === ';') {
      const nl = movetext.indexOf('\n', i + 1);
      if (nl === -1) break;
      i = nl + 1;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i += 1;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i += 1;
      continue;
    }
    if (ch === '$') {
      let j = i + 1;
      while (j < len && /\d/.test(movetext[j])) j += 1;
      const num = parseInt(movetext.slice(i + 1, j), 10);
      if (!Number.isNaN(num)) tokens.push({ type: 'nag', value: num });
      i = j;
      continue;
    }

    let j = i;
    while (j < len && !/[\s{}();$]/.test(movetext[j])) j += 1;
    const word = movetext.slice(i, j);
    i = j;

    if (
      word === '1-0' ||
      word === '0-1' ||
      word === '1/2-1/2' ||
      word === '*'
    ) {
      tokens.push({ type: 'result', value: word });
      continue;
    }

    // Strip leading move numbers like "1." or "12..."
    const stripped = word.replace(/^\d+\.+/, '');
    if (!stripped || /^\.+$/.test(stripped)) continue;

    // Extract trailing glyph (!, ?, !!, ??, !?, ?!)
    const match = stripped.match(/^(.+?)(!!|\?\?|!\?|\?!|!|\?)$/);
    if (match) {
      tokens.push({ type: 'word', value: match[1] });
      const nag = GLYPH_TO_NAG[match[2]];
      if (nag) tokens.push({ type: 'nag', value: nag });
    } else {
      tokens.push({ type: 'word', value: stripped });
    }
  }

  return tokens;
}

export function parsePgnToTree(pgn: string): MoveTreeState {
  const headers: GameHeaders = {};
  const lines = pgn.replace(/\r\n/g, '\n').split('\n');
  const bodyLines: string[] = [];
  let inHeaders = true;

  for (const line of lines) {
    const trimmed = line.trim();
    if (inHeaders && trimmed.startsWith('[') && trimmed.endsWith(']')) {
      const m = trimmed.match(/^\[(\w+)\s+"(.*)"\]$/);
      if (m) {
        headers[m[1]] = m[2].replace(/\\"/g, '"');
      }
      continue;
    }
    if (trimmed !== '' || !inHeaders) {
      inHeaders = false;
      bodyLines.push(line);
    }
  }

  const startFen = headers.FEN ? headers.FEN : DEFAULT_FEN;
  let tree = createTreeFromFen(startFen, headers);
  const tokens = tokenizePgnMoves(bodyLines.join('\n'));
  let idx = 0;

  function parseBranch(startNodeId: string): void {
    let cursorId = startNodeId;
    let prevCursorId = startNodeId;

    while (idx < tokens.length) {
      const tok = tokens[idx];
      if (tok.type === 'rparen') {
        idx += 1;
        return;
      }
      if (tok.type === 'result') {
        if (!tree.headers.Result) {
          tree = { ...tree, headers: { ...tree.headers, Result: tok.value } };
        }
        idx += 1;
        continue;
      }
      if (tok.type === 'lparen') {
        idx += 1;
        // Variation starts from prevCursorId (alternative to the last move played)
        parseBranch(prevCursorId);
        continue;
      }
      if (tok.type === 'comment') {
        const parsed = parseCommentAndTags(tok.value);
        const node = tree.nodes[cursorId];
        if (node) {
          const mergedComment = node.comment
            ? parsed.comment
              ? `${node.comment} ${parsed.comment}`
              : node.comment
            : parsed.comment;
          tree = {
            ...tree,
            nodes: {
              ...tree.nodes,
              [cursorId]: {
                ...node,
                comment: mergedComment,
                shapes: [...node.shapes, ...parsed.shapes],
              },
            },
          };
        }
        idx += 1;
        continue;
      }
      if (tok.type === 'nag') {
        tree = toggleNodeNag(tree, cursorId, tok.value);
        idx += 1;
        continue;
      }
      if (tok.type === 'word') {
        const cursorNode = tree.nodes[cursorId];
        if (!cursorNode) {
          idx += 1;
          continue;
        }
        const chess = new Chess(cursorNode.fen);
        let moved;
        try {
          moved = chess.move(tok.value);
        } catch {
          moved = null;
        }
        if (moved) {
          const res = playMove(
            { ...tree, currentNodeId: cursorId },
            {
              from: moved.from as Square,
              to: moved.to as Square,
              promotion: moved.promotion as PieceSymbol | undefined,
            }
          );
          if (res) {
            tree = res.tree;
            prevCursorId = cursorId;
            cursorId = res.moveNode.id;
          }
        }
        idx += 1;
      }
    }
  }

  parseBranch(tree.rootId);

  // Start user at root (or end if single-move; Chess.com opens at move 0 or end — root lets user step through, or we stay at root)
  return {
    ...tree,
    currentNodeId: tree.rootId,
  };
}

const NAG_TO_GLYPH: Record<number, string> = {
  1: '!',
  2: '?',
  3: '!!',
  4: '??',
  5: '!?',
  6: '?!',
};

function formatNodeAnnotations(node: MoveNode): string {
  const parts: string[] = [];
  if (node.comment.trim()) {
    parts.push(node.comment.trim());
  }
  const arrows = node.shapes.filter((s) => s.kind === 'arrow' && s.to);
  if (arrows.length > 0) {
    const tokens = arrows.map(
      (a) => `${COLOR_TO_CODE[a.color] ?? 'O'}${a.from}${a.to}`
    );
    parts.push(`[%cal ${tokens.join(',')}]`);
  }
  const highlights = node.shapes.filter((s) => s.kind === 'highlight');
  if (highlights.length > 0) {
    const tokens = highlights.map(
      (h) => `${COLOR_TO_CODE[h.color] ?? 'R'}${h.from}`
    );
    parts.push(`[%csl ${tokens.join(',')}]`);
  }
  return parts.length > 0 ? `{${parts.join(' ')}}` : '';
}

export function exportTreeToPgn(tree: MoveTreeState): string {
  const headerOrder = [
    'Event',
    'Site',
    'Date',
    'Round',
    'White',
    'Black',
    'Result',
    'WhiteElo',
    'BlackElo',
    'ECO',
    'Opening',
    'FEN',
    'SetUp',
  ];

  const headerLines: string[] = [];
  const emitted = new Set<string>();
  const defaultHeaders: GameHeaders = {
    Event: tree.headers.Event ?? 'Gambit Analysis',
    Site: tree.headers.Site ?? 'Local',
    Date: tree.headers.Date ?? new Date().toISOString().slice(0, 10).replace(/-/g, '.'),
    Round: tree.headers.Round ?? '?',
    White: tree.headers.White ?? 'White',
    Black: tree.headers.Black ?? 'Black',
    Result: tree.headers.Result ?? '*',
    ...tree.headers,
  };

  for (const key of headerOrder) {
    const val = defaultHeaders[key];
    if (val !== undefined && val !== '') {
      headerLines.push(`[${key} "${val.replace(/"/g, '\\"')}"]`);
      emitted.add(key);
    }
  }
  for (const [k, v] of Object.entries(defaultHeaders)) {
    if (!emitted.has(k) && v !== undefined && v !== '') {
      headerLines.push(`[${k} "${v.replace(/"/g, '\\"')}"]`);
    }
  }

  const root = tree.nodes[tree.rootId];
  const tokens: string[] = [];

  if (root) {
    const rootAnnot = formatNodeAnnotations(root);
    if (rootAnnot) tokens.push(rootAnnot);
  }

  function serializeLine(parentId: string, forceMoveNum: boolean) {
    let parent = tree.nodes[parentId];
    let needMoveNum = forceMoveNum;

    while (parent && parent.childrenIds.length > 0) {
      const mainId = parent.childrenIds[0];
      const mainNode = tree.nodes[mainId];
      if (!mainNode || !mainNode.san) break;

      const isWhite = mainNode.color === 'w';
      if (isWhite) {
        tokens.push(`${mainNode.moveNumber}.`);
      } else if (needMoveNum) {
        tokens.push(`${mainNode.moveNumber}...`);
      }

      const nagStr = mainNode.nags
        .map((n) => NAG_TO_GLYPH[n] ?? `$${n}`)
        .join('');
      tokens.push(`${mainNode.san}${nagStr}`);

      const annot = formatNodeAnnotations(mainNode);
      if (annot) tokens.push(annot);

      const hasSideLines = parent.childrenIds.length > 1;
      if (hasSideLines) {
        for (let i = 1; i < parent.childrenIds.length; i++) {
          const varId = parent.childrenIds[i];
          const varNode = tree.nodes[varId];
          if (!varNode || !varNode.san) continue;
          tokens.push('(');
          const varIsWhite = varNode.color === 'w';
          tokens.push(
            varIsWhite ? `${varNode.moveNumber}.` : `${varNode.moveNumber}...`
          );
          const vNag = varNode.nags
            .map((n) => NAG_TO_GLYPH[n] ?? `$${n}`)
            .join('');
          tokens.push(`${varNode.san}${vNag}`);
          const vAnnot = formatNodeAnnotations(varNode);
          if (vAnnot) tokens.push(vAnnot);
          serializeLine(varId, false);
          tokens.push(')');
        }
      }

      needMoveNum = hasSideLines || Boolean(annot);
      parent = mainNode;
    }
  }

  if (root) {
    serializeLine(root.id, true);
  }
  tokens.push(defaultHeaders.Result ?? '*');

  return `${headerLines.join('\n')}\n\n${tokens.join(' ')}`;
}

// ---------- Material & Display Helpers ----------

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

const STARTING_COUNTS: Record<Exclude<PieceSymbol, 'k'>, number> = {
  q: 1,
  r: 2,
  b: 2,
  n: 2,
  p: 8,
};

export interface MaterialState {
  capturedByWhite: PieceSymbol[]; // black pieces captured by White
  capturedByBlack: PieceSymbol[]; // white pieces captured by Black
  whiteAdvantage: number; // positive if White is ahead, negative if Black ahead
}

export function getMaterialState(fen: string): MaterialState {
  const chess = new Chess(fen);
  const board = chess.board();

  const wCounts: Record<PieceSymbol, number> = { q: 0, r: 0, b: 0, n: 0, p: 0, k: 0 };
  const bCounts: Record<PieceSymbol, number> = { q: 0, r: 0, b: 0, n: 0, p: 0, k: 0 };

  let wScore = 0;
  let bScore = 0;

  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const cell = board[r][f];
      if (!cell) continue;
      const t = cell.type as PieceSymbol;
      if (cell.color === 'w') {
        wCounts[t] += 1;
        wScore += PIECE_VALUES[t];
      } else {
        bCounts[t] += 1;
        bScore += PIECE_VALUES[t];
      }
    }
  }

  const order: Exclude<PieceSymbol, 'k'>[] = ['q', 'r', 'b', 'n', 'p'];
  const capturedByWhite: PieceSymbol[] = [];
  const capturedByBlack: PieceSymbol[] = [];

  for (const p of order) {
    const missingBlack = Math.max(0, STARTING_COUNTS[p] - bCounts[p]);
    for (let i = 0; i < missingBlack; i++) capturedByWhite.push(p);

    const missingWhite = Math.max(0, STARTING_COUNTS[p] - wCounts[p]);
    for (let i = 0; i < missingWhite; i++) capturedByBlack.push(p);
  }

  return {
    capturedByWhite,
    capturedByBlack,
    whiteAdvantage: wScore - bScore,
  };
}

export function getActiveLineIds(tree: MoveTreeState): Set<string> {
  const set = new Set<string>();
  let cursor: MoveNode | undefined = tree.nodes[tree.currentNodeId];
  while (cursor) {
    set.add(cursor.id);
    cursor = cursor.parentId ? tree.nodes[cursor.parentId] : undefined;
  }
  return set;
}
