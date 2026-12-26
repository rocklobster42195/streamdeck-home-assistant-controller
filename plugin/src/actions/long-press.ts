// A key's long press: tells it from a short one. Keys without a long action act when they are
// pressed; with one, a short press can only act on release, and the long action runs while the key is
// still held.

export const LONG_PRESS_MS = 500;

export class LongPress {
    private readonly held = new Map<string, ReturnType<typeof setTimeout>>();

    /** The key goes down: `long` runs if it is still held after LONG_PRESS_MS. */
    down(id: string, long: () => void): void {
        this.forget(id);
        this.held.set(
            id,
            setTimeout(() => {
                this.held.delete(id);
                long();
            }, LONG_PRESS_MS),
        );
    }

    /** The key goes up: true when that was a short press waiting to act. */
    up(id: string): boolean {
        const waiting = this.held.has(id);
        this.forget(id);
        return waiting;
    }

    forget(id: string): void {
        clearTimeout(this.held.get(id));
        this.held.delete(id);
    }
}
