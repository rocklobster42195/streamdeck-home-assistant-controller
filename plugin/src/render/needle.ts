// The gauge of a dial glides to a value that comes from outside (another switch, an automation)
// instead of jumping. While the user turns it follows at once. Only the drawing: the number beside
// it is always the real one.
import { AnimatedValue } from "@rocklobster42195/streamdeck-kit";

const GLIDE_MS = 250;

export type Move = {
    /** What the value belongs to (entity, range): another one starts without gliding. */
    of: string;
    /** At once: the user is turning, or animations are off. */
    jump?: boolean;
    /** The value moves steadily by itself: glide to it once, then stay on it. */
    follow?: boolean;
    /** The gauge's range (max − min), to tell when it is close enough. */
    span: number;
};

export class Needle {
    private current?: { of: string; value: AnimatedValue; following: boolean };

    constructor(private readonly now: () => number = Date.now) {}

    /** Where to draw the value now. */
    at(target: number | undefined, m: Move): number | undefined {
        if (target === undefined) {
            this.current = undefined;
            return undefined;
        }
        const c = this.current;
        if (!c || c.of !== m.of) {
            this.current = { of: m.of, value: new AnimatedValue(target, GLIDE_MS, this.now), following: !!m.follow };
            return target;
        }
        const caughtUp = m.follow && c.following && Math.abs(c.value.value() - target) < m.span / 100;
        if (m.jump || caughtUp) c.value.reset(target);
        else c.value.set(target);
        c.following = !!m.follow;
        return c.value.value();
    }

    get moving(): boolean {
        return !!this.current?.value.animating;
    }

    forget(): void {
        this.current = undefined;
    }
}
