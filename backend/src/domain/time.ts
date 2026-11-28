/** SQLite-friendly UTC timestamp: "YYYY-MM-DD HH:MM:SS". */
export const nowSql = (d: Date = new Date()): string => d.toISOString().replace('T', ' ').slice(0, 19);

export const addDays = (from: Date, days: number): string => nowSql(new Date(from.getTime() + days * 86_400_000));
