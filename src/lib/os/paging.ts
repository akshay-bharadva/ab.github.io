// Supabase answers at most `max_rows` rows per request (1000 by default) and
// drops the rest without an error. These helpers page through instead.

export const PAGE = 1000;

export type Page = { data: unknown[] | null; error: { code?: string; message: string } | null; count: number | null };
export type Pageable = { range(from: number, to: number): PromiseLike<Page> };

/**
 * Every row a query matches, using the exact count to know when it has them
 * all (or a short page, if the server sent no count). The query must have a
 * stable order: end it with the primary key. `raise` turns an error into a throw.
 */
export async function every<T>(query: () => Pageable, raise: (e: Page["error"]) => void, page = PAGE): Promise<T[]> {
  const out: T[] = [];
  for (;;) {
    const { data, error, count } = await query().range(out.length, out.length + page - 1);
    raise(error);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length === 0 || (count !== null ? out.length >= count : rows.length < page)) return out;
  }
}
