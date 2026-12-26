// A key waiting for the confirming second press: filled with its colour, its icon and "Press again".
import { icon, lines, SIZE, svgUri } from "./svg";

export function renderArmedKey(path: string, color: string, text: string): string {
    return svgUri([`<rect width="${SIZE}" height="${SIZE}" fill="${color}"/>`, icon(path, 44, 14, 56, "#111111"), ...lines(text, 98, 17, "#111111", 2, 700)]);
}
