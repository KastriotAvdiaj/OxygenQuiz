import { useEffect, useMemo, useState } from "react";
import { SaveIcon, UserRoundCog } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { MultiSelect } from "@/components/ui/multi-select";
import { useDisclosure } from "@/hooks/use-disclosure";
import { useNotifications } from "@/common/Notifications";
import { useUser } from "@/lib/Auth";
import { useRoles } from "../api/get-roles";
import { useUpdateUserRoles } from "../api/update-user-roles";
import { LiftedButton } from "@/common/LiftedButton";

// The one role whose grant/removal is restricted to a SuperAdmin caller (mirrors the backend).
const SUPERADMIN = "SuperAdmin";

const sameSet = (a: string[], b: string[]) => {
  if (a.length !== b.length) return false;
  const lowered = new Set(a.map((r) => r.toLowerCase()));
  return b.every((r) => lowered.has(r.toLowerCase()));
};

type ChangeUserRoleProps = {
  user: { id: string; username: string; roles: string[] };
  closeDropDown: () => void;
  /**
   * Controlled mode. Pass these to render the dialog (no trigger) from OUTSIDE
   * the row's dropdown menu. Keeping it out of the menu prevents the still-open
   * menu from stealing pointer/focus and collapsing the roles popover.
   */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

export const ChangeUserRole = ({
  user,
  closeDropDown,
  open: controlledOpen,
  onOpenChange,
}: ChangeUserRoleProps) => {
  const { addNotification } = useNotifications();
  const { data: currentUser } = useUser();
  const callerIsSuperAdmin = currentUser?.roles?.includes(SUPERADMIN) ?? false;

  const {
    isOpen: internalOpen,
    open: openInternal,
    close: closeInternal,
  } = useDisclosure();
  const isControlled = controlledOpen !== undefined;
  const isOpen = isControlled ? controlledOpen : internalOpen;
  const setOpen = (next: boolean) => {
    if (isControlled) onOpenChange?.(next);
    else if (next) openInternal();
    else closeInternal();
  };
  const close = () => setOpen(false);
  const { data: roles, isLoading: rolesLoading } = useRoles();

  const currentRoles = useMemo(() => user.roles ?? [], [user.roles]);
  const [selected, setSelected] = useState<string[]>(currentRoles);

  // Reset the working selection to the user's current roles each time the
  // dialog opens (it stays mounted between opens in controlled mode).
  useEffect(() => {
    if (isOpen) setSelected(currentRoles);
  }, [isOpen, currentRoles]);

  // Data-driven options from the server, minus SuperAdmin when the caller can't assign it.
  const options = useMemo(() => {
    const names = (roles ?? [])
      .map((r) => r.name)
      .filter((name): name is string => Boolean(name))
      .filter((name) => callerIsSuperAdmin || name.toLowerCase() !== SUPERADMIN.toLowerCase());
    return names.map((name) => ({ label: name, value: name }));
  }, [roles, callerIsSuperAdmin]);

  const mutation = useUpdateUserRoles({
    mutationConfig: {
      onSuccess: () => {
        addNotification({
          type: "success",
          title: "Roles updated",
          message: `Updated roles for ${user.username}.`,
        });
        close();
        closeDropDown();
      },
      onError: (error: unknown) => {
        const data = (
          error as { response?: { data?: { title?: string; detail?: string } } }
        )?.response?.data;
        addNotification({
          type: "error",
          title: "Update failed",
          message: data?.detail || data?.title || "Couldn't update this user's roles.",
        });
      },
    },
  });

  const unchanged = sameSet(selected, currentRoles);
  const noneSelected = selected.length === 0;

  return (
    <Dialog open={isOpen} onOpenChange={setOpen}>
      {!isControlled && (
        <DialogTrigger asChild>
          <Button variant="userMenu" className="h-5 font-normal px-0 flex">
            <UserRoundCog size={16} /> Change Role
          </Button>
        </DialogTrigger>
      )}
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>Change roles</DialogTitle>
        </DialogHeader>

        <div className="space-y-2 text-foreground">
          <p className="text-sm text-muted-foreground">
            Choose the roles for{" "}
            <span className="font-semibold text-foreground">{user.username}</span>.
          </p>
          <MultiSelect<string>
            label="Roles"
            placeholder={rolesLoading ? "Loading roles…" : "Select roles"}
            options={options}
            selected={selected}
            onChange={setSelected}
          />
          {noneSelected && (
            <p className="text-xs text-destructive">Select at least one role.</p>
          )}
        </div>

        <DialogFooter>
          <LiftedButton
            className="text-white text-sm"
            isPending={mutation.isPending}
            disabled={mutation.isPending}
            onClick={() => {
              // Never dead: no role is already said in red above; nothing changed just closes.
              if (noneSelected) return;
              if (unchanged) return close();
              mutation.mutate({ userId: user.id, roles: selected });
            }}
          >
            <SaveIcon className="h-4 w-4" aria-hidden="true" />
            Save
          </LiftedButton>
          <LiftedButton className="text-sm bg-muted border border-input text-foreground" liftColor="muted" onClick={close}>
            Cancel
          </LiftedButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ChangeUserRole;
