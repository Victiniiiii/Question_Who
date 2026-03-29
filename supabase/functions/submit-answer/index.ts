import { getServiceClient, getCallerAuthId, ok, err, PHASE_DURATION_SECONDS } from "../_shared/utils.ts";
import { handleCors } from "../_shared/cors.ts";

Deno.serve(async req => {
	const cors = handleCors(req);
	if (cors) return cors;

	if (req.method !== "POST") return err("Method not allowed", 405);

	const authId = await getCallerAuthId(req);
	if (!authId) return err("Unauthorized", 401);

	const { lobby_id, answer } = await req.json();
	if (!lobby_id || !answer || typeof answer !== "string") return err("Invalid payload");

	const db = getServiceClient();

	const { data: lobby } = await db.from("lobbies").select("phase").eq("id", lobby_id).single();

	if (!lobby) return err("Lobby not found", 404);
	if (lobby.phase !== "question") return err("Not in question phase");

	const { data: player } = await db.from("players").select("id, answer").eq("lobby_id", lobby_id).eq("auth_id", authId).single();

	if (!player) return err("Player not found", 404);
	if (player.answer !== null) return err("Already answered");

	await db.from("players").update({ answer }).eq("id", player.id);

	const { data: allPlayers } = await db.from("players").select("answer").eq("lobby_id", lobby_id);

	const allAnswered = allPlayers?.every(p => p.answer !== null);
	if (allAnswered) {
		const phaseEndsAt = new Date(Date.now() + PHASE_DURATION_SECONDS * 1000).toISOString();
		await db
			.from("lobbies")
			.update({
				phase: "voting",
				phase_ends_at: phaseEndsAt,
			})
			.eq("id", lobby_id);
	}

	return ok({ submitted: true });
});
