import { getServiceClient, getCallerAuthId, isLobbyAdmin, ok, err, PHASE_DURATION_SECONDS } from "../_shared/utils.ts";

import { handleCors } from "../_shared/cors.ts";

Deno.serve(async req => {
	const cors = handleCors(req);
	if (cors) return cors;

	if (req.method !== "POST") return err("Method not allowed", 405);

	const authId = await getCallerAuthId(req);
	if (!authId) return err("Unauthorized", 401);

	const { lobby_id } = await req.json();
	if (!lobby_id) return err("Invalid payload");

	const db = getServiceClient();

	if (!(await isLobbyAdmin(db, lobby_id, authId))) return err("Only the lobby admin can advance the phase", 403);

	const { data: lobby } = await db.from("lobbies").select("phase, impostor_name, phase_ends_at").eq("id", lobby_id).single();

	if (!lobby) return err("Lobby not found", 404);

	if (lobby.phase_ends_at) {
		const endsAt = new Date(lobby.phase_ends_at).getTime();
		if (Date.now() < endsAt - 3000) {
			return err("Phase timer has not expired yet");
		}
	}

	if (lobby.phase === "question") {
		const phaseEndsAt = new Date(Date.now() + PHASE_DURATION_SECONDS * 1000).toISOString();

		await db
			.from("lobbies")
			.update({
				phase: "voting",
				phase_ends_at: phaseEndsAt,
			})
			.eq("id", lobby_id);

		return ok({ advanced_to: "voting", phase_ends_at: phaseEndsAt });
	}

	if (lobby.phase === "voting") {
		const { data: allPlayers } = await db.from("players").select("voted, voted_for, username, points").eq("lobby_id", lobby_id);

		if (allPlayers) {
			const voteCounts: Record<string, number> = {};

			allPlayers.forEach(p => {
				if (p.voted_for) voteCounts[p.voted_for] = (voteCounts[p.voted_for] ?? 0) + 1;
			});

			const maxVotes = Object.values(voteCounts).length > 0 ? Math.max(...Object.values(voteCounts)) : 0;

			const mostVoted = Object.entries(voteCounts)
				.filter(([, count]) => count === maxVotes)
				.map(([username]) => username);

			const impostor = lobby.impostor_name;
			const isTie = mostVoted.length > 1 || mostVoted.length === 0;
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
						.update({
							points: player.points + pointsDelta,
						})
						.eq("lobby_id", lobby_id)
						.eq("username", player.username);
				}
			}
		}

		await db
			.from("lobbies")
			.update({
				phase: "results",
				phase_ends_at: null,
			})
			.eq("id", lobby_id);

		return ok({ advanced_to: "results" });
	}

	if (lobby.phase === "results") {
		await db
			.from("lobbies")
			.update({
				phase: "waiting",
				common_q: null,
				impostor_q: null,
				impostor_name: null,
				phase_ends_at: null,
			})
			.eq("id", lobby_id);

		return ok({ advanced_to: "waiting" });
	}

	return err(`Cannot advance from phase: ${lobby.phase}`);
});
