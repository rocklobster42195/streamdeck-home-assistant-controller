// Tells apart how a key or a pushed dial is used: a press, a double press or a long press. Waiting
// for a possible second press delays the single one a little; without `double` it counts on release.
import { LONG_PRESS_MS } from "@rocklobster42195/streamdeck-kit";

export type Gesture = "press" | "double_press" | "long_press";

/** How soon after the first press the second one has to begin. */
export const DOUBLE_PRESS_MS = 300;

export class Gestures {
    private held: ReturnType<typeof setTimeout> | undefined;
    private waiting: ReturnType<typeof setTimeout> | undefined;
    /** The press going on is the second of two. */
    private second = false;

    constructor(private readonly emit: (g: Gesture) => void) {}

    down(): void {
        clearTimeout(this.held);
        this.second = this.waiting !== undefined;
        clearTimeout(this.waiting);
        this.waiting = undefined;
        this.held = setTimeout(() => {
            this.held = undefined;
            // Short, then held: two gestures of their own
            if (this.second) this.emit("press");
            this.emit("long_press");
        }, LONG_PRESS_MS);
    }

    up(double: boolean): void {
        if (this.held === undefined) return;
        clearTimeout(this.held);
        this.held = undefined;
        if (this.second) return this.emit("double_press");
        if (!double) return this.emit("press");
        this.waiting = setTimeout(() => {
            this.waiting = undefined;
            this.emit("press");
        }, DOUBLE_PRESS_MS);
    }

    /** The push turned into something else (the dial was turned while held), or the key is gone. */
    cancel(): void {
        clearTimeout(this.held);
        clearTimeout(this.waiting);
        this.held = this.waiting = undefined;
    }
}
