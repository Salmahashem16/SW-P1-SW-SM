import { Card, PageHeader } from "@/components/ui/PageHeader";
import { CreateHotel } from "./CreateHotel";

export const metadata = { title: "New hotel" };

/**
 * Member 4, HTL-01: an admin creates a hotel profile. It lives under /admin
 * so the existing admin layout guards it (admins only, ACC-11).
 */
export default function NewHotelPage() {
  return (
    <div className="max-w-3xl">
      <PageHeader
        title="New hotel"
        description="Create the hotel profile, then create a hotel moderator for it. The moderator adds photos, rooms and policies."
      />
      <Card>
        <CreateHotel />
      </Card>
    </div>
  );
}
