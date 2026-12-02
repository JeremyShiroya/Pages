// Types for series roster reconciliation (server/utils/seriesRosterResolver.ts).

export type SeriesTotalStatus =
  | 'VERIFIED'
  | 'PROBABLE'
  | 'UNKNOWN'
  | 'ONGOING'
  | 'CONFLICT';

export type EntryType =
  | 'MAIN'
  | 'NOVELLA'
  | 'SHORT_STORY'
  | 'COMPANION'
  | 'PREQUEL'
  | 'SEQUEL'
  | 'SIDE_STORY'
  | 'OMNIBUS'
  | 'BOX_SET'
  | 'COLLECTION'
  | 'UPCOMING'
  | 'UNKNOWN';

export interface StructuredOrdinal {
  major: number;       // e.g. 1
  minor?: number;      // e.g. 5 for 1.5
  raw: string;         // "1.5"
}

export interface SeriesRosterEntry {
  workId: string;
  title: string;
  ordinal: StructuredOrdinal;
  entryType: EntryType;
  confidence: number;
}
