/** Injectable clock. All time-based code must call now(), never new Date(). */
export type Clock = () => Date;

let override: Clock | null = null;

export function now(): Date {
  return override ? override() : new Date();
}

/** Test/dev-only. Not reachable from the production UI. */
export function setClock(c: Clock | null) {
  override = c;
}
