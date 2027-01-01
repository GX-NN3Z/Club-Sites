import type { Assert, Compatible } from '../src/schemas/contract-check';

// Exact contract/implementation shape passes.
export type Exact = Assert<
  Compatible<{ text: string; variant?: 'default' | 'accent' }, { text: string; variant?: 'default' | 'accent' }>
>;

export type NarrowedOptional = Assert<
  // @ts-expect-error narrowing an optional prop's accepted values must fail
  Compatible<{ text: string; variant?: 'default' }, { text: string; variant?: 'default' | 'accent' }>
>;

export type ExtraRequired = Assert<
  // @ts-expect-error an extra required implementation prop must fail
  Compatible<{ text: string; tone: string }, { text: string }>
>;

export type MissingRequired = Assert<
  // @ts-expect-error a missing required contract prop must fail
  Compatible<{ text: string }, { text: string; title: string }>
>;

export type RequiredWhereOptional = Assert<
  // @ts-expect-error a required implementation prop where the contract has it optional must fail
  Compatible<{ text: string; variant: 'default' }, { text: string; variant?: 'default' }>
>;
