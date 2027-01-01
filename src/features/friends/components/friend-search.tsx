import { useId, useState } from "react";
import { Check, Search, UserPlus, X } from "lucide-react";
import { LiftedButton } from "@/common/LiftedButton";
import { Input } from "@/components/ui/form";
import { apiErrorMessage } from "@/lib/Api-client";
import { cn } from "@/utils/cn";
import {
  relationTo,
  useAcceptFriend,
  useFindUsers,
  useFriends,
  useSendFriendRequest,
  type FoundUser,
} from "../api/friends";
import { Folding } from "./folding";
import { FriendAvatar } from "./friend-avatar";

/**
 * One box for both: what is typed narrows the lists under it at once (`onType`), and everyone else is
 * searched only when told to. Searching on every letter would make listing every account easy
 * (docs/auth/friends.md, "Finding someone by name").
 */
export const FriendSearch = ({ typed, onType }: { typed: string; onType: (typed: string) => void }) => {
  const id = useId(); // the panel can be open over the Friends page: two of these at once
  const [name, setName] = useState(""); // what was searched for
  const search = useFindUsers(name);
  const error = name && search.error ? apiErrorMessage(search.error) : null;
  const found = name && !error ? search.data : undefined;
  const wanted = typed.trim();

  const type = (text: string) => {
    onType(text);
    if (!text.trim()) setName(""); // emptied: the results go too
  };

  return (
    <div>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          if (wanted && wanted === name && search.isError) search.refetch();
          setName(wanted);
        }}
      >
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            id={id}
            className="h-11 rounded-full bg-muted/50 px-10 shadow-none"
            aria-label="Find a friend or add someone"
            placeholder="Find a friend or add someone"
            autoComplete="off"
            autoCapitalize="none"
            enterKeyHint="search"
            maxLength={50}
            value={typed}
            onChange={(e) => type(e.target.value)}
            aria-invalid={!!error}
            aria-describedby={error ? `${id}-error` : undefined}
          />
          {typed && (
            <button
              type="button"
              aria-label="Clear"
              onClick={(e) => {
                type("");
                e.currentTarget.parentElement?.querySelector("input")?.focus();
              }}
              className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors animate-in fade-in-0 hover:text-foreground"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
        <Folding show={!!wanted && wanted !== name}>
          <div className="pt-3">
            <LiftedButton
              type="submit"
              size="sm"
              outerClassName="w-full"
              className="flex items-center gap-2 bg-muted text-foreground"
              liftColor="muted"
            >
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              Search all players
            </LiftedButton>
          </div>
        </Folding>
      </form>
      <Folding show={!!error}>
        <p id={`${id}-error`} role="alert" className="px-2 pt-2 text-sm text-destructive">
          {error}
        </p>
      </Folding>
      <Folding show={!!name && search.isLoading}>
        <p role="status" className="px-2 pt-3 text-sm text-muted-foreground">Searching…</p>
      </Folding>
      <Folding show={!!found}>
        {found && (
          <div className={cn("px-2 pt-3 transition-opacity", search.isPlaceholderData && "opacity-50")}>
            <p role="status" className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
              {found.people[0]?.exact
                ? found.people.length > 1 ? "Found them, and similar names:" : "Found them:"
                : `Nobody is called “${found.name}”. ${found.people.length > 0 ? "Did you mean:" : "Check the spelling."}`}
            </p>
            <ul aria-label="People found">
              {found.people.map((u) => (
                <li key={u.userId} className="flex items-center gap-3 pt-2 animate-in fade-in-0">
                  <span aria-hidden="true">
                    <FriendAvatar user={{ ...u, online: false }} />
                  </span>
                  <span className="min-w-0 flex-1 truncate font-semibold">{u.username}</span>
                  <AskAction user={u} />
                </li>
              ))}
            </ul>
          </div>
        )}
      </Folding>
    </div>
  );
};

/** What you can do about someone you found, which is nothing once you have asked. */
const AskAction = ({ user }: { user: FoundUser }) => {
  const { data } = useFriends();
  const send = useSendFriendRequest();
  const accept = useAcceptFriend();
  if (!data) return null;

  const relation = relationTo(data, user.userId);
  if (relation === "friends" || relation === "sent" || relation === "blocked")
    return (
      <span className="shrink-0 text-sm text-muted-foreground animate-in fade-in-0">
        {{ friends: "Friends", sent: "Asked", blocked: "Blocked" }[relation]}
      </span>
    );

  const received = relation === "received";
  const Icon = received ? Check : UserPlus;
  const mutation = received ? accept : send;
  return (
    <LiftedButton
      size="sm"
      outerClassName="shrink-0"
      className={cn("flex items-center gap-2", !received && "bg-muted text-foreground")}
      liftColor={received ? undefined : "muted"}
      aria-label={received ? `Accept ${user.username}'s friend request` : `Add ${user.username}`}
      isPending={mutation.isPending}
      onClick={() => (received ? accept.mutate(user.userId) : send.mutate({ userId: user.userId }))}
    >
      {!mutation.isPending && <Icon className="h-3.5 w-3.5" aria-hidden="true" />}
      {received ? "Accept" : "Add"}
    </LiftedButton>
  );
};
