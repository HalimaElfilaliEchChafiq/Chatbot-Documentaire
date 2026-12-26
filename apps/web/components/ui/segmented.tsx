import type { LucideIcon } from 'lucide-react';
import { ToggleGroup } from 'radix-ui';

import { cn } from '~/lib/cn';

export type SegmentOption<Value extends string> = {
  value: Value;
  label: string;
  count?: number;
  icon?: LucideIcon;
  iconClass?: string;
};

type SegmentedProps<Value extends string> = {
  label: string;
  value: Value;
  options: SegmentOption<Value>[];
  onChange: (value: Value) => void;
};

/** One choice out of a few, shown side by side. */
export function Segmented<Value extends string>({ label, value, options, onChange }: SegmentedProps<Value>) {
  return (
    <ToggleGroup.Root
      type="single"
      aria-label={label}
      value={value}
      onValueChange={(next) => next && onChange(next as Value)}
      className="flex h-9 shrink-0 items-center rounded-md border border-line-strong bg-surface p-0.5 max-md:h-11"
    >
      {options.map((option) => (
        <ToggleGroup.Item
          key={option.value}
          value={option.value}
          className="group flex h-full items-center gap-1.5 rounded-sm px-2.5 text-sm font-medium text-ink-soft transition-colors hover:text-ink data-[state=on]:bg-ink data-[state=on]:text-white max-md:px-2"
        >
          {option.icon ? (
            <option.icon
              className={cn('size-3.5 group-data-[state=on]:text-white', option.iconClass)}
              aria-hidden
            />
          ) : null}
          {option.label}
          {option.count === undefined ? null : (
            <span className="font-mono text-xs opacity-80 max-md:hidden">{option.count}</span>
          )}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}
