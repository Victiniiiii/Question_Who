/// <reference types="vite/client" />
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
	throw new Error("Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in environment");
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let currentUserId: string | null = null;
let currentAccessToken: string | null = null;

export async function ensureAnonymousSession(): Promise<string> {
	if (currentUserId && currentAccessToken) return currentUserId;

	const { data, error } = await supabase.auth.getSession();
	if (data.session) {
		currentUserId = data.session.user.id;
		currentAccessToken = data.session.access_token;
		return currentUserId;
	}

	const { data: anonData, error: anonErr } = await supabase.auth.signInAnonymously();
	if (anonErr || !anonData.session) throw new Error("Failed to create anonymous session");

	currentUserId = anonData.session.user.id;
	currentAccessToken = anonData.session.access_token;
	return currentUserId;
}

export async function callEdgeFunction<T>(name: string, payload: object): Promise<T> {
	await ensureAnonymousSession();

	const { data, error } = await supabase.functions.invoke<T>(name, {
		headers: { Authorization: `Bearer ${currentAccessToken}` },
		body: payload,
	});

	if (error) throw new Error(error.message);
	if (!data) throw new Error(`No data returned from ${name}`);
	return data;
}
