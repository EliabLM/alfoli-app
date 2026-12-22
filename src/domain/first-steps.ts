import { planChurchDetails, type ChurchDetailsInput } from './church-details';

export type FirstStepKey = 'openingBalance' | 'pastorInvited' | 'churchContact' | 'legendDownloaded' | 'appInstalled';

export type FirstStep = { key: FirstStepKey; done: boolean };

export type FirstStepsData = {
  hasOpeningBalance: boolean;
  hasPastorInvitation: boolean;
  details: ChurchDetailsInput;
  legendDownloaded: boolean;
};

export type FirstSteps = { steps: FirstStep[]; doneCount: number; total: number; percent: number; allDone: boolean };

const hasContact = (details: ChurchDetailsInput) => planChurchDetails(details).ok && details.contact.trim() !== '';

export function firstSteps(data: FirstStepsData): FirstSteps {
  const steps: FirstStep[] = [
    { key: 'openingBalance', done: data.hasOpeningBalance },
    { key: 'pastorInvited', done: data.hasPastorInvitation },
    { key: 'churchContact', done: hasContact(data.details) },
    { key: 'legendDownloaded', done: data.legendDownloaded },
  ];
  return summary(steps);
}

const summary = (steps: FirstStep[]): FirstSteps => {
  const doneCount = steps.filter((step) => step.done).length;
  return { steps, doneCount, total: steps.length, percent: Math.round((doneCount / steps.length) * 100), allDone: doneCount === steps.length };
};

export function withInstallStep(view: FirstSteps, installed: boolean): FirstSteps {
  return summary([...view.steps, { key: 'appInstalled', done: installed }]);
}
