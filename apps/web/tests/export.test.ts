import { expect, it } from 'vitest';

import { toCsv } from '~/lib/export';

it('writes cells that a spreadsheet can neither split nor run', () => {
  expect(
    toCsv([
      ['a, b', 'say "hi"'],
      ['=SUM(A1)', '-1'],
    ]),
  ).toBe('"a, b","say ""hi"""\r\n"\'=SUM(A1)","\'-1"');
});
