// The matchup list from the match server (SPEC.md section 9):
// `GET /api/matchups` replies with a JSON array of matchup names.

export const MATCHUPS_URL = "/api/matchups";

// Resolves to the names, or to null when the server is not reachable or its
// reply is not a list of names. Never rejects, except when aborted.
export async function fetchMatchups(
  signal: AbortSignal,
): Promise<string[] | null> {
  try {
    const reply = await fetch(MATCHUPS_URL, { signal });
    if (!reply.ok) return null;
    const body: unknown = await reply.json();
    if (!Array.isArray(body)) return null;
    const names = body.filter(
      (name): name is string => typeof name === "string" && name !== "",
    );
    return names.length === body.length && names.length > 0 ? names : null;
  } catch (error) {
    if (signal.aborted) throw error;
    return null;
  }
}
