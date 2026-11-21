/** @aiPurpose Accessible controlled tabs with retained panels and optional bounded workspace sizing. */
import * as Primitive from '@radix-ui/react-tabs';
import type { ComponentProps } from 'react';
import { classes } from './controls.js';

export type TabsProps = ComponentProps<typeof Primitive.Root> & { fit?: 'content' | 'container' };
/** @aiPurpose Select a local reading side using Radix keyboard behavior.
 * @aiUsage Caller owns value/effects; fit=container allocates remaining height without remounting inactive panels. */
export function Tabs({ className, activationMode = 'manual', fit = 'content', ...props }: TabsProps) {
  return <Primitive.Root {...props} data-fit={fit} activationMode={activationMode} className={classes('hui-tabs', className)} />;
}
/** @aiPurpose Name and group tab choices.
 * @aiUsage Supply an accessible label and TabsTrigger children. */
export function TabsList({ className, ...props }: ComponentProps<typeof Primitive.List>) {
  return <Primitive.List {...props} className={classes('hui-tabs-list', className)} />;
}
/** @aiPurpose Select a local tab through pointer or Radix keyboard behavior.
 * @aiUsage Pair value with TabsContent; use icon plus concise text. */
export function TabsTrigger({ className, ...props }: ComponentProps<typeof Primitive.Trigger>) {
  return <Primitive.Trigger {...props} className={classes('hui-tabs-trigger', className)} />;
}
/** @aiPurpose Retain local reading panels through tab changes.
 * @aiUsage Pair value with TabsTrigger; hidden panels stay mounted and leave keyboard navigation. */
export function TabsContent({ className, ...props }: ComponentProps<typeof Primitive.Content>) {
  return <Primitive.Content {...props} forceMount className={classes('hui-tabs-content', className)} />;
}
