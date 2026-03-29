export type GamePhase = "waiting" | "question" | "voting" | "results";

export interface Lobby {
	id: string;
	phase: GamePhase;
	admin_auth_id: string;
	common_q: string | null;
	impostor_q: string | null;
	impostor_name: string | null;
	phase_ends_at: string | null;
	created_at: string;
}

export interface Player {
	id: string;
	lobby_id: string;
	auth_id: string;
	username: string;
	profile_image: number;
	profile_desc: string | null;
	answer: string | null;
	voted: boolean;
	voted_for: string | null;
	points: number;
	joined_at: string;
}

export interface CreateLobbyPayload {
	username: string;
	profile_image: number;
	profile_desc: string;
}

export interface JoinLobbyPayload {
	lobby_id: string;
	username: string;
	profile_image: number;
	profile_desc: string;
}

export interface StartGamePayload {
	lobby_id: string;
	common_question: string;
	impostor_question: string;
}

export interface SubmitAnswerPayload {
	lobby_id: string;
	answer: string;
}

export interface SubmitVotePayload {
	lobby_id: string;
	vote_for: string;
}

export interface AdvancePhasePayload {
	lobby_id: string;
}

export interface KickPlayerPayload {
	lobby_id: string;
	username: string;
}

export interface QuestionResponse {
	question: string;
	is_impostor: boolean;
}

export interface EdgeError {
	error: string;
}
