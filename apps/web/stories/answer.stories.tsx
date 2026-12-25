import type { Meta, StoryObj } from '@storybook/react-vite';

import { TurnView } from '~/components/ask/turn';
import type { Turn } from '~/lib/hooks/use-chat';
import { citation } from '~/tests/helpers';

const answered: Turn = {
  key: 'turn',
  question: 'What is the torque limit of joint J3, and when must it be tested?',
  text: 'The torque limit of joint **J3** is 95 Nm [1]. Test it after every collision and at least every 90 days [2].',
  stage: null,
  outcome: 'answered',
  citations: [
    citation(1, { title: 'Servo Tuning Runbook', scope: 'corporate' }),
    citation(2, {
      title: 'Motion Control weekly meeting',
      scope: 'team',
      media_type: 'audio/mpeg',
      t_start: 74,
    }),
  ],
  timings: { total_s: 2.4 },
  error: null,
};

const meta: Meta<typeof TurnView> = {
  title: 'Answer',
  component: TurnView,
  args: { turn: answered, active: 1, onOpen: () => undefined, onAskAgain: () => undefined },
};
export default meta;
type Story = StoryObj<typeof TurnView>;

export const Answered: Story = {};
export const Searching: Story = {
  args: {
    turn: { ...answered, text: '', stage: 'Searching your documents', outcome: null, citations: [] },
    active: null,
  },
};
export const Streaming: Story = {
  args: {
    turn: {
      ...answered,
      text: 'The torque limit of joint',
      stage: 'Reading 6 passages',
      outcome: null,
      citations: [],
    },
    active: null,
  },
};
export const Refused: Story = {
  args: {
    turn: {
      ...answered,
      text: 'I could not find this in the documents you have access to.',
      outcome: 'refused',
      citations: [],
    },
    active: null,
  },
};
export const Failed: Story = {
  args: {
    turn: {
      ...answered,
      text: '',
      outcome: 'failed',
      citations: [],
      error: 'The connection was lost. Ask again.',
    },
    active: null,
  },
};
