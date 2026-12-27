import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return Response.json({ error: "Method not allowed." }, { status: 405, headers: corsHeaders });

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const authorization = request.headers.get("Authorization");
  if (!url || !anonKey || !serviceKey || !authorization?.startsWith("Bearer ")) {
    return Response.json({ error: "Account deletion is not configured." }, { status: 500, headers: corsHeaders });
  }

  const token = authorization.slice(7);
  const userClient = createClient(url, anonKey, { global: { headers: { Authorization: authorization } } });
  const { data: { user }, error: authError } = await userClient.auth.getUser(token);
  if (authError || !user) return Response.json({ error: "Sign in again before deleting your account." }, { status: 401, headers: corsHeaders });

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error: ownedError } = await admin.from("roam_groups").delete().eq("owner_id", user.id);
  if (ownedError) return Response.json({ error: "Could not remove groups owned by this account." }, { status: 500, headers: corsHeaders });

  const { data: sharedGroups, error: groupsError } = await admin.from("roam_groups")
    .select("id, member_ids, group_data")
    .contains("member_ids", [user.id]);
  if (groupsError) return Response.json({ error: "Could not find this account’s shared group data." }, { status: 500, headers: corsHeaders });

  for (const row of sharedGroups ?? []) {
    const group = row.group_data ?? {};
    const removedIds = new Set((group.members ?? [])
      .filter((member: { id?: string; authUserId?: string }) => member.authUserId === user.id || member.id === user.id)
      .map((member: { id?: string }) => member.id)
      .filter(Boolean));
    if (!removedIds.size) continue;
    group.members = (group.members ?? []).filter((member: { id?: string; authUserId?: string }) => member.authUserId !== user.id && member.id !== user.id);
    group.expenses = (group.expenses ?? []).filter((expense: { paidBy?: string; included?: string[]; shares?: Record<string, number> }) =>
      !removedIds.has(expense.paidBy ?? "") && !(expense.included ?? []).some((id) => removedIds.has(id)) && !Object.keys(expense.shares ?? {}).some((id) => removedIds.has(id)));
    group.settlements = (group.settlements ?? []).filter((settlement: { from?: string; to?: string }) =>
      !removedIds.has(settlement.from ?? "") && !removedIds.has(settlement.to ?? ""));
    const memberIds = (row.member_ids ?? []).filter((id: string) => id !== user.id);
    const { error: updateError } = await admin.from("roam_groups").update({ member_ids: memberIds, group_data: group }).eq("id", row.id);
    if (updateError) return Response.json({ error: "Could not remove this account’s records from a shared group." }, { status: 500, headers: corsHeaders });
  }

  const { error: deleteUserError } = await admin.auth.admin.deleteUser(user.id);
  if (deleteUserError) return Response.json({ error: "Group data was removed, but the sign-in account could not be deleted. Contact support." }, { status: 500, headers: corsHeaders });
  return Response.json({ success: true }, { headers: corsHeaders });
});
