import type { MatchPlayer } from "../../api/get-quiz-session";

/** Equal scores share a place: 1, 1, 3. */
export const placeOf = (player: MatchPlayer, players: MatchPlayer[]) =>
  1 + players.filter((p) => p.totalScore > player.totalScore).length;

const ordinal = (n: number) => {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${(!teen && ["", "st", "nd", "rd"][n % 10]) || "th"}`;
};

/** How a match went for one player, in words. A tie for first has no winner. */
export function matchOutcome(players: MatchPlayer[], ownSessionId: string): { headline: string; detail: string } | null {
  const me = players.find((p) => p.sessionId === ownSessionId);
  if (!me) return null;

  const others = players.filter((p) => p !== me).map((p) => p.username);
  const against = others.length > 0 ? `against ${others.join(", ")}` : "";
  if (me.isWinner) return { headline: "You won", detail: against };

  const place = placeOf(me, players);
  const winner = players.find((p) => p.isWinner);
  if (!winner && place === 1) return { headline: "It's a tie", detail: against };
  return {
    headline: `${ordinal(place)} of ${players.length}`,
    detail: winner ? `${winner.username} won` : "Tied at the top",
  };
}
