import { Card, PageHeader } from "@/components/ui/PageHeader";
import { CreateModeratorForm } from "./CreateModeratorForm";

export const metadata = { title: "New moderator" };

/** ACC-13: create a hotel or airline moderator for one provider. */
export default function NewModeratorPage() {
  return (
    <div className="max-w-2xl">
      <PageHeader
        title="New moderator"
        description="Each moderator manages exactly one hotel or airline. They must change the temporary password at first login."
      />
      <Card>
        <CreateModeratorForm />
      </Card>
    </div>
  );
}
