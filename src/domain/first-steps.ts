import type { ChurchDetailsInput } from './church-details';

export type FirstStepKey = 'openingBalance' | 'pastorInvited' | 'churchContact' | 'legendDownloaded';

export type FirstStep = { key: FirstStepKey; done: boolean };

export type FirstStepsData = {
  hasOpeningBalance: boolean;
  hasPastorInvitation: boolean;
  details: ChurchDetailsInput;
  legendDownloaded: boolean;
};

export type FirstSteps = { steps: FirstStep[]; doneCount: number; total: number; percent: number; allDone: boolean };

export function firstSteps(_data: FirstStepsData): FirstSteps {
  return { steps: [], doneCount: 0, total: 0, percent: 0, allDone: false };
}
