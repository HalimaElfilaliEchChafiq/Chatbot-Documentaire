import type { Person } from './api/client';

export type TreeNode = { person: Person; depth: number; row: number; children: TreeNode[] };

/**
 * Lays the organisation out from left to right. Every leaf takes one row and a manager sits in the middle of the
 * people below. Rows are whole or half steps, so lines never cross.
 */
export function layoutTree(people: Person[]): {
  roots: TreeNode[];
  nodes: TreeNode[];
  rows: number;
  depth: number;
} {
  const known = new Set(people.map((person) => person.id));
  const reports = new Map<string | null, Person[]>();
  for (const person of people) {
    // Someone whose manager is not visible to the reader starts their own tree.
    const parent = person.manager_id && known.has(person.manager_id) ? person.manager_id : null;
    reports.set(parent, [...(reports.get(parent) ?? []), person]);
  }
  const nodes: TreeNode[] = [];
  let nextRow = 0;
  const place = (person: Person, depth: number): TreeNode => {
    const node: TreeNode = { person, depth, row: 0, children: [] };
    nodes.push(node);
    node.children = (reports.get(person.id) ?? []).map((report) => place(report, depth + 1));
    const [first, last] = [node.children[0], node.children.at(-1)];
    node.row = first && last ? (first.row + last.row) / 2 : nextRow++;
    return node;
  };
  const roots = (reports.get(null) ?? []).map((person) => place(person, 0));
  return { roots, nodes, rows: nextRow, depth: Math.max(0, ...nodes.map((node) => node.depth)) };
}

export type Relation = 'self' | 'above' | 'below' | 'unrelated';

/** How each person stands to the selected one. Rights only ever travel along these two directions. */
export function relationsTo(selectedId: string, people: Person[]): Map<string, Relation> {
  const byId = new Map(people.map((person) => [person.id, person]));
  const chain = (start: string) => {
    const ids: string[] = [];
    let current = byId.get(start)?.manager_id;
    while (current && !ids.includes(current)) {
      ids.push(current);
      current = byId.get(current)?.manager_id;
    }
    return ids;
  };
  const above = new Set(chain(selectedId));
  return new Map(
    people.map(({ id }) => {
      if (id === selectedId) return [id, 'self'];
      if (above.has(id)) return [id, 'above'];
      return [id, chain(id).includes(selectedId) ? 'below' : 'unrelated'];
    }),
  );
}
