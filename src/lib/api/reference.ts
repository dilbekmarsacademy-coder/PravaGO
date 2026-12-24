// "Qoidalar va belgilar" — lex.uz dan olingan rasmiy matn (backend /reference). Kirgan
// foydalanuvchilarga bepul. Til kalitlari: cyrl (rasmiy), latn, ru — yo'q til bo'sh qoladi.

import { authFetch } from "./session";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "";

export type RefLang = "cyrl" | "latn" | "ru";
export type RefText = Partial<Record<RefLang, string>>;

export interface RefSource {
  title: string;
  urls: Record<RefLang, string>;
  editionDate?: Partial<Record<RefLang, string | null>>;
  fetchedAt: string;
}

export interface RefMeta {
  tabs: { rules: boolean; signs: boolean; fines: boolean };
}

export interface RulesData {
  source: RefSource;
  chapters: { num: string; title: RefText; intro: RefText; items: { num: string; text: RefText }[] }[];
}

/** Kesilgan belgi rasmi: fayl nomi (kengaytmasiz) va o'lchami. */
export interface SignImage {
  file: string;
  w: number;
  h: number;
}

export interface SignsData {
  /** Raqam → rasmlar. Rasmi yo'q (varaqda yo'q, mos emas yoki sifatsiz) raqamlar bu yerda bo'lmaydi. */
  images?: Record<string, SignImage[]>;
  source: RefSource & { sheets: Record<string, string> };
  groups: { num: string; title: RefText; intro: RefText; sheets: string[]; signs: { spec: string; nums: string[]; name: RefText; desc: RefText }[] }[];
}

export interface BhmRange {
  min: number;
  max: number;
  official?: { min: number; max: number };
}

export interface FinesData {
  source: RefSource;
  bhm: { value: number; since: string; source: { title: string; url: string } };
  popular: { articles: string[]; needsReview: boolean };
  articles: { num: string; title: RefText; note: RefText; parts: { offence: RefText; sanction: RefText; bhm: BhmRange | null }[] }[];
}

export const getReferenceMeta = () => authFetch<RefMeta>("/reference");
export const getRules = () => authFetch<RulesData>("/reference/rules");
export const getSigns = () => authFetch<SignsData>("/reference/signs");
export const getFines = () => authFetch<FinesData>("/reference/fines");

/** lex.uz rasmiy jadval rasmi (backend public/lex-signs). */
export const signImageUrl = (file: string) => `${API_BASE_URL}/lex-signs/s/${file}.png`;
export const signSheetUrl = (id: string) => `${API_BASE_URL}/lex-signs/${id}.jpg`;
