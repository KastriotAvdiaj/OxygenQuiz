import "@testing-library/jest-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { NotificationBell } from "../components/NotificationBell";

const checkSession = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/useMultiplayer", () => ({ useMultiplayer: () => ({ checkSession }) }));
vi.mock("../api/notifications", async (original) => {
  const mutation = () => ({ mutate: vi.fn(), isPending: false });
  return {
    ...(await original<object>()),
    useUnreadCount: () => ({ data: 1 }),
    useMyNotifications: () => ({
      isLoading: false,
      data: [
        {
          id: "1",
          type: "lobby-invite",
          title: "Come and play",
          message: "ben invited you to their lobby.",
          link: "/multiplayer/lobby/GG1KSZ",
          isRead: false,
          createdAt: "2027-01-01T10:00:00Z",
        },
      ],
    }),
    useMarkNotificationRead: mutation,
    useMarkAllNotificationsRead: mutation,
    useDeleteNotification: mutation,
  };
});

const Path = () => <output>{useLocation().pathname}</output>;
const openInvite = async () => {
  render(
    <MemoryRouter>
      <NotificationBell />
      <Path />
    </MemoryRouter>,
  );
  await userEvent.click(screen.getByRole("button", { name: /^Notifications/ }));
  await userEvent.click(screen.getByText("Come and play"));
  return screen.findByRole("dialog", { name: "Join this lobby?" });
};
const path = () => screen.getByText(/^\//);

describe("a lobby invite opened from the bell", () => {
  beforeEach(() => checkSession.mockReset());

  it("asks before it joins", async () => {
    checkSession.mockResolvedValue({ canJoin: true });
    expect(await openInvite()).toHaveTextContent("ben invited you to their lobby. You'll join room GG1KSZ");
    expect(path()).toHaveTextContent(/^\/$/);

    await userEvent.click(screen.getByRole("button", { name: "Join lobby" }));
    await waitFor(() => expect(path()).toHaveTextContent("/multiplayer/lobby/GG1KSZ"));
  });

  it("goes nowhere on Not now", async () => {
    await openInvite();
    await userEvent.click(screen.getByRole("button", { name: "Not now" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(path()).toHaveTextContent(/^\/$/);
  });

  it("says so when the lobby is gone, and stays", async () => {
    checkSession.mockResolvedValue({ canJoin: false, message: "That room doesn't exist." });
    await openInvite();
    await userEvent.click(screen.getByRole("button", { name: "Join lobby" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That room doesn't exist.");
    expect(path()).toHaveTextContent(/^\/$/);
  });
});
