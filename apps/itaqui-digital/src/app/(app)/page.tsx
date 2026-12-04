import { AccountMenu } from "@/components/account-menu";
import { PortDashboard } from "@/components/port-dashboard";
import { getProfile } from "@/lib/supabase/server";

export default async function Page() {
  const profile = await getProfile();
  const approved = profile?.status === "aprovado";
  const canManageTags =
    approved && (profile?.role === "admin" || profile?.role === "gestor");
  const isAdmin = approved && profile?.role === "admin";

  return (
    <PortDashboard
      account={<AccountMenu />}
      canManageTags={canManageTags}
      isAdmin={isAdmin}
    />
  );
}
