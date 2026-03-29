import { getServiceClient, getCallerAuthId, isLobbyAdmin, ok, err, PHASE_DURATION_SECONDS } from "../_shared/utils.ts";
import { handleCors } from "../_shared/cors.ts";

Deno.serve(async req => {
	const cors = handleCors(req);
	if (cors) return cors;

	if (req.method !== "POST") return err("Method not allowed", 405);

	const authId = await getCallerAuthId(req);
	if (!authId) return err("Unauthorized", 401);

	const { lobby_id, common_question, impostor_question } = await req.json();
	if (!lobby_id || !common_question || !impostor_question) return err("Invalid payload");

	const db = getServiceClient();

	if (!(await isLobbyAdmin(db, lobby_id, authId))) return err("Only the lobby admin can start the game", 403);

	const { data: players } = await db.from("players").select("id, username, auth_id").eq("lobby_id", lobby_id).order("joined_at", { ascending: true });

	if (!players || players.length < 3) return err("Need at least 3 players to start");

	const impostorIndex = Math.floor(Math.random() * players.length);
	const impostor = players[impostorIndex];

	await db
		.from("players")
		.update({
			answer: null,
			voted: false,
			voted_for: null,
		})
		.eq("lobby_id", lobby_id);

	const phaseEndsAt = new Date(Date.now() + PHASE_DURATION_SECONDS * 1000).toISOString();

	const { error } = await db
		.from("lobbies")
		.update({
			phase: "question",
			common_q: common_question,
			impostor_q: impostor_question,
			impostor_name: impostor.username,
			phase_ends_at: phaseEndsAt,
		})
		.eq("id", lobby_id);

	if (error) return err(error.message, 500);

	return ok({ started: true, phase_ends_at: phaseEndsAt });
});
