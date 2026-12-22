import { getVerifiedSession } from "@/lib/supabase/server";
import { readJsonBody } from "@/lib/request-security";

type PublicProfile = { username: string; display_name: string; is_public: boolean } | null;

function profileFor(user: NonNullable<Awaited<ReturnType<typeof getVerifiedSession>>>["user"], publicProfile: PublicProfile = null) {
  const metadata = user.user_metadata ?? {};
  const fallbackName = user.email?.split("@")[0] ?? "Researcher";
  const name = typeof metadata.profile_name === "string"
    ? metadata.profile_name
    : typeof metadata.full_name === "string"
      ? metadata.full_name
      : typeof metadata.name === "string"
        ? metadata.name
        : fallbackName;
  const username = typeof metadata.username === "string"
    ? metadata.username
    : (user.email?.split("@")[0] ?? "researcher").toLowerCase().replace(/[^a-z0-9_]/g, "");

  return {
    name: publicProfile?.display_name ?? name,
    username: publicProfile?.username ?? username,
    isPublic: publicProfile?.is_public ?? metadata.profile_public === true,
    email: user.email ?? "",
  };
}

export async function GET() {
  const auth = await getVerifiedSession();
  if (!auth) return Response.json({ error: "Sign in to view your profile." }, { status: 401 });
  const { data } = await auth.supabase
    .from("public_profiles")
    .select("username, display_name, is_public")
    .eq("user_id", auth.user.id)
    .maybeSingle();
  return Response.json({ profile: profileFor(auth.user, data) });
}

export async function PATCH(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) {
    return Response.json({ error: "Cross-origin profile updates are not allowed." }, { status: 403 });
  }

  const auth = await getVerifiedSession();
  if (!auth) return Response.json({ error: "Sign in to update your profile." }, { status: 401 });

  const body = await readJsonBody(request, 8 * 1024);
  if (body === null) return Response.json({ error: "Request must be valid JSON under 8 KB." }, { status: 400 });

  if (!body || typeof body !== "object") {
    return Response.json({ error: "Profile details are required." }, { status: 400 });
  }

  const values = body as Record<string, unknown>;
  const name = typeof values.name === "string" ? values.name.trim() : "";
  const username = typeof values.username === "string" ? values.username.trim().toLowerCase() : "";
  const isPublic = values.isPublic;

  if (name.length < 1 || name.length > 80) {
    return Response.json({ error: "Name must be between 1 and 80 characters." }, { status: 400 });
  }
  if (!/^[a-z0-9_]{3,30}$/.test(username)) {
    return Response.json({ error: "Username must be 3–30 characters using letters, numbers, or underscores." }, { status: 400 });
  }
  if (typeof isPublic !== "boolean") {
    return Response.json({ error: "Profile visibility must be true or false." }, { status: 400 });
  }

  const { error: profileError } = await auth.supabase
    .from("public_profiles")
    .upsert({
      user_id: auth.user.id,
      username,
      display_name: name,
      is_public: isPublic,
      updated_at: new Date().toISOString(),
    }, { onConflict: "user_id" });
  if (profileError) {
    const message = profileError.code === "23505"
      ? "That username is already in use. Choose another one."
      : profileError.message;
    return Response.json({ error: message || "Could not save public profile settings." }, { status: profileError.code === "23505" ? 409 : 500 });
  }

  const { data, error } = await auth.supabase.auth.updateUser({
    data: {
      ...auth.user.user_metadata,
      profile_name: name,
      username,
      profile_public: isPublic,
    },
  });
  if (error || !data.user) {
    return Response.json({ error: error?.message ?? "Profile update failed." }, { status: 400 });
  }

  return Response.json({ profile: profileFor(data.user, { username, display_name: name, is_public: isPublic }) });
}
