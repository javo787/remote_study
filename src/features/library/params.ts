/** `searchParams` of the library pages. A repeated parameter arrives as an array and is ignored. */
export type SearchParams = Record<string, string | string[] | undefined>;

export const textParam = (value: string | string[] | undefined): string | undefined => (typeof value === "string" && value ? value.slice(0, 120) : undefined);
