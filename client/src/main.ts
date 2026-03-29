/// <reference types="vite/client" />
import "./style.scss";
import { supabase, ensureAnonymousSession, callEdgeFunction } from "./supabase";
import { t, tDescriptions, setLang } from "./i18n";
import type { Lobby, Player, CreateLobbyPayload, JoinLobbyPayload, StartGamePayload, SubmitAnswerPayload, SubmitVotePayload, AdvancePhasePayload, KickPlayerPayload, QuestionResponse, GamePhase } from "./types";
import type { RealtimeChannel } from "@supabase/supabase-js";

let myAuthId: string | null = null;
let myUsername: string | null = null;
let currentLobbyId: string | null = null;
let currentPhase: GamePhase = "waiting";
let isAdmin = false;
let pfpNo = 1;
let phaseTimer: ReturnType<typeof setInterval> | null = null;
let lobbyChannel: RealtimeChannel | null = null;

const PFP_COUNT = 17;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const screens = {
	landing: $("landingScreen"),
	username: $("usernameScreen"),
	game: $("gameContainer"),
};

const phases = {
	question: $("questionPhase"),
	voting: $("votingPhase"),
	results: $("resultsPhase"),
};

document.addEventListener("DOMContentLoaded", async () => {
	myAuthId = await ensureAnonymousSession();
	applyTranslations();
	setupEventListeners();
	checkUrlLobbyCode();
});

function checkUrlLobbyCode() {
	const path = window.location.pathname.replace("/", "").toUpperCase();
	const params = new URLSearchParams(window.location.search);
	const codeFromParam = params.get("lobby")?.toUpperCase();
	const code = (codeFromParam || path).replace(/[^A-Z]/g, "");

	if (code.length === 4) {
		$<HTMLInputElement>("lobbyCodeInput").value = code;
		showScreen("username");
		$("usernameSubmitJoin").click();
	}
}

function applyTranslations() {
	const keys: Array<[string, string]> = [
		["game_name", "game_name"],
		["enter_username", "enter_username"],
		["usernameSubmitCreate", "create_lobby"],
		["usernameSubmitJoin", "join_lobby"],
		["players", "players"],
		["gamePhaseLabel", "waiting_phase"],
		["submitAnswer", "submit_answer"],
		["voteForImpostor", "click_on_spy"],
	];
	keys.forEach(([id, key]) => {
		const el = document.getElementById(id);
		if (el) el.textContent = t(key as any);
	});

	const usernameInput = $<HTMLInputElement>("usernameInput");
	if (usernameInput) usernameInput.placeholder = t("placeholder1");

	const answerInput = $<HTMLInputElement>("answer");
	if (answerInput) answerInput.placeholder = t("placeholder2");

	const lobbyCodeInput = $<HTMLInputElement>("lobbyCodeInput");
	if (lobbyCodeInput) lobbyCodeInput.placeholder = t("enter_lobby_code");

	updatePfp();
}

function setupEventListeners() {
	$<HTMLSelectElement>("languageSwitcher").addEventListener("change", e => {
		setLang((e.target as HTMLSelectElement).value);
		applyTranslations();
	});

	$("left-arrow").addEventListener("click", () => {
		pfpNo = pfpNo === 1 ? PFP_COUNT : pfpNo - 1;
		updatePfp();
	});
	$("right-arrow").addEventListener("click", () => {
		pfpNo = pfpNo === PFP_COUNT ? 1 : pfpNo + 1;
		updatePfp();
	});

	$("usernameSubmitCreate").addEventListener("click", () => handleJoinOrCreate("create"));

	$("usernameSubmitJoin").addEventListener("click", () => handleJoinOrCreate("join"));

	$("submitAnswer").addEventListener("click", async () => {
		if (!currentLobbyId) return;
		const answerEl = $<HTMLTextAreaElement>("answer");
		const answerValue = answerEl.value.trim();
		if (!answerValue) return;

		$<HTMLButtonElement>("submitAnswer").disabled = true;
		answerEl.disabled = true;

		await callEdgeFunction<void>("submit-answer", {
			lobby_id: currentLobbyId,
			answer: answerValue,
		} satisfies SubmitAnswerPayload);
	});
}

function updatePfp() {
	const descriptions = tDescriptions();
	const img = $<HTMLImageElement>("pfp");
	img.src = `images/pfp${pfpNo}.png`;
	img.alt = descriptions[pfpNo - 1] ?? "";
	$("description").textContent = descriptions[pfpNo - 1] ?? "";
}

function showScreen(name: "landing" | "username" | "game") {
	Object.values(screens).forEach(s => s.classList.add("hidden"));
	screens[name].classList.remove("hidden");
}

async function handleJoinOrCreate(mode: "create" | "join") {
	const username = $<HTMLInputElement>("usernameInput").value.trim();
	if (!username || username.length >= 15) {
		alert("Username must be between 1 and 14 characters.");
		return;
	}

	const descriptions = tDescriptions();
	const profileDesc = descriptions[pfpNo - 1] ?? "";

	try {
		if (mode === "create") {
			const result = await callEdgeFunction<{ lobby_id: string }>("create-lobby", {
				username,
				profile_image: pfpNo,
				profile_desc: profileDesc,
			} satisfies CreateLobbyPayload);

			currentLobbyId = result.lobby_id;
			myUsername = username;
			isAdmin = true;

			window.history.replaceState({}, "", `/?lobby=${result.lobby_id}`);
			$("lobbyCodeDisplay").textContent = result.lobby_id;
			$("lobbyCodeSection").classList.remove("hidden");
		} else {
			const lobbyCode = $<HTMLInputElement>("lobbyCodeInput").value.trim().toUpperCase();
			if (lobbyCode.length !== 4) {
				alert("Please enter a 4-letter lobby code.");
				return;
			}

			await callEdgeFunction<void>("join-lobby", {
				lobby_id: lobbyCode,
				username,
				profile_image: pfpNo,
				profile_desc: profileDesc,
			} satisfies JoinLobbyPayload);

			currentLobbyId = lobbyCode;
			myUsername = username;
			isAdmin = false;
		}

		showScreen("game");
		subscribeToLobby(currentLobbyId);
		renderAdminControls();
	} catch (err: any) {
		alert(`Error: ${err.message}`);
	}
}

function subscribeToLobby(lobbyId: string) {
	if (lobbyChannel) supabase.removeChannel(lobbyChannel);

	lobbyChannel = supabase
		.channel(`lobby:${lobbyId}`)
		.on("postgres_changes", { event: "*", schema: "public", table: "players", filter: `lobby_id=eq.${lobbyId}` }, () => refreshPlayerList(lobbyId))
		.on("postgres_changes", { event: "UPDATE", schema: "public", table: "lobbies", filter: `id=eq.${lobbyId}` }, payload => handleLobbyUpdate(payload.new as Lobby))
		.subscribe();

	refreshPlayerList(lobbyId);
}

async function refreshPlayerList(lobbyId: string) {
	const { data: players } = await supabase.from("players").select("*").eq("lobby_id", lobbyId).order("joined_at", { ascending: true });

	if (!players) return;

	const adminPlayer = players[0];
	isAdmin = adminPlayer?.auth_id === myAuthId;
	renderAdminControls();
	renderPlayerList(players as Player[]);
}

async function handleLobbyUpdate(lobby: Lobby) {
	if (lobby.phase === currentPhase) return;

	updatePhase(lobby.phase);

	if (lobby.phase === "question") {
		await handleQuestionPhase(lobby);
	} else if (lobby.phase === "voting") {
		await handleVotingPhase(lobby);
	} else if (lobby.phase === "results") {
		await handleResultsPhase(lobby);
	}

	if (lobby.phase_ends_at) {
		startTimer(lobby.phase_ends_at);
	}
}

async function handleQuestionPhase(lobby: Lobby) {
	$<HTMLTextAreaElement>("answer").disabled = false;
	$<HTMLButtonElement>("submitAnswer").disabled = false;
	$<HTMLTextAreaElement>("answer").value = "";

	try {
		const result = await callEdgeFunction<QuestionResponse>("get-my-question", {
			lobby_id: lobby.id,
		});
		$("question").textContent = `${t("question")}: ${result.question}`;
	} catch {
		$("question").textContent = t("waiting_question");
	}
}

async function handleVotingPhase(lobby: Lobby) {
	const { data: players } = await supabase.from("players").select("username, profile_image, profile_desc, answer").eq("lobby_id", lobby.id);

	if (!players) return;

	const votingOptions = $("votingOptions");
	votingOptions.innerHTML = "";

	const revealQuestion = $("revealQuestion");
	revealQuestion.textContent = `${t("question")}: ${lobby.common_q}`;

	(players as Pick<Player, "username" | "profile_image" | "profile_desc" | "answer">[])
		.filter(p => p.username !== myUsername)
		.forEach(player => {
			const container = document.createElement("div");
			container.classList.add("vote-option");

			const img = document.createElement("img");
			img.src = `images/pfp${player.profile_image}.png`;
			img.alt = player.profile_desc ?? "";
			img.classList.add("vote-pfp");
			container.appendChild(img);

			const info = document.createElement("div");
			info.classList.add("flexcolumn");

			const btn = document.createElement("button");
			btn.textContent = `${player.username}: ${player.answer ?? t("no_answer")}`;
			btn.classList.add("vote-button");
			btn.addEventListener("click", async () => {
				document.querySelectorAll<HTMLButtonElement>(".vote-button").forEach(b => (b.disabled = true));
				await callEdgeFunction<void>("submit-vote", {
					lobby_id: lobby.id,
					vote_for: player.username,
				} satisfies SubmitVotePayload);
			});

			info.appendChild(btn);
			container.appendChild(info);
			votingOptions.appendChild(container);
		});
}

async function handleResultsPhase(lobby: Lobby) {
	const { data: players } = await supabase.from("players").select("username, profile_image, profile_desc, voted_for, points").eq("lobby_id", lobby.id);

	if (!players) return;

	const tally = (players as Player[])
		.map(p => ({
			...p,
			votes: (players as Player[]).filter(v => v.voted_for === p.username).length,
		}))
		.sort((a, b) => b.votes - a.votes);

	const voteResults = $("voteResults");
	voteResults.innerHTML = "";

	tally.forEach(result => {
		const item = document.createElement("div");
		item.classList.add("result-item");

		const img = document.createElement("img");
		img.src = `images/pfp${result.profile_image}.png`;
		img.alt = result.profile_desc ?? "";
		img.classList.add("result-pfp");
		item.appendChild(img);

		const info = document.createElement("div");
		info.classList.add("flexcolumn");

		const text = document.createElement("p");
		text.textContent = `${result.username}: ${result.votes} ${t("votes")} — ${result.points} ${t("points")}`;
		info.appendChild(text);
		item.appendChild(info);
		voteResults.appendChild(item);
	});

	$("impostorReveal").textContent = `${t("impostor")}: ${lobby.impostor_name}`;
}

function startTimer(phaseEndsAt: string) {
	if (phaseTimer) clearInterval(phaseTimer);

	const timerEl = $("timer");
	const endTime = new Date(phaseEndsAt).getTime();

	phaseTimer = setInterval(async () => {
		const remaining = Math.max(0, Math.ceil((endTime - Date.now()) / 1000));
		timerEl.textContent = `${t("remaining_time")}: ${remaining} ${t("seconds")}`;

		if (remaining <= 10) {
			timerEl.classList.add("timerwarning");
		} else {
			timerEl.classList.remove("timerwarning");
		}

		if (remaining <= 0) {
			clearInterval(phaseTimer!);
			phaseTimer = null;
			timerEl.textContent = "";

			if (isAdmin && currentLobbyId) {
				try {
					await callEdgeFunction<void>("advance-phase", {
						lobby_id: currentLobbyId,
					} satisfies AdvancePhasePayload);
				} catch (err) {
					console.error("Failed to advance phase:", err);
				}
			}
		}
	}, 1000);
}

function updatePhase(phase: GamePhase) {
	currentPhase = phase;

	Object.values(phases).forEach(p => p.classList.add("hidden"));
	$("gamePhaseLabel").textContent = t(`${phase}_phase` as any);

	if (phase === "question") phases.question.classList.remove("hidden");
	else if (phase === "voting") phases.voting.classList.remove("hidden");
	else if (phase === "results") phases.results.classList.remove("hidden");
}

function renderPlayerList(players: Player[]) {
	const list = $("playerList");
	list.innerHTML = "";

	players.forEach(player => {
		const item = document.createElement("div");
		item.classList.add("player-item");

		const img = document.createElement("img");
		img.src = `images/pfp${player.profile_image}.png`;
		img.alt = player.profile_desc ?? "";
		img.classList.add("player-pfp");
		item.appendChild(img);

		const info = document.createElement("div");
		info.classList.add("flexcolumn");

		const nameSpan = document.createElement("span");
		nameSpan.textContent = player.username + (player.answer !== null ? " ✓" : "");
		info.appendChild(nameSpan);

		const pointsSpan = document.createElement("span");
		pointsSpan.textContent = `${player.points} ${t("points")}`;
		pointsSpan.classList.add("player-points");
		info.appendChild(pointsSpan);

		if (isAdmin && player.username !== myUsername) {
			const kickBtn = document.createElement("button");
			kickBtn.textContent = "✕";
			kickBtn.classList.add("kick-btn");
			kickBtn.addEventListener("click", async () => {
				if (!currentLobbyId) return;
				await callEdgeFunction<void>("kick-player", {
					lobby_id: currentLobbyId,
					username: player.username,
				} satisfies KickPlayerPayload);
			});
			info.appendChild(kickBtn);
		}

		item.appendChild(info);
		list.appendChild(item);
	});
}

function renderAdminControls() {
	const adminPanel = $("adminPanel");
	if (!adminPanel) return;

	if (!isAdmin) {
		adminPanel.classList.add("hidden");
		return;
	}

	adminPanel.classList.remove("hidden");
}

(window as any).startGame = async (commonQuestion: string, impostorQuestion: string) => {
	if (!currentLobbyId || !isAdmin) return;
	await callEdgeFunction<void>("start-game", {
		lobby_id: currentLobbyId,
		common_question: commonQuestion,
		impostor_question: impostorQuestion,
	} satisfies StartGamePayload);
};
