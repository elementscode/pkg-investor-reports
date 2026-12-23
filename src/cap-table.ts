import { CapTable, CapTableClass, CapTableHolder, Holder, Holding, OwnHolding, ShareClass } from "./models";

/*
 * The cap table is computed from the stored classes, holders and holdings
 * each time it is read. No percentage is stored.
 */

/* A part of a whole as a fraction, or 0 when the whole is 0. */
function fraction(part: number, whole: number): number {
  return whole === 0 ? 0 : part / whole;
}

/**
 * The cap table of a set of classes, holders and holdings. The classes
 * keep the order they are given in. The holders are ordered by their
 * shares, the largest first, then by name. A holder with no holding is
 * left out. Each percentage is fully diluted: the shares as a fraction of
 * every share of every class.
 */
export function capTableOf(classes: ShareClass[], holders: Holder[], holdings: Holding[]): CapTable {
  const classIndex = new Map(classes.map((each, index) => [each.id, index]));
  const sharesByHolder = new Map<string, number[]>();
  const sharesByClass = classes.map(() => 0);
  let totalShares = 0;

  for (const holding of holdings) {
    const index = classIndex.get(holding.shareClassId);

    if (index === undefined) {
      continue;
    }

    const row = sharesByHolder.get(holding.holderId) ?? classes.map(() => 0);

    row[index] += holding.shares;
    sharesByHolder.set(holding.holderId, row);
    sharesByClass[index] += holding.shares;
    totalShares += holding.shares;
  }

  const tableClasses: CapTableClass[] = classes.map((each, index) => {
    return {
      id: each.id,
      name: each.name,
      kind: each.kind,
      shares: sharesByClass[index],
      percent: fraction(sharesByClass[index], totalShares),
    };
  });

  const tableHolders: CapTableHolder[] = [];

  for (const holder of holders) {
    const row = sharesByHolder.get(holder.id);

    if (!row) {
      continue;
    }

    const shares = row.reduce((total, each) => total + each, 0);

    tableHolders.push({
      id: holder.id,
      name: holder.name,
      kind: holder.kind,
      userId: holder.userId,
      sharesByClass: row,
      shares,
      percent: fraction(shares, totalShares),
    });
  }

  tableHolders.sort((a, b) => b.shares - a.shares || a.name.localeCompare(b.name));

  return { classes: tableClasses, holders: tableHolders, totalShares };
}

/**
 * What the holder linked to a user holds in a cap table, one row for each
 * class they hold shares of. Empty when no holder is linked to the user.
 */
export function ownHoldingsOf(capTable: CapTable, userId: string | null): OwnHolding[] {
  if (userId === null || userId === "") {
    return [];
  }

  const holder = capTable.holders.find((each) => each.userId === userId);

  if (!holder) {
    return [];
  }

  const rows: OwnHolding[] = [];

  capTable.classes.forEach((each, index) => {
    const shares = holder.sharesByClass[index] ?? 0;

    if (shares > 0) {
      rows.push({
        holder: holder.name,
        className: each.name,
        shares,
        percent: fraction(shares, capTable.totalShares),
      });
    }
  });

  return rows;
}

/** A cap table with no holder's user id, as a page sends it to a browser. */
export function withoutUserIds(capTable: CapTable): CapTable {
  return {
    ...capTable,
    holders: capTable.holders.map((holder) => ({ ...holder, userId: null })),
  };
}
