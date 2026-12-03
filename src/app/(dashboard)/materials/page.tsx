import { redirect } from "next/navigation";
import { MaterialsLibraryClient } from "@/components/materials/materials-library-client";
import { getServerSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function MaterialsPage() {
  const session = await getServerSession();
  if (!session) {
    redirect("/login");
  }

  return <MaterialsLibraryClient />;
}
