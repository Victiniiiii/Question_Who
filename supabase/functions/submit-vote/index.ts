import { getServiceClient, getCallerAuthId, ok, err } from "../_shared/utils.ts";
import { handleCors } from "../_shared/cors.ts";

Deno.serve(async req => {
	const cors = handleCors(req);
	if (cors) return cors;

	if (req.method !== "POST") return err("Method not allowed", 405);

	const authId = await getCallerAuthId(req);
	if (!authId) return err("Unauthorized", 401);

	const { lobby_id, vote_for } = await req.json();
	if (!lobby_id || !vote_for) return err("Invalid payload");

	const db = getServiceClient();

	const { data: lobby } = await db.from("lobbies").select("phase, impostor_name").eq("id", lobby_id).single();

	if (!lobby) return err("Lobby not found", 404);
	if (lobby.phase !== "voting") return err("Not in voting phase");

	const { data: voter } = await db.from("players").select("id, voted, username").eq("lobby_id", lobby_id).eq("auth_id", authId).single();

	if (!voter) return err("Player not found", 404);
	if (voter.voted) return err("Already voted");
	if (voter.username === vote_for) return err("Cannot vote for yourself");

	await db.from("players").update({ voted: true, voted_for: vote_for }).eq("id", voter.id);

	const { data: allPlayers } = await db.from("players").select("voted, voted_for, username, auth_id, points").eq("lobby_id", lobby_id);

	if (!allPlayers) return ok({ submitted: true });

	const allVoted = allPlayers.every(p => p.voted);
	if (!allVoted) return ok({ submitted: true });

	const voteCounts: Record<string, number> = {};
	allPlayers.forEach(p => {
		if (p.voted_for) voteCounts[p.voted_for] = (voteCounts[p.voted_for] ?? 0) + 1;
	});

	const maxVotes = Math.max(...Object.values(voteCounts));
	const mostVoted = Object.entries(voteCounts)
		.filter(([, count]) => count === maxVotes)
		.map(([username]) => username);

	const impostor = lobby.impostor_name;
	const isTie = mostVoted.length > 1;
	const impostorCaught = !isTie && mostVoted[0] === impostor;
	const impostorWon = !impostorCaught;

	for (const player of allPlayers) {
		let pointsDelta = 0;
		if (isTie && player.username === impostor) pointsDelta = 1;
		else if (impostorWon && player.username === impostor) pointsDelta = 3;
		else if (impostorCaught && player.username !== impostor) pointsDelta = 1;

		if (pointsDelta > 0) {
			await db
				.from("players")
				.update({ points: player.points + pointsDelta })
				.eq("lobby_id", lobby_id)
				.eq("username", player.username);
		}
	}

	await db.from("lobbies").update({ phase: "results", phase_ends_at: null }).eq("id", lobby_id);

	return ok({ submitted: true, phase: "results" });
});
