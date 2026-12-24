/**
 * How a send went. `incomplete`: something is missing, such as a title, so it wasn't sent.
 * `closed`: it can't be changed anymore, so what is left unsaved doesn't matter.
 */
export type SaveResult = "saved" | "incomplete" | "failed" | "closed";
export type SaveState = "saved" | "saving" | "incomplete" | "failed";

/** A value that saves itself a moment after each change, one save at a time, newest last. */
export class Autosave<T> {
  private snapshot: { value: T; state: SaveState };
  /** What the server has. */
  private stored: T;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running: Promise<boolean> | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(
    value: T,
    private readonly send: (value: T) => Promise<SaveResult>,
    private readonly delay = 600,
  ) {
    this.snapshot = { value, state: "saved" };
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
    this.show({ value: updater(this.snapshot.value), state: "saving" });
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

  private async run(): Promise<boolean> {
    while (this.snapshot.value !== this.stored) {
      const { value } = this.snapshot;
      this.show({ value, state: "saving" });
      const result = await this.send(value).catch(() => "failed" as const);
      if (result === "saved") this.stored = value;
      else if (result === "closed") this.stored = this.snapshot.value;
      else if (this.snapshot.value === value) {
        this.show({ value, state: result });
        return false;
      }
      // Changed while it was sent: the newer value goes next.
    }
    this.show({ value: this.snapshot.value, state: "saved" });
    return true;
  }

  private show(next: { value: T; state: SaveState }) {
    this.snapshot = next;
    for (const listener of this.listeners) listener();
  }
}
