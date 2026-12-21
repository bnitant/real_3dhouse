/** A shuffled pass contains each song once, including across close/reopen. */
export class ListeningQueue {
  private order: number[];
  private cursor = 0;
  private previousPass: number[] | null = null;
  private followingPass: number[] | null = null;
  shuffled = true;

  constructor(private readonly count: number, initial = 0, private readonly random = Math.random) {
    const first = Math.max(0, Math.min(this.count - 1, initial));
    this.order = this.shuffledOrder(first);
    this.cursor = 0;
  }

  private shuffledOrder(first: number) {
    return [first, ...this.mix(this.natural().filter((n) => n !== first))];
  }

  private natural() { return Array.from({ length: this.count }, (_, i) => i); }
  private mix(values: number[]) {
    for (let i = values.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [values[i], values[j]] = [values[j], values[i]];
    }
    return values;
  }
  get current() { return this.order[this.cursor]; }

  select(i: number) {
    this.order = this.shuffled ? [i, ...this.mix(this.natural().filter((n) => n !== i))] : this.natural();
    this.cursor = this.order.indexOf(i);
    this.previousPass = this.followingPass = null;
    return this.current;
  }

  toggleShuffle() {
    const selected = this.current;
    this.shuffled = !this.shuffled;
    this.select(selected);
    return this.shuffled;
  }

  step(direction: 1 | -1) {
    if (direction === 1 && this.cursor === this.count - 1) {
      const last = this.current;
      this.previousPass = this.order;
      this.order = this.followingPass ?? (this.shuffled ? this.mix(this.natural()) : this.natural());
      if (!this.followingPass && this.shuffled && this.count > 1 && this.order[0] === last) {
        [this.order[0], this.order[1]] = [this.order[1], this.order[0]];
      }
      this.followingPass = null;
      this.cursor = 0;
    } else if (direction === -1 && this.cursor === 0) {
      this.followingPass = this.order;
      this.order = this.previousPass ?? [...this.order];
      this.previousPass = null;
      this.cursor = this.count - 1;
    } else {
      this.cursor += direction;
    }
    return this.current;
  }
}