// "Ask first" on a key: the first press arms it for 3 s, and only a second press within that time acts.

const ARM_MS = 3000;

export class Armed {
    private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();

    /** `redraw(id)` is called when a key's 3 s run out. */
    constructor(private readonly redraw: (id: string) => void) {}

    has(id: string): boolean {
        return this.timers.has(id);
    }

    /** A press: true when it is the confirming one (the key is disarmed), false when it armed the key. */
    confirm(id: string): boolean {
        if (this.timers.has(id)) {
            this.forget(id);
            return true;
        }
        this.arm(id);
        return false;
    }

    /** Wait for the confirming press, 3 s from now (again). */
    arm(id: string): void {
        this.forget(id);
        this.timers.set(
            id,
            setTimeout(() => {
                this.timers.delete(id);
                this.redraw(id);
            }, ARM_MS),
        );
    }

    forget(id: string): void {
        clearTimeout(this.timers.get(id));
        this.timers.delete(id);
    }
}
