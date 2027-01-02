import { z } from 'zod';
import { TYPE_KEYS } from './content-types';

const typeEnum = z.enum(TYPE_KEYS);

export const linkTargetSchema = z.discriminatedUnion('to', [
  z.strictObject({ to: z.literal('site-index') }),
  z.strictObject({ to: z.literal('site-about') }),
  z.strictObject({ to: z.literal('site-clubs') }),
  z.strictObject({ to: z.literal('club-index'), club: z.string().optional() }),
  z.strictObject({ to: z.literal('club-about'), club: z.string().optional() }),
  z.strictObject({ to: z.literal('type-list'), type: typeEnum, club: z.string().optional() }),
  z.strictObject({
    to: z.literal('entry'),
    type: typeEnum,
    id: z.string().min(1),
    club: z.string().optional(),
  }),
  z.strictObject({ to: z.literal('external'), href: z.string().min(1) }),
]);

export type LinkTarget = z.infer<typeof linkTargetSchema>;

export const navItemSchema = z.strictObject({
  label: z.string().min(1),
  to: linkTargetSchema,
});

export type NavItem = z.infer<typeof navItemSchema>;

export interface LinkResolverPort {
  resolve(target: LinkTarget, currentClub?: string): string;
  resolveNav(target: LinkTarget, currentClub?: string): string | undefined;
}
