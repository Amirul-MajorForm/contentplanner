import { redirect } from "next/navigation";

/** Old address for Edits & Approvals. */
export default async function FrameioRedirect({ params }: { params: Promise<{ clientId: string }> }) {
  const { clientId } = await params;
  redirect(`/c/${clientId}/edits`);
}
