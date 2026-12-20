export type PrEvidenceInput = {
  title: string;
  body: string;
  author: string;
};

export type PrEvidenceResult = {
  ok: boolean;
  exempt: boolean;
  type: string | null;
  missing: string[];
};

export function checkPrEvidence(_input: PrEvidenceInput): PrEvidenceResult {
  return { ok: true, exempt: false, type: null, missing: [] };
}

export function formatPrEvidenceReport(_result: PrEvidenceResult): string {
  return '';
}
