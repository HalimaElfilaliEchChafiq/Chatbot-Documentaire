'use client';

import { ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';

import { Avatar } from '~/components/ui/avatar';
import type { Person } from '~/lib/api/client';
import { cn } from '~/lib/cn';
import { layoutTree, type Relation, type TreeNode } from '~/lib/org-tree';

const NODE = { width: 196, height: 44 };
const COLUMN = 252;
const ROW = 56;
const MARGIN = 24;

type OrgChartProps = {
  people: Person[];
  selectedId: string | null;
  relations: Map<string, Relation>;
  /** Number of documents each person contributes to the selected one. */
  contributions: Map<string, number>;
  onSelect: (id: string) => void;
};

const position = (node: TreeNode) => ({ x: MARGIN + node.depth * COLUMN, y: MARGIN + node.row * ROW });

function connector(parent: TreeNode, child: TreeNode): string {
  const from = position(parent);
  const to = position(child);
  const startX = from.x + NODE.width;
  const startY = from.y + NODE.height / 2;
  const endY = to.y + NODE.height / 2;
  const middle = (startX + to.x) / 2;
  return `M${startX} ${startY}H${middle}V${endY}H${to.x}`;
}

/** A line is part of the path when rights flow through it to the selected person. */
function lineTone(parent: Relation | undefined, child: Relation | undefined): 'corporate' | 'team' | 'none' {
  if (parent === 'above' && (child === 'above' || child === 'self')) return 'corporate';
  if ((parent === 'self' || parent === 'below') && child === 'below') return 'team';
  return 'none';
}

const LINE = { corporate: 'stroke-corporate', team: 'stroke-team', none: 'stroke-line-strong/60' };
const NODE_TONE: Record<Relation, string> = {
  self: 'border-ink bg-ink text-white',
  above: 'border-corporate bg-corporate-soft text-ink',
  below: 'border-team bg-team-soft text-ink',
  unrelated: 'border-line bg-surface text-ink-soft hover:border-line-strong hover:text-ink',
};

function NodeButton({
  person,
  relation,
  count,
  selected,
  onSelect,
  className,
  style,
}: {
  person: Person;
  relation: Relation;
  count: number;
  selected: boolean;
  onSelect: (id: string) => void;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <button
      type="button"
      data-person={person.id}
      aria-pressed={selected}
      onClick={() => onSelect(person.id)}
      style={style}
      className={cn(
        'flex items-center gap-2.5 rounded-md border px-2 text-left transition-colors',
        NODE_TONE[relation],
        !person.is_active && 'opacity-60',
        className,
      )}
    >
      <Avatar
        name={person.full_name}
        className={cn('size-6', selected ? 'bg-white/15 text-white' : 'bg-surface')}
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm leading-4 font-semibold">{person.full_name}</span>
        <span className={cn('block truncate text-xs', selected ? 'text-night-ink' : 'text-ink-faint')}>
          {person.title}
        </span>
      </span>
      {count > 0 ? (
        <span
          title={`${count} documents`}
          className={cn(
            'rounded-sm px-1.5 font-mono text-xs font-medium text-white',
            relation === 'above' ? 'bg-corporate' : relation === 'below' ? 'bg-team' : 'bg-white/20',
          )}
        >
          {count}
        </span>
      ) : null}
    </button>
  );
}

function Outline({ nodes, ...shared }: { nodes: TreeNode[] } & Omit<OrgChartProps, 'people'>) {
  return (
    <ul className="grid gap-1.5 not-first:pl-4">
      {nodes.map((node) => (
        <li key={node.person.id} className="grid gap-1.5">
          <div className="flex items-center gap-1">
            {node.depth > 0 ? (
              <ChevronRight className="size-3.5 shrink-0 text-ink-faint" aria-hidden />
            ) : null}
            <NodeButton
              person={node.person}
              relation={shared.relations.get(node.person.id) ?? 'unrelated'}
              count={shared.contributions.get(node.person.id) ?? 0}
              selected={node.person.id === shared.selectedId}
              onSelect={shared.onSelect}
              className="h-11 min-w-0 flex-1"
            />
          </div>
          {node.children.length > 0 ? (
            <div className="pl-4">
              <Outline nodes={node.children} {...shared} />
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** The organisation as a chart, or as an indented outline on narrow screens. */
export function OrgChart({ people, ...shared }: OrgChartProps) {
  const { selectedId, relations, contributions, onSelect } = shared;
  const tree = useMemo(() => layoutTree(people), [people]);
  const canvas = useRef<HTMLDivElement>(null);
  const width = MARGIN * 2 + tree.depth * COLUMN + NODE.width;
  const height = MARGIN * 2 + (tree.rows - 1) * ROW + NODE.height;

  useEffect(() => {
    const node = canvas.current?.querySelector(`[data-person="${selectedId}"]`);
    node?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [selectedId]);

  const lines = tree.nodes
    .flatMap((node) =>
      node.children.map((child) => ({
        id: child.person.id,
        path: connector(node, child),
        tone: lineTone(relations.get(node.person.id), relations.get(child.person.id)),
      })),
    )
    // Highlighted lines are drawn last so they stay on top where lines share a segment.
    .sort((a, b) => Number(a.tone !== 'none') - Number(b.tone !== 'none'));

  return (
    <>
      <div className="p-4 md:hidden">
        <Outline nodes={tree.roots} {...shared} />
      </div>
      <div ref={canvas} className="h-full overflow-auto max-md:hidden">
        <div className="relative" style={{ width, height }}>
          <svg width={width} height={height} className="absolute inset-0" aria-hidden>
            {lines.map(({ id, path, tone }) => (
              <path
                key={id}
                d={path}
                fill="none"
                strokeWidth={tone === 'none' ? 1 : 2}
                className={cn('transition-[stroke]', LINE[tone])}
              />
            ))}
          </svg>
          {tree.nodes.map((node) => {
            const { x, y } = position(node);
            return (
              <NodeButton
                key={node.person.id}
                person={node.person}
                relation={relations.get(node.person.id) ?? 'unrelated'}
                count={contributions.get(node.person.id) ?? 0}
                selected={node.person.id === selectedId}
                onSelect={onSelect}
                className="absolute"
                style={{ left: x, top: y, width: NODE.width, height: NODE.height }}
              />
            );
          })}
        </div>
      </div>
    </>
  );
}
