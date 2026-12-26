'use client';

import { Fragment, useEffect, useMemo, useRef } from 'react';

import { Avatar } from '~/components/ui/avatar';
import { SCOPE_ICON, SCOPE_TEXT } from '~/components/ui/scope';
import type { AccessEntry, Person } from '~/lib/api/client';
import { cn } from '~/lib/cn';
import { layoutTree, type Relation, type TreeNode } from '~/lib/org-tree';

const NODE = { width: 248, height: 52 };
const COLUMN = 312;
const ROW = 68;
// A chart with few rows has room for the files of each person.
const FEW_ROWS = 4;
const ROW_WITH_FILES = 180;
const SHOWN_FILES = 3;
const MARGIN = 24;

type OrgChartProps = {
  people: Person[];
  selectedId: string | null;
  relations: Map<string, Relation>;
  /** The documents that the selected person can open, by the colleague they come from. */
  granted: Map<string, AccessEntry[]>;
  onSelect: (id: string) => void;
};

const position = (node: TreeNode, row: number) => ({
  x: MARGIN + node.depth * COLUMN,
  y: MARGIN + node.row * row,
});

function connector(parent: TreeNode, child: TreeNode, row: number): string {
  const from = position(parent, row);
  const to = position(child, row);
  const startX = from.x + NODE.width;
  const startY = from.y + NODE.height / 2;
  const endY = to.y + NODE.height / 2;
  const middle = (startX + to.x) / 2;
  return `M${startX} ${startY}H${middle}V${endY}H${to.x}`;
}

/** An arrowhead where the right arrives: at the person below for corporate files, above for team files. */
function arrowhead(parent: TreeNode, child: TreeNode, tone: 'corporate' | 'team', row: number): string {
  const { x, y } = position(tone === 'corporate' ? child : parent, row);
  const middle = y + NODE.height / 2;
  return tone === 'corporate' ? `M${x} ${middle}l-8 -5v10z` : `M${x + NODE.width} ${middle}l8 -5v10z`;
}

type Tone = 'corporate' | 'team' | 'none';

/** A line is part of the path when rights flow through it to the selected person. */
function lineTone(parent: Relation | undefined, child: Relation | undefined): Tone {
  if (parent === 'above' && (child === 'above' || child === 'self')) return 'corporate';
  if ((parent === 'self' || parent === 'below') && child === 'below') return 'team';
  return 'none';
}

const HEAD = { corporate: 'fill-corporate', team: 'fill-team' };
const LINE = { corporate: 'stroke-corporate', team: 'stroke-team', none: 'stroke-line-strong/60' };
const NODE_TONE: Record<Relation, string> = {
  self: 'border-ink bg-ink text-white',
  above: 'border-corporate bg-corporate-soft text-ink',
  below: 'border-team bg-team-soft text-ink',
  unrelated: 'border-line bg-surface text-ink hover:border-line-strong',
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
            'rounded-sm px-1.5 text-xs font-medium text-white tabular-nums',
            { self: 'bg-white/20', above: 'bg-corporate', below: 'bg-team', unrelated: 'bg-team' }[relation],
          )}
        >
          {count}
        </span>
      ) : null}
    </button>
  );
}

const BAR: Record<Tone, string> = {
  corporate: 'bg-corporate',
  team: 'bg-team',
  none: 'bg-line-strong/60',
};
const strongest = (tones: Tone[]): Tone => tones.find((tone) => tone !== 'none') ?? 'none';

/** The line from the person above to this one, with the arrowhead of the chart. Later siblings continue it. */
function Branch({
  tone,
  passing,
  first,
  last,
}: {
  tone: Tone;
  passing: Tone;
  first: boolean;
  last: boolean;
}) {
  const thickness = (value: Tone) => (value === 'none' ? 1 : 2);
  const above = strongest([tone, passing]);
  return (
    <span aria-hidden>
      <span className={cn('absolute -top-1.5 left-2 h-7', BAR[above])} style={{ width: thickness(above) }} />
      {last ? null : (
        <span
          className={cn('absolute top-5.5 bottom-0 left-2', BAR[passing])}
          style={{ width: thickness(passing) }}
        />
      )}
      <span className={cn('absolute top-5.5 left-2 w-4', BAR[tone])} style={{ height: thickness(tone) }} />
      {tone === 'corporate' ? (
        <svg viewBox="0 0 8 10" className="absolute top-4.5 left-4 h-2.5 w-2 fill-corporate">
          <path d="M8 5L0 0v10z" />
        </svg>
      ) : null}
      {first && above === 'team' ? (
        <svg viewBox="0 0 10 8" className="absolute -top-1.5 left-1 h-2 w-2.5 fill-team">
          <path d="M5 0L0 8h10z" />
        </svg>
      ) : null}
    </span>
  );
}

type OutlineProps = { nodes: TreeNode[]; parent?: TreeNode } & Omit<OrgChartProps, 'people'>;

function Outline({ nodes, parent, ...shared }: OutlineProps) {
  const { relations, granted, selectedId, onSelect } = shared;
  const tones = nodes.map(({ person }) =>
    parent ? lineTone(relations.get(parent.person.id), relations.get(person.id)) : 'none',
  );
  return (
    <ul className={cn('grid', parent ? 'pl-2' : 'gap-3')}>
      {nodes.map((node, index) => (
        <li key={node.person.id} className={cn('relative min-w-0', parent && 'pt-0 pb-1.5 pl-6 last:pb-0')}>
          {parent ? (
            <Branch
              tone={tones[index] ?? 'none'}
              passing={strongest(tones.slice(index + 1))}
              first={index === 0}
              last={index === nodes.length - 1}
            />
          ) : null}
          <NodeButton
            person={node.person}
            relation={relations.get(node.person.id) ?? 'unrelated'}
            count={granted.get(node.person.id)?.length ?? 0}
            selected={node.person.id === selectedId}
            onSelect={onSelect}
            className="relative h-11 w-full"
          />
          {node.children.length > 0 ? (
            <div className="pt-1.5">
              <Outline nodes={node.children} parent={node} {...shared} />
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** The first files that a person passes on, shown when the chart is small enough to leave room for them. */
function Files({ entries, style }: { entries: AccessEntry[]; style: React.CSSProperties }) {
  const named = entries.filter(({ title }) => title !== null).slice(0, SHOWN_FILES);
  const more = entries.length - named.length;
  return (
    <ul className="absolute grid grid-cols-1 gap-0.5 px-2 text-sm text-ink-soft" style={style}>
      {named.map(({ document_id: id, title, scope }) => {
        const Icon = SCOPE_ICON[scope];
        return (
          <li key={id} className="flex h-5 min-w-0 items-center gap-2">
            <Icon className={cn('size-3.5 shrink-0', SCOPE_TEXT[scope])} aria-hidden />
            <span className="truncate">{title}</span>
          </li>
        );
      })}
      {more > 0 ? <li className="h-5 pl-5.5 text-ink-faint">and {more} more</li> : null}
    </ul>
  );
}

/** The organisation as a chart, or as an indented outline on narrow screens. */
export function OrgChart({ people, ...shared }: OrgChartProps) {
  const { selectedId, relations, granted, onSelect } = shared;
  const tree = useMemo(() => layoutTree(people), [people]);
  const canvas = useRef<HTMLDivElement>(null);
  const withFiles = tree.rows <= FEW_ROWS;
  const row = withFiles ? ROW_WITH_FILES : ROW;
  const width = MARGIN * 2 + tree.depth * COLUMN + NODE.width;
  const height = MARGIN * 2 + (tree.rows - 1) * row + (withFiles ? ROW_WITH_FILES : NODE.height);

  useEffect(() => {
    const node = canvas.current?.querySelector(`[data-person="${selectedId}"]`);
    node?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [selectedId]);

  const lines = tree.nodes
    .flatMap((node) =>
      node.children.map((child) => {
        const tone = lineTone(relations.get(node.person.id), relations.get(child.person.id));
        return {
          id: child.person.id,
          path: connector(node, child, row),
          tone,
          head: tone === 'none' ? null : { path: arrowhead(node, child, tone, row), className: HEAD[tone] },
        };
      }),
    )
    // Highlighted lines are drawn last so they stay on top where lines share a segment.
    .sort((a, b) => Number(a.tone !== 'none') - Number(b.tone !== 'none'));

  return (
    <>
      <div className="p-4 md:hidden">
        <Outline nodes={tree.roots} {...shared} />
      </div>
      <div ref={canvas} className="flex h-full overflow-auto max-md:hidden">
        <div className="relative m-auto shrink-0" style={{ width, height }}>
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
            {lines.map(({ id, head }) =>
              head ? <path key={id} d={head.path} className={head.className} /> : null,
            )}
          </svg>
          {tree.nodes.map((node) => {
            const { x, y } = position(node, row);
            const entries = granted.get(node.person.id) ?? [];
            return (
              <Fragment key={node.person.id}>
                <NodeButton
                  person={node.person}
                  relation={relations.get(node.person.id) ?? 'unrelated'}
                  count={entries.length}
                  selected={node.person.id === selectedId}
                  onSelect={onSelect}
                  className="absolute"
                  style={{ left: x, top: y, width: NODE.width, height: NODE.height }}
                />
                {withFiles && entries.length > 0 ? (
                  <Files entries={entries} style={{ left: x, top: y + NODE.height + 8, width: NODE.width }} />
                ) : null}
              </Fragment>
            );
          })}
        </div>
      </div>
    </>
  );
}
