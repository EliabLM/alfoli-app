'use client';

import { useEffect, useRef } from 'react';
import { INITIAL_FORM_STATE, type FormState } from './form-state';

export function useOnAccepted(state: FormState, onAccepted: () => void): void {
  const seen = useRef(INITIAL_FORM_STATE.done);
  useEffect(() => {
    if (!state.done || state.done === seen.current) return;
    seen.current = state.done;
    onAccepted();
  });
}

export function useOnRefused(state: FormState, onRefused: () => void): void {
  const seen = useRef(INITIAL_FORM_STATE);
  useEffect(() => {
    if (!state.error || state.offline || state === seen.current) return;
    seen.current = state;
    onRefused();
  });
}
