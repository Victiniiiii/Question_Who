import { getServiceClient, getCallerAuthId, ok, err } from "../_shared/utils.ts";
import { handleCors } from "../_shared/cors.ts";

Deno.serve(async req => {
	const cors = handleCors(req);
	if (cors) return cors;

	if (req.method !== "POST" && req.method !== "GET") return err("Method not allowed", 405);

	const authId = await getCallerAuthId(req);
	if (!authId) return err("Unauthorized", 401);

	const body = await req.json();
	const { lobby_id } = body;
	if (!lobby_id) return err("Invalid payload");

	const db = getServiceClient();

	const { data: lobby } = await db.from("lobbies").select("phase, common_q, impostor_q, impostor_name").eq("id", lobby_id).single();

	if (!lobby) return err("Lobby not found", 404);
	if (lobby.phase !== "question") return err("Not in question phase");

	const { data: player } = await db.from("players").select("username").eq("lobby_id", lobby_id).eq("auth_id", authId).single();

	if (!player) return err("Player not found in this lobby", 404);

	const isImpostor = player.username === lobby.impostor_name;
	const question = isImpostor ? lobby.impostor_q : lobby.common_q;

	return ok({ question, is_impostor: isImpostor });
});
