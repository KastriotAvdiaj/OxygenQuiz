import { EditPencil } from "@/components/icons/edit-pencil";
import { ColumnDef } from "@tanstack/react-table";
import formatDate from "@/lib/date-format";

import { DeleteQuestionCategory } from "./delete-question-category";
import { Authorization, ROLES } from "@/lib/authorization";
import { LiftedButton } from "@/common/LiftedButton";
import { QuestionCategory } from "@/types/question-types";
import { categoryIcon } from "@/pages/Quiz/components/category-icon";
import UpdateQuestionCategoryForm from "./update-question-category";

export const categoryColumns: ColumnDef<QuestionCategory>[] = [
  {
    accessorKey: "name",
    header: "Category",
    cell: ({ row }) => {
      const Icon = categoryIcon(row.original.name, row.original.icon);
      return (
        <span className="flex items-center gap-2">
          <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          {row.original.name}
        </span>
      );
    },
  },
  {
    accessorKey: "id",
    header: "Id",
  },
  {
    accessorKey: "createdAt",
    header: "Created At",
    cell: ({ row }) => formatDate(row.original.createdAt),
  },
  {
    accessorKey: "username",
    header: "Created By",
  },
  {
    cell: ({ row }) => {
      const category = row.original;
      return (
        <div className="flex items-center space-x-2">
          <Authorization allowedRoles={[ROLES.SuperAdmin]}>
            <UpdateQuestionCategoryForm
              triggerButton={
                <LiftedButton variant="icon">
                  <EditPencil size={16} />
                </LiftedButton>
              }
              category={row.original}
            />

            <DeleteQuestionCategory id={category.id} />
          </Authorization>
        </div>
      );
    },
    header: "Actions",
  },
];
