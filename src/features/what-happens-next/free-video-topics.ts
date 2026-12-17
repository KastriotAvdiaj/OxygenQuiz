import type { FreeVideoProviderId } from "./api/free-videos";

/**
 * What each library shows before anything is searched: one topic, chosen at random each time the
 * dialog opens, so an author can pick a clip without thinking of a search first — and sees
 * something new next time. Topics are the type's subjects (science, nature, space), chosen for
 * clips that *show* an answer, and each library's own strengths. Searches are cached per query on
 * the server, so a handful of fixed topics costs little of the libraries' rate limits.
 */
export const SUGGESTED_TOPICS: Record<FreeVideoProviderId, readonly string[]> = {
  pexels: ["ocean waves", "lightning", "waterfall", "bees", "chemistry", "volcano", "snow", "wild animals", "timelapse", "football", "cooking", "birds"],
  pixabay: ["lightning", "chemistry", "volcano", "ocean", "birds", "clouds timelapse", "microscope", "fire", "planets", "rain", "forest", "traffic"],
  nasa: ["rocket launch", "astronaut", "space station", "Mars rover", "Earth from space", "solar flare", "hurricane", "spacewalk", "aurora", "Artemis", "Hubble", "lunar"],
  wikimedia: ["geyser", "volcano eruption", "chemical reaction", "lightning", "solar eclipse", "tornado", "glacier", "pendulum", "waterfall", "insects", "physics experiment", "animal"],
};

/** A random item, other than `not` when there is a choice. */
export const pick = <T,>(list: readonly T[], not?: T) => {
  const pool = list.length > 1 ? list.filter((t) => t !== not) : list;
  return pool[Math.floor(Math.random() * pool.length)];
};
