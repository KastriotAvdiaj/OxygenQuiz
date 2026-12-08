import { Meta, StoryObj } from '@storybook/react';

import { Check, LogOut, Trash2 } from 'lucide-react';

import { LiftedButton } from '@/common/LiftedButton';
import { Button } from '@/components/ui/button';

import { ConfirmationDialog } from './confirmation-dialog';

const meta: Meta<typeof ConfirmationDialog> = {
  component: ConfirmationDialog,
};

export default meta;

type Story = StoryObj<typeof ConfirmationDialog>;

/**
 * The confirm button every caller passes: `size="sm"` like the dialog's own Cancel (smaller than
 * a page's buttons, still 36px to tap on a phone), an icon for what it does, and red with a
 * `red-700` lift when it destroys something.
 */
export const Danger: Story = {
  args: {
    icon: 'danger',
    title: 'Confirmation',
    body: 'Hello World',
    confirmButton: (
      <LiftedButton size="sm" className="flex items-center gap-2 bg-red-600 text-white" liftColor="red-700">
        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        Delete
      </LiftedButton>
    ),
    triggerButton: <Button>Open</Button>,
  },
};

export const Info: Story = {
  args: {
    icon: 'info',
    title: 'Confirmation',
    body: 'Hello World',
    confirmButton: (
      <LiftedButton size="sm" className="flex items-center gap-2">
        <Check className="h-3.5 w-3.5" aria-hidden="true" />
        Confirm
      </LiftedButton>
    ),
    triggerButton: <Button>Open</Button>,
  },
};

/**
 * No `icon` — the default. Omitting it used to fall back to the red `danger` glyph, which put a
 * warning on dialogs asking something entirely routine. An alert that appears everywhere stops
 * reading as an alert, so the icon is now opt-in.
 */
export const NoIcon: Story = {
  args: {
    title: 'Leave this quiz?',
    body: 'Your progress is saved. You can pick up where you left off.',
    cancelButtonText: 'Keep playing',
    confirmButton: (
      <LiftedButton size="sm" className="flex items-center gap-2 bg-red-600 text-white" liftColor="red-700">
        <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
        Leave quiz
      </LiftedButton>
    ),
    triggerButton: <Button>Open</Button>,
  },
};
