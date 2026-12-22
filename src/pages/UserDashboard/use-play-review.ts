import type { MouseEvent } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";

const PARAM = "play";
/** Marks a history entry this page pushed, so closing can go back over it. */
type OpenedHere = { playOpenedHere?: boolean } | null;

/**
 * Which play the history page's review panel shows: `?play=<sessionId>`. In the URL so the browser's
 * Back closes the panel instead of leaving the page, and a refresh keeps it open.
 */
export const usePlayReview = () => {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const openedHere = (useLocation().state as OpenedHere)?.playOpenedHere === true;

  const withPlay = (id: string | null) => (current: URLSearchParams) => {
    const next = new URLSearchParams(current);
    if (id) next.set(PARAM, id);
    else next.delete(PARAM);
    return next;
  };

  return {
    playId: params.get(PARAM),
    /** A row's click. Ctrl, Shift, Cmd and middle clicks keep the link's own page. */
    openFromClick: (event: MouseEvent, id: string) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      setParams(withPlay(id), { state: { playOpenedHere: true } });
    },
    /** The next or previous play, in place of this one: Back still closes the panel. */
    step: (id: string) => setParams(withPlay(id), { replace: true, state: { playOpenedHere: openedHere } }),
    close: () => {
      if (openedHere) navigate(-1);
      else setParams(withPlay(null), { replace: true });
    },
  };
};

export type PlayReview = ReturnType<typeof usePlayReview>;
