/**
 * Byline rules shared by the club templates and detail partials.
 *
 * Detail pages show authors first, then the hosts of an activity (labelled
 * 主持), and finally fall back to the club name. List summaries carry no hosts,
 * so they show authors when present and the club name otherwise.
 */
export type EntryCredit = {
  /** Prefix label such as 作者 or 主持; omitted when the club name is the fallback. */
  label?: string;
  names: string[];
};

function cleanNames(values: string[] | undefined): string[] | undefined {
  const cleaned = values?.map((value) => value.trim()).filter((value) => value.length > 0);
  return cleaned && cleaned.length > 0 ? cleaned : undefined;
}

export function entryCredit(input: {
  authors?: string[];
  hosts?: string[];
  clubName: string;
}): EntryCredit {
  const authors = cleanNames(input.authors);
  if (authors) return { label: '作者', names: authors };
  const hosts = cleanNames(input.hosts);
  if (hosts) return { label: '主持', names: hosts };
  return { names: [input.clubName] };
}

export function summaryCredit(input: { authors?: string[]; clubName: string }): EntryCredit {
  const authors = cleanNames(input.authors);
  if (authors) return { label: '作者', names: authors };
  return { names: [input.clubName] };
}
