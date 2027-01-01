import { useEffect, useRef } from "react";
import * as signalR from "@microsoft/signalr";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { api } from "@/lib/Api-client";
import { getAccessToken } from "@/lib/token-store";
import { useUser } from "@/lib/Auth";
import { useNotifications } from "@/common/Notifications";
import { useFriendsPanel } from "@/features/friends/friends-panel-store";
import { friendIsTyping, friendStoppedTyping } from "@/features/messages/typing-store";
import { friendKeys, messageKeys } from "@/lib/query-keys";

import { LOBBY_INVITE_NOTIFICATION, inAppLink, type AppNotification } from "../api/notifications";

/** `AiGenerationJobRunner.NotificationType` on the server. */
const AI_QUIZ_NOTIFICATION = "ai-quiz";
/** `FriendService.NotificationType` on the server: someone accepted. */
const FRIEND_NOTIFICATION = "friend";
/** An invite interrupts on purpose and is only worth something now: long enough to finish a question. */
const INVITE_TOAST_MS = 30_000;

// Same origin the rest of the app targets (see Api-client.ts / multiplayer-context.tsx).
// Derived from VITE_API_URL (which includes /api) so dev → localhost, prod → api.oxygenquiz.com.
const API_BASE = import.meta.env.VITE_API_URL.replace(/\/api\/?$/, "");

/**
 * Opens an authenticated SignalR connection to the notification hub and
 * invalidates the notification queries whenever the server pushes one, so the
 * bell updates instantly. If there's no token (not logged in) it does nothing;
 * the bell still stays current via the unread-count poll.
 *
 * Mounted once for the whole app (`NotificationHubListener`), not with the bell: pages without one
 * — the dashboard, a quiz being played — still get invites, and the open connection is what shows
 * this person as online to their friends (docs/auth/friends.md).
 */
export const useNotificationHub = () => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  // useNavigate's function changes with the location; the connection must not reopen for that.
  const navigateRef = useRef(navigate);
  useEffect(() => {
    navigateRef.current = navigate;
  }, [navigate]);
  // The access token lives in memory and starts null on reload, so we key the
  // connection on the authenticated user: once /me resolves (which means a token
  // has been obtained), this effect re-runs and the hub connects.
  const { data: user } = useUser();

  useEffect(() => {
    if (!user) return;
    const token = getAccessToken();
    if (!token) return;

    // Tracks an unmount that happens while the connection is still negotiating
    // (React StrictMode mounts effects twice in dev). Stopping a connection
    // mid-negotiation is what produces the noisy "stopped during negotiation"
    // AbortError, so we defer the stop until it has actually connected.
    let cancelled = false;

    const connection = new signalR.HubConnectionBuilder()
      .withUrl(`${API_BASE}/notificationHub`, {
        accessTokenFactory: () => getAccessToken() ?? "",
      })
      // For as long as the app is open: SignalR's own schedule gives up after about 40 seconds, and
      // one API restart would then leave everyone offline to their friends until they reload.
      .withAutomaticReconnect({
        nextRetryDelayInMilliseconds: ({ previousRetryCount }) => Math.min(30_000, 1000 * 2 ** previousRetryCount),
      })
      .build();

    connection.on("ReceiveNotification", (pushed?: Partial<AppNotification>) => {
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      if (pushed?.type === FRIEND_NOTIFICATION)
        queryClient.invalidateQueries({ queryKey: friendKeys.all });
      // A finished AI quiz is something the author is waiting on, usually from another page, so
      // it also gets a toast — a bell badge alone is easy to miss. Not on the page it
      // links to, which is showing it already. Other kinds stay in the bell.
      if (pushed?.type === AI_QUIZ_NOTIFICATION && pushed.title && pushed.link !== window.location.pathname) {
        useNotifications.getState().addNotification({
          type: "info",
          title: pushed.title,
          message: pushed.message,
        });
      }
      const link = inAppLink(pushed?.link);
      if (pushed?.type === LOBBY_INVITE_NOTIFICATION && pushed.title && link) {
        useNotifications.getState().addNotification({
          type: "info",
          title: pushed.title,
          message: pushed.message,
          timeout: INVITE_TOAST_MS,
          action: {
            label: "Join",
            onClick: () => {
              navigateRef.current(link);
              // Answered here, so the bell shouldn't go on asking. Best effort.
              api
                .patch(`/Notifications/${pushed.id}/read`)
                .then(() => queryClient.invalidateQueries({ queryKey: ["notifications"] }))
                .catch(() => {});
            },
          },
        });
      }
    });

    // Every message, not only the first unread one. What was sent while disconnected is only found by asking.
    const refreshMessages = () => void queryClient.invalidateQueries({ queryKey: messageKeys.all });
    connection.on("MessageReceived", (from: string, name: string, first: boolean) => {
      friendStoppedTyping(from);
      refreshMessages();
      const panel = useFriendsPanel.getState();
      // One toast until it is read, and none while the panel is open: the list or the chat shows it.
      if (first && !panel.isOpen)
        useNotifications.getState().addNotification({
          type: "info",
          title: "New message",
          message: `${name} sent you a message.`,
          action: { label: "Open", onClick: () => panel.openChat(from) },
        });
    });
    connection.on("FriendTyping", friendIsTyping);
    // Neither is in the bell: the friends button counts them, and the panel is where they are answered.
    const refreshFriends = () => void queryClient.invalidateQueries({ queryKey: friendKeys.all });
    connection.on("FriendRequestReceived", (name: string) => {
      refreshFriends();
      const panel = useFriendsPanel.getState();
      if (!panel.isOpen)
        useNotifications.getState().addNotification({
          type: "info",
          title: "Friend request",
          message: `${name} wants to be your friend.`,
          action: { label: "Open", onClick: panel.openList },
        });
    });
    connection.onreconnected(() => {
      refreshMessages();
      refreshFriends();
    });

    connection
      .start()
      .then(() => {
        if (cancelled) connection.stop();
      })
      .catch((err) => {
        if (err?.name !== "AbortError" && !cancelled) {
          console.error("Notification hub connection error:", err);
        }
      });

    return () => {
      cancelled = true;
      // Reconnecting too, or signing out during a blip leaves it to come back on its own.
      if (connection.state !== signalR.HubConnectionState.Connecting) {
        connection.stop();
      }
    };
  }, [queryClient, user]);
};

/** The one mount, at the router's root. */
export const NotificationHubListener = () => {
  useNotificationHub();
  return null;
};
