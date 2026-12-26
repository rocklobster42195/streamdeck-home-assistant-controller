/** Whether one of the listed settings ("ha:secondAttribute,mqtt:secondTopic") of the key's source is filled in. */
export function anyFilled(list: string, settings: Record<string, unknown>): boolean {
    const source = settings.source === "ha" ? "ha" : "mqtt";
    return list.split(",").some((entry) => {
        const [of, key] = entry.trim().split(":");
        const v = settings[key];
        return of === source && typeof v === "string" && v.trim() !== "";
    });
}
