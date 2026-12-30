import { cookies } from "next/headers";
import { unreadCount } from "@/app/notification-actions";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { listClients } from "@/lib/ideas";
import { Shell } from "@/components/Shell";

export default async function ClientLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ clientId: string }>;
}) {
  const user = await requireUser();
  const { clientId } = await params;
  // Client logins only ever see their own brand.
  if (!user.isTeam && user.clientId !== clientId) {
    if (user.clientId) redirect(`/c/${user.clientId}/home`);
    notFound();
  }
  const clients = await listClients();
  const client = clients.find((c) => c.id === clientId);
  if (!client) notFound();
  const rail = (await cookies()).get("sb")?.value === "rail";
  const slim = (c: (typeof clients)[number]) => ({ id: c.id, name: c.name, accent: c.accent, color: c.color, editOnly: c.editOnly, ideaTags: c.ideaTags });
  return (
    <Shell
      initialRail={rail}
      client={slim(client)}
      clients={user.isTeam ? clients.map(slim) : [slim(client)]}
      user={{ id: user.id, name: user.name, email: user.email, avatarColor: user.avatarColor, avatarIcon: user.avatarIcon, isTeam: user.isTeam, isAdmin: user.isAdmin, tourSeen: user.tourSeen, unread: await unreadCount() }}
    >
      {children}
    </Shell>
  );
}
