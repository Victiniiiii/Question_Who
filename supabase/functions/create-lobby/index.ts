import { getServiceClient, getCallerAuthId, generateLobbyCode, ok, err } from "../_shared/utils.ts";

import { handleCors } from "../_shared/cors.ts";

Deno.serve(async req => {
	const cors = handleCors(req);
	if (cors) return cors;

	if (req.method !== "POST") return err("Method not allowed", 405);

	const authId = await getCallerAuthId(req);
	if (!authId) return err("Unauthorized", 401);

	const { username, profile_image, profile_desc } = await req.json();

	if (!username || typeof username !== "string" || username.length >= 15) {
		return err("Invalid username");
	}

	const db = getServiceClient();

	let lobbyId: string | null = null;

	for (let i = 0; i < 5; i++) {
		const code = generateLobbyCode();
		const { data } = await db.from("lobbies").select("id").eq("id", code).single();

		if (!data) {
			lobbyId = code;
			break;
		}
	}

	if (!lobbyId) return err("Failed to generate unique lobby code, try again", 500);

	const { error: lobbyErr } = await db.from("lobbies").insert({
		id: lobbyId,
		phase: "waiting",
		admin_auth_id: authId,
	});

	if (lobbyErr) return err(lobbyErr.message, 500);

	const { error: playerErr } = await db.from("players").insert({
		lobby_id: lobbyId,
		auth_id: authId,
		username,
		profile_image: profile_image ?? 1,
		profile_desc: profile_desc ?? null,
	});

	if (playerErr) return err(playerErr.message, 500);

	return ok({ lobby_id: lobbyId });
});
