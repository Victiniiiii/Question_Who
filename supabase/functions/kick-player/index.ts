import { getServiceClient, getCallerAuthId, isLobbyAdmin, ok, err } from "../_shared/utils.ts";
import { handleCors } from "../_shared/cors.ts";

Deno.serve(async req => {
	const cors = handleCors(req);
	if (cors) return cors;

	if (req.method !== "POST") return err("Method not allowed", 405);

	const authId = await getCallerAuthId(req);
	if (!authId) return err("Unauthorized", 401);

	const { lobby_id, username } = await req.json();
	if (!lobby_id || !username) return err("Invalid payload");

	const db = getServiceClient();

	if (!(await isLobbyAdmin(db, lobby_id, authId))) return err("Only the lobby admin can kick players", 403);

	const { data: adminPlayer } = await db.from("players").select("username").eq("lobby_id", lobby_id).eq("auth_id", authId).single();

	if (adminPlayer?.username === username) return err("Cannot kick yourself");

	const { error } = await db.from("players").delete().eq("lobby_id", lobby_id).eq("username", username);

	if (error) return err(error.message, 500);

	return ok({ kicked: username });
});
