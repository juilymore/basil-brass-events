export type Party = { guestId: string; isVip: boolean; replyOrder: number; seats: number };

/**
 * Seat allocation. Pure and deterministic (ASSUMPTIONS A-02, config ALLOCATION_RULE).
 * VIP parties first, then others; each group by reply order, tie-break guest id.
 * A party is seated whole or waitlisted whole; later smaller parties may still fit.
 */
export function allocate(capacity: number, parties: Party[]): { attending: Party[]; waitlisted: Party[] } {
  const ordered = [...parties].sort((a, b) => {
    if (a.isVip !== b.isVip) return a.isVip ? -1 : 1;
    if (a.replyOrder !== b.replyOrder) return a.replyOrder - b.replyOrder;
    return a.guestId < b.guestId ? -1 : a.guestId > b.guestId ? 1 : 0;
  });
  let remaining = Math.max(0, Math.floor(capacity));
  const attending: Party[] = [];
  const waitlisted: Party[] = [];
  for (const p of ordered) {
    if (p.seats >= 1 && p.seats <= remaining) {
      attending.push(p);
      remaining -= p.seats;
    } else {
      waitlisted.push(p);
    }
  }
  return { attending, waitlisted };
}
