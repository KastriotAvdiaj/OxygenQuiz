import { useUser } from "@/lib/Auth";
import { ROLES } from "@/lib/authorization";
import type { QuizFormat } from "@/types/quiz-types";

/**
 * Formats in preview — admins and Teachers only (docs/auth/teacher-role.md §2.3). Mirrors `QuizFormatAccess.PreviewFormats` on the server,
 * which is the rule: for a non-admin the API leaves these quizzes out of every read and answers
 * 404 from their authoring endpoints. This copy only decides what to *offer* (the create card,
 * the create route), so a player isn't shown a door that leads to a 404.
 *
 * Releasing a format: remove it here and in `QuizFormatAccess` together.
 * See docs/quiz/associations.md §0, "Admins and Teachers only, for now".
 */
export const PREVIEW_FORMATS: readonly QuizFormat[] = ["Associations"];

/**
 * True when someone with `roles` may use `format`. Always true for a released format. The pure
 * form, for code outside React — the catalogue's route loader reads the cached user with it.
 */
export const isFormatAvailableTo = (roles: readonly string[], format: QuizFormat): boolean =>
  !PREVIEW_FORMATS.includes(format) ||
  roles.includes(ROLES.Admin) ||
  roles.includes(ROLES.SuperAdmin) ||
  roles.includes(ROLES.Teacher);

/** True when the signed-in user may use `format`. Always true for a released format. */
export const useFormatAvailable = (format: QuizFormat): boolean => {
  const user = useUser();
  return isFormatAvailableTo(user.data?.roles ?? [], format);
};
