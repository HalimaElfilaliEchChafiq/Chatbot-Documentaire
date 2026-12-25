import { describe, expect, it } from 'vitest';

import { layoutTree, relationsTo } from '~/lib/org-tree';

import { person } from './helpers';

const people = [
  person('head', null),
  person('lead', 'head'),
  person('ada', 'lead'),
  person('bob', 'lead'),
  person('other', 'head'),
];

describe('layoutTree', () => {
  it('gives every leaf its own row and centres managers', () => {
    const { nodes, rows, depth } = layoutTree(people);
    const row = (id: string) => nodes.find((node) => node.person.id === id)?.row;
    expect([row('ada'), row('bob'), row('other')]).toEqual([0, 1, 2]);
    expect(row('lead')).toBe(0.5);
    expect(row('head')).toBe(1.25);
    expect({ rows, depth }).toEqual({ rows: 3, depth: 2 });
  });

  it('starts a separate tree for someone whose manager is not visible', () => {
    expect(layoutTree([person('ada', 'hidden')]).roots).toHaveLength(1);
  });
});

describe('relationsTo', () => {
  it('separates the line above, the people below and everyone else', () => {
    const relations = Object.fromEntries(relationsTo('lead', people));
    expect(relations).toEqual({
      head: 'above',
      lead: 'self',
      ada: 'below',
      bob: 'below',
      other: 'unrelated',
    });
  });
});
