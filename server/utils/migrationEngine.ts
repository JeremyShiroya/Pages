// User-override firewall for series repair (composables/useSeriesRepair.js):
// a series field the reader set by hand is never changed automatically.

export interface ProductionBookRecord {
  id: string;
  title: string;
  author?: string;
  series?: string | null;
  seriesInstallment?: number | string | null;
  seriesTotal?: number | string | null;
  seriesChecked?: boolean;
  userDefined?: {
    series?: boolean;
    seriesInstallment?: boolean;
    seriesTotal?: boolean;
  };
  updatedAt?: number;
}

/**
 * Checks if a book record has user-defined overrides protecting it at the persistence boundary.
 */
export function isUserOverrideProtected(book: ProductionBookRecord): boolean {
  if (!book.userDefined) return false;
  return Boolean(
    book.userDefined.series ||
    book.userDefined.seriesInstallment ||
    book.userDefined.seriesTotal
  );
}
