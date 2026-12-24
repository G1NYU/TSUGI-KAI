/** The bridge owns one approved lease at a time. Foreground operations should
 * wait for a cover already in flight, not every thumbnail queued before it. */
export class NovelRequestQueue {
  #running = false;
  #foreground: Array<() => Promise<void>> = [];
  #artwork: Array<() => Promise<void>> = [];

  run<T>(task: () => Promise<T>, artwork = false): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      (artwork ? this.#artwork : this.#foreground).push(async () => {
        try { resolve(await task()); }
        catch (error) { reject(error); }
      });
      this.#advance();
    });
  }

  #advance() {
    if (this.#running) return;
    const task = this.#foreground.shift() ?? this.#artwork.shift();
    if (!task) return;
    this.#running = true;
    void task().finally(() => { this.#running = false; this.#advance(); });
  }
}
