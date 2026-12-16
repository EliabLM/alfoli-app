import { limitActions } from '@/app/(app)/limited-fetch';

window.fetch = limitActions(window.fetch.bind(window));
