import next from 'eslint-config-next/core-web-vitals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['.next/**', 'storybook-static/**', 'lib/api/schema.d.ts', 'next-env.d.ts'] },
  ...next,
  ...tseslint.configs.strict,
  {
    rules: {
      'no-console': 'error',
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: ['@radix-ui/react-icons', 'react-icons*'], message: 'Use lucide-react.' }] },
      ],
    },
  },
);
