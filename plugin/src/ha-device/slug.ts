// Names as parts of topics and entity ids: "Tür Büro" → "tuer_buero". Also used by the settings panel.
const LETTERS: Record<string, string> = { ä: "ae", ö: "oe", ü: "ue", ß: "ss" };

export function slug(name: string): string {
    const clean = name
        .trim()
        .toLowerCase()
        .replace(/[äöüß]/g, (c) => LETTERS[c])
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "");
    if (clean || !name.trim()) return clean;
    // No Latin letters or digits at all: a stable stand-in
    let h = 5381;
    for (const c of name.trim()) h = ((h * 33) ^ c.codePointAt(0)!) >>> 0;
    return `key_${h.toString(16)}`;
}
