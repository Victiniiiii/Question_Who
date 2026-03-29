import { getServiceClient, getCallerAuthId, ok, err } from "../_shared/utils.ts";
import { handleCors } from "../_shared/cors.ts";

Deno.serve(async req => {
	const cors = handleCors(req);
	if (cors) return cors;

	if (req.method !== "POST") return err("Method not allowed", 405);

	const authId = await getCallerAuthId(req);
	if (!authId) return err("Unauthorized", 401);

	const { lobby_id, username, profile_image, profile_desc } = await req.json();
	if (!lobby_id || !username || username.length >= 15) return err("Invalid payload");

	const db = getServiceClient();

	const { data: lobby } = await db.from("lobbies").select("phase").eq("id", lobby_id).single();
	if (!lobby) return err("Lobby not found", 404);
	if (lobby.phase !== "waiting") return err("Game already in progress");

	const { data: existing } = await db.from("players").select("auth_id, points").eq("lobby_id", lobby_id).eq("username", username).single();

	if (existing) {
		if (existing.auth_id !== authId) {
			return err("Username already taken");
		}
		await db
			.from("players")
			.update({
				profile_image: profile_image ?? 1,
				profile_desc: profile_desc ?? null,
			})
			.eq("lobby_id", lobby_id)
			.eq("auth_id", authId);

		return ok({ lobby_id, rejoined: true });
	}

	const { data: sameAuth } = await db.from("players").select("points, username").eq("lobby_id", lobby_id).eq("auth_id", authId).single();

	const { error: insertErr } = await db.from("players").insert({
		lobby_id,
		auth_id: authId,
		username,
		profile_image: profile_image ?? 1,
		profile_desc: profile_desc ?? null,
		points: sameAuth?.points ?? 0,
	});

	if (insertErr) return err(insertErr.message, 500);
	return ok({ lobby_id, rejoined: false });
});
