import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { MoveNode, MoveTreeState } from '@/core/types';

interface MoveListProps {
  tree: MoveTreeState;
  onSelectNode: (nodeId: string) => void;
  onPromoteVariation: (nodeId: string) => void;
  onMakeMainline: (nodeId: string) => void;
  onDeleteFromHere: (nodeId: string) => void;
}

const NAG_BADGE: Record<number, { glyph: string; cls: string }> = {
  1: { glyph: '!', cls: 'text-[#5c9ee6]' },
  2: { glyph: '?', cls: 'text-[#e59a3c]' },
  3: { glyph: '!!', cls: 'text-[#26c2a3]' },
  4: { glyph: '??', cls: 'text-[#fa412d]' },
  5: { glyph: '!?', cls: 'text-[#95bb4a]' },
  6: { glyph: '?!', cls: 'text-[#f0c15c]' },
};

interface MainRow {
  moveNumber: number;
  white: MoveNode | null;
  black: MoveNode | null;
  whiteSideLines: MoveNode[]; // variations branching before/instead of white move (i.e. children of white's parent after index 0)
  blackSideLines: MoveNode[]; // variations branching instead of black move
}

function formatNag(nags: number[]): React.ReactNode {
  if (!nags || nags.length === 0) return null;
  const badge = NAG_BADGE[nags[0]];
  if (!badge) return null;
  return <span className={`ml-0.5 font-extrabold ${badge.cls}`}>{badge.glyph}</span>;
}

export const MoveList: React.FC<MoveListProps> = ({
  tree,
  onSelectNode,
  onPromoteVariation,
  onMakeMainline,
  onDeleteFromHere,
}) => {
  const activeRef = useRef<HTMLButtonElement | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    nodeId: string;
    isMainline: boolean;
  } | null>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [tree.currentNodeId]);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    window.addEventListener('click', close);
    window.addEventListener('contextmenu', close);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('contextmenu', close);
    };
  }, [contextMenu]);

  // Flatten mainline into two-column rows while preserving sidelines attached to each branch point
  const rows = useMemo(() => {
    const result: MainRow[] = [];
    let parent = tree.nodes[tree.rootId];
    if (!parent) return result;

    let currentRow: MainRow | null = null;

    while (parent && parent.childrenIds.length > 0) {
      const mainId = parent.childrenIds[0];
      const mainNode = tree.nodes[mainId];
      if (!mainNode || !mainNode.san) break;

      const sideLines = parent.childrenIds
        .slice(1)
        .map((id) => tree.nodes[id])
        .filter((n): n is MoveNode => Boolean(n));

      if (mainNode.color === 'w') {
        currentRow = {
          moveNumber: mainNode.moveNumber,
          white: mainNode,
          black: null,
          whiteSideLines: sideLines,
          blackSideLines: [],
        };
        result.push(currentRow);
      } else {
        if (!currentRow || currentRow.black !== null) {
          currentRow = {
            moveNumber: mainNode.moveNumber,
            white: null,
            black: mainNode,
            whiteSideLines: [],
            blackSideLines: sideLines,
          };
          result.push(currentRow);
        } else {
          currentRow.black = mainNode;
          currentRow.blackSideLines = sideLines;
          currentRow = null;
        }
      }

      parent = mainNode;
    }

    return result;
  }, [tree]);

  const mainlineIds = useMemo(() => {
    const set = new Set<string>();
    let cur = tree.nodes[tree.rootId];
    while (cur && cur.childrenIds.length > 0) {
      const nextId = cur.childrenIds[0];
      set.add(nextId);
      cur = tree.nodes[nextId];
    }
    return set;
  }, [tree]);

  const renderInlineVariation = (startNode: MoveNode, depth = 0): React.ReactNode => {
    const nodes: MoveNode[] = [];
    let cursor: MoveNode | undefined = startNode;
    while (cursor) {
      nodes.push(cursor);
      cursor =
        cursor.childrenIds.length > 0
          ? tree.nodes[cursor.childrenIds[0]]
          : undefined;
    }

    return (
      <span
        key={startNode.id}
        className={`inline text-[13px] leading-relaxed text-[#a8a5a0] ${
          depth === 0 ? 'block border-l-2 border-[#3d3a37] pl-2.5 my-1' : 'ml-1'
        }`}
      >
        <span className="text-[#706d69]">(</span>
        {nodes.map((node, idx) => {
          const isActive = tree.currentNodeId === node.id;
          const showNum =
            idx === 0 ||
            node.color === 'w' ||
            Boolean(nodes[idx - 1]?.comment) ||
            (nodes[idx - 1]?.childrenIds.length ?? 0) > 1;
          const numPrefix =
            node.color === 'w'
              ? `${node.moveNumber}. `
              : `${node.moveNumber}... `;

          const subParent = node.parentId ? tree.nodes[node.parentId] : null;
          const subVars =
            idx > 0 && subParent && subParent.childrenIds.length > 1
              ? subParent.childrenIds
                  .slice(1)
                  .map((id) => tree.nodes[id])
                  .filter((n): n is MoveNode => Boolean(n))
              : [];

          return (
            <React.Fragment key={node.id}>
              {subVars.map((sv) => renderInlineVariation(sv, depth + 1))}
              {showNum && (
                <span className="mr-0.5 text-[11px] text-[#7e7b76] tabular-nums">
                  {numPrefix}
                </span>
              )}
              <button
                ref={isActive ? activeRef : undefined}
                type="button"
                onClick={() => onSelectNode(node.id)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setContextMenu({
                    x: e.clientX,
                    y: e.clientY,
                    nodeId: node.id,
                    isMainline: mainlineIds.has(node.id),
                  });
                }}
                className={`mr-1 inline-flex items-center rounded px-1 py-0.5 font-medium transition-colors ${
                  isActive
                    ? 'bg-[#81b64c]/25 text-white ring-1 ring-[#81b64c]/70'
                    : 'text-[#c2bfb9] hover:bg-[#383531] hover:text-white'
                }`}
              >
                {node.san}
                {formatNag(node.nags)}
              </button>
              {node.comment && (
                <span className="mr-1.5 italic text-[#8ea874]">
                  {node.comment}
                </span>
              )}
            </React.Fragment>
          );
        })}
        <span className="text-[#706d69]">)</span>
      </span>
    );
  };

  const renderMainCell = (node: MoveNode | null) => {
    if (!node) {
      return <div className="px-2 py-1 text-[#5e5b57]">…</div>;
    }
    const isActive = tree.currentNodeId === node.id;
    return (
      <button
        ref={isActive ? activeRef : undefined}
        type="button"
        onClick={() => onSelectNode(node.id)}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setContextMenu({
            x: e.clientX,
            y: e.clientY,
            nodeId: node.id,
            isMainline: true,
          });
        }}
        className={`flex w-full items-center gap-1 rounded-[4px] px-2.5 py-1.5 text-left text-[14.5px] font-semibold transition-colors ${
          isActive
            ? 'bg-[#48443f] text-white shadow-[inset_0_-2px_0_#81b64c]'
            : 'text-[#d8d5cf] hover:bg-[#35322e] hover:text-white'
        }`}
      >
        <span>{node.san}</span>
        {formatNag(node.nags)}
        {node.shapes.length > 0 && (
          <span
            className="ml-auto h-1.5 w-1.5 rounded-full bg-[#ffaa00]"
            title="Has board annotations"
          />
        )}
      </button>
    );
  };

  const rootNode = tree.nodes[tree.rootId];

  if (rows.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-6 py-10 text-center">
        <p className="text-sm font-semibold text-[#bababa]">No moves yet</p>
        <p className="mt-1 text-xs text-[#8b8987]">
          Drag or click pieces on the board to start analyzing, or load a PGN / Master Game.
        </p>
      </div>
    );
  }

  return (
    <div className="relative flex-1 overflow-y-auto px-2 py-2">
      {rootNode?.comment && (
        <div className="mb-2 rounded bg-[#211f1c] px-2.5 py-1.5 text-xs italic text-[#99b57d]">
          {rootNode.comment}
        </div>
      )}

      <div className="space-y-0.5">
        {rows.map((row, idx) => {
          const zebra = idx % 2 === 1 ? 'bg-[#2b2926]/55' : '';
          const hasWhiteCommentOrVar =
            Boolean(row.white?.comment) || row.whiteSideLines.length > 0;
          const hasBlackCommentOrVar =
            Boolean(row.black?.comment) || row.blackSideLines.length > 0;

          return (
            <div key={`${row.moveNumber}-${row.white?.id ?? row.black?.id}`}>
              {!hasWhiteCommentOrVar ? (
                <div
                  className={`grid grid-cols-[40px_1fr_1fr] items-center rounded-[4px] px-1 ${zebra}`}
                >
                  <span className="select-none text-right pr-2 text-[13px] font-medium text-[#7e7b76] tabular-nums">
                    {row.moveNumber}.
                  </span>
                  {renderMainCell(row.white)}
                  {row.black ? renderMainCell(row.black) : <div />}
                </div>
              ) : (
                <>
                  <div
                    className={`grid grid-cols-[40px_1fr_1fr] items-center rounded-[4px] px-1 ${zebra}`}
                  >
                    <span className="select-none text-right pr-2 text-[13px] font-medium text-[#7e7b76] tabular-nums">
                      {row.moveNumber}.
                    </span>
                    {renderMainCell(row.white)}
                    <div className="px-2.5 py-1.5 text-[13px] text-[#67645f]">…</div>
                  </div>

                  {row.white?.comment && (
                    <div className="my-1 ml-10 rounded bg-[#211f1c] px-3 py-2 text-[13px] leading-relaxed text-[#a8c488]">
                      {row.white.comment}
                    </div>
                  )}
                  {row.whiteSideLines.length > 0 && (
                    <div className="my-1 ml-9">
                      {row.whiteSideLines.map((v) => renderInlineVariation(v))}
                    </div>
                  )}

                  {row.black && (
                    <div
                      className={`grid grid-cols-[40px_1fr_1fr] items-center rounded-[4px] px-1 ${zebra}`}
                    >
                      <span className="select-none text-right pr-2 text-[13px] font-medium text-[#7e7b76] tabular-nums">
                        {row.moveNumber}.
                      </span>
                      <div className="px-2.5 py-1.5 text-[13px] text-[#67645f]">…</div>
                      {renderMainCell(row.black)}
                    </div>
                  )}
                </>
              )}

              {hasBlackCommentOrVar && (
                <>
                  {row.black?.comment && (
                    <div className="my-1 ml-10 rounded bg-[#211f1c] px-3 py-2 text-[13px] leading-relaxed text-[#a8c488]">
                      {row.black.comment}
                    </div>
                  )}
                  {row.blackSideLines.length > 0 && (
                    <div className="my-1 ml-9">
                      {row.blackSideLines.map((v) => renderInlineVariation(v))}
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>

      {/* Result footer */}
      {tree.headers.Result && tree.headers.Result !== '*' && (
        <div className="mt-3 border-t border-[#3d3a37] pt-2 text-center text-xs font-bold text-[#bababa] tabular-nums">
          {tree.headers.Result}
        </div>
      )}

      {/* Right-click Move Context Menu */}
      {contextMenu && (
        <div
          className="fixed z-50 min-w-[180px] overflow-hidden rounded-md border border-[#45423e] bg-[#262421] py-1 shadow-[0_10px_30px_rgba(0,0,0,0.65)]"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          {!contextMenu.isMainline && (
            <>
              <button
                type="button"
                onClick={() => {
                  onPromoteVariation(contextMenu.nodeId);
                  setContextMenu(null);
                }}
                className="flex w-full items-center px-3.5 py-2 text-left text-[13px] font-medium text-[#e2dfd9] hover:bg-[#383531]"
              >
                Promote Variation
              </button>
              <button
                type="button"
                onClick={() => {
                  onMakeMainline(contextMenu.nodeId);
                  setContextMenu(null);
                }}
                className="flex w-full items-center px-3.5 py-2 text-left text-[13px] font-medium text-[#e2dfd9] hover:bg-[#383531]"
              >
                Make Mainline
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              onDeleteFromHere(contextMenu.nodeId);
              setContextMenu(null);
            }}
            className="flex w-full items-center px-3.5 py-2 text-left text-[13px] font-medium text-[#fa6455] hover:bg-[#383531]"
          >
            Delete from here
          </button>
        </div>
      )}
    </div>
  );
};
