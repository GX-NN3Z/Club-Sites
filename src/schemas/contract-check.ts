export type Assert<T extends true> = T;

/**
 * Both directions are intentional:
 * - Impl extends Contract rejects missing or widened/incompatible props.
 * - Contract extends Impl rejects narrowed props and extra required props.
 * Optional props may be omitted by an implementation only when the contract
 * also makes them optional; an implementation cannot require more than the
 * contract promises.
 */
export type Compatible<Impl, Contract> = Impl extends Contract
  ? Contract extends Impl
    ? true
    : false
  : false;
