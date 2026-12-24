export type Profile = {
  ok: true;
  face: string;
  features: string;
  hair: string;
  makeupTips: string[];
  hairTips: string[];
};
export type Analysis = Profile | { ok: false; reason: string };
export type Photo = { image: string; preferences: string };
export type Edit = Photo & { makeup: number; hair: number; profile?: Profile };
export type Status = { configured: boolean; analysisConfigured: boolean };
