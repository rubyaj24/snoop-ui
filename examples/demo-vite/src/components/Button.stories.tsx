import type { ComponentProps, ReactElement } from 'react';
import { Button } from './Button';

// The demo has no Storybook dependency, so these types stand in for
// `Meta` and `StoryObj`. Snoop reads this file as text and renders the
// stories with literal args itself.
type ButtonProps = ComponentProps<typeof Button>;

interface Meta {
  title: string;
  component: typeof Button;
  args?: Partial<ButtonProps>;
}

interface Story {
  name?: string;
  args?: Partial<ButtonProps>;
  render?: (args: ButtonProps) => ReactElement;
}

const meta = {
  title: 'Components/Button',
  component: Button,
  args: { children: 'Post' },
} satisfies Meta;

export default meta;

export const Primary: Story = { args: { variant: 'primary' } };

export const Secondary: Story = { args: { variant: 'secondary' } };

export const Ghost: Story = { args: { variant: 'ghost' } };

// A custom render function: Snoop lists this story but needs Storybook to run it.
export const WithIcon: Story = {
  render: (args) => (
    <Button {...args}>
      <span aria-hidden="true">+ </span>
      New post
    </Button>
  ),
};
