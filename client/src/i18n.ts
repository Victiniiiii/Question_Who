import translationsRaw from "./translations.json";

type TranslationKey = keyof (typeof translationsRaw)["en"];
type Translations = typeof translationsRaw;
type Lang = keyof Translations;

const SUPPORTED_LANGS: Lang[] = ["en", "fr", "tr"];
const translations = translationsRaw as Translations;

let currentLang: Lang = (localStorage.getItem("language") as Lang) || "tr";

export function t(key: TranslationKey): string {
	const val = translations[currentLang][key];
	if (Array.isArray(val)) return String(val);
	return String(val ?? key);
}

export function tDescriptions(): string[] {
	return translations[currentLang]["descriptions"] as unknown as string[];
}

export function getCurrentLang(): Lang {
	return currentLang;
}

export function setLang(lang: string): void {
	if (!SUPPORTED_LANGS.includes(lang as Lang)) return;
	currentLang = lang as Lang;
	localStorage.setItem("language", lang);
}

export function getSupportedLangs(): Lang[] {
	return SUPPORTED_LANGS;
}
