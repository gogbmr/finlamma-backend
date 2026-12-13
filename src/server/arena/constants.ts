// Owner decision: every Arena player list (the weekly XP leaderboard, the
// world drill-in leaderboard, and a trade_tab contest's own leaderboard)
// sends at most this many ranked rows. Rankings, settlement, prizes and
// pool-size counts all still consider EVERY player - only the response is
// trimmed. The caller's own row is always appended outside this window if
// they'd otherwise fall out of it (unchanged behavior, just a smaller N).
//
// Deliberately its own file with zero other imports: src/server/arena/
// service.ts and src/server/competitions/service.ts both need this, and
// arena/service.ts already imports FROM competitions/service.ts
// (getMyCompetitionStatus) - importing this constant the other way round
// would create a real circular import between the two domains. A bare
// constant file both sides can import directly has no such risk.
export const ARENA_TOP_N = 10;
