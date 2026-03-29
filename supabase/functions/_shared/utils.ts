import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "./cors.ts";

export function getServiceClient() {
	return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
}

export function ok(data: unknown, status = 200): Response {
	return new Response(JSON.stringify(data), {
		status,
		headers: {
			...corsHeaders,
			"Content-Type": "application/json",
		},
	});
}

export function err(message: string, status = 400): Response {
	return new Response(JSON.stringify({ error: message }), {
		status,
		headers: {
			...corsHeaders,
			"Content-Type": "application/json",
		},
	});
}

export async function getCallerAuthId(req: Request): Promise<string | null> {
	const authHeader = req.headers.get("Authorization");
	if (!authHeader) return null;

	const anonClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: authHeader } } });

	const {
		data: { user },
	} = await anonClient.auth.getUser();

	return user?.id ?? null;
}

export async function isLobbyAdmin(db: ReturnType<typeof getServiceClient>, lobbyId: string, authId: string): Promise<boolean> {
	const { data } = await db.from("players").select("auth_id").eq("lobby_id", lobbyId).order("joined_at", { ascending: true }).limit(1).single();

	return data?.auth_id === authId;
}

export function generateLobbyCode(): string {
	const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ";
	return Array.from({ length: 4 }, () => letters[Math.floor(Math.random() * letters.length)]).join("");
}

export const PHASE_DURATION_SECONDS = 60;
