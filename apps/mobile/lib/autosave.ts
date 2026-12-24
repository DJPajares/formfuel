/**
 * How a send went. `incomplete`: something is missing, such as a title, so it wasn't sent.
 * `refused`: the server won't have it, so trying again doesn't help.
 * `closed`: it can't be changed anymore, so what is left unsaved doesn't matter.
 */
export type SaveResult = "saved" | "incomplete" | "failed" | "refused" | "closed";
/** After a failed save it stays `failed` (or the like) until one gets through. */
export type SaveState = "saved" | "saving" | "incomplete" | "failed" | "refused";
type Snapshot<T> = {
  value: T;
  state: SaveState;
  /** Goes up when a newer copy from the server took the value's place. */
  version: number;
};

/** A value that saves itself a moment after each change, one save at a time, newest last. */
export class Autosave<T> {
  private snapshot: Snapshot<T>;
  /** What the server has. */
  private stored: T;
  /** When it last changed or was saved, on `performance.now()`'s clock. */
  private touched = performance.now();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running: Promise<boolean> | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(
    value: T,
    private readonly send: (value: T) => Promise<SaveResult>,
    private readonly delay = 600,
  ) {
    this.snapshot = { value, state: "saved", version: 0 };
    this.stored = value;
  }

  readonly read = () => this.snapshot;

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly change = (updater: (value: T) => T) => {
    this.touched = performance.now();
    this.show({ value: updater(this.snapshot.value), state: this.pending() });
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), this.delay);
  };

  /** Saves what is left to save, now. Resolves true once the server has it all. */
  readonly flush = (): Promise<boolean> => {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.running ??= this.run().finally(() => {
      this.running = null;
    });
    return this.running;
  };

  /** Tries again because the person asked to, so it shows. */
  readonly retry = () => {
    if (this.snapshot.value !== this.stored) this.show({ state: "saving" });
    return this.flush();
  };

  /** Gives up what isn't saved yet. */
  readonly discard = () => {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.stored = this.snapshot.value;
    this.show({ state: "saved" });
  };

  /**
   * Takes a copy the server gave, asked for at `askedAt`, unless something changed here since then
   * or is still to be saved.
   */
  readonly adopt = (value: T, askedAt: number) => {
    if (this.running || this.snapshot.value !== this.stored || askedAt <= this.touched) return;
    this.stored = value;
    this.show({ value, version: this.snapshot.version + 1 });
  };

  private pending(): SaveState {
    return this.snapshot.state === "saved" ? "saving" : this.snapshot.state;
  }

  private async run(): Promise<boolean> {
    while (this.snapshot.value !== this.stored) {
      const { value } = this.snapshot;
      this.show({ state: this.pending() });
      const result = await this.send(value).catch(() => "failed" as const);
      this.touched = performance.now();
      if (this.snapshot.value === this.stored) break; // Discarded meanwhile.
      if (result === "saved") this.stored = value;
      else if (result === "closed") this.stored = this.snapshot.value;
      else if (this.snapshot.value === value) {
        this.show({ state: result });
        return false;
      }
      // Changed while it was sent: the newer value goes next.
    }
    this.show({ state: "saved" });
    return true;
  }

  private show(next: Partial<Snapshot<T>>) {
    this.snapshot = { ...this.snapshot, ...next };
    for (const listener of this.listeners) listener();
  }
}
