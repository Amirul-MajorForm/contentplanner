import { requireTeamPage } from "@/lib/auth";
import { db } from "@/lib/db";
import { listClients } from "@/lib/ideas";
import { PeopleView, type Person } from "@/components/PeopleView";

export const metadata = { title: "People" };

export default async function PeoplePage({ params }: { params: Promise<{ clientId: string }> }) {
  const me = await requireTeamPage();
  const { clientId } = await params;
  const [users, clients] = await Promise.all([
    db.user.findMany({
      where: { NOT: { email: { endsWith: "@team.local" } } },
      orderBy: [{ name: "asc" }],
      select: {
        id: true, name: true, email: true, role: true, clientId: true, disabled: true, avatarColor: true, avatarIcon: true,
        passwordHash: true, inviteExpiresAt: true, lastLoginAt: true,
      },
    }),
    listClients(),
  ]);
  const people: Person[] = users.map(({ passwordHash, ...u }) => ({
    ...u,
    status: u.disabled ? "off" : passwordHash ? "active" : "invited",
    inviteExpiresAt: u.inviteExpiresAt?.toISOString() ?? null,
    lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
  }));
  return (
    <PeopleView
      me={{ id: me.id, isAdmin: me.isAdmin }}
      people={people}
      clients={clients.map((c) => ({ id: c.id, name: c.name }))}
      currentClientId={clientId}
    />
  );
}
