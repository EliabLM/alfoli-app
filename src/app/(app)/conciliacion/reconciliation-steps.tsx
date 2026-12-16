'use client';

import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

const STEPS = [
  ['libro', 'Libro'],
  ['efectivo-contado', 'Efectivo contado'],
  ['plata-real', 'Plata real'],
  ['reparto', 'Reparto'],
  ['cerrar', 'Cerrar'],
] as const;

type Step = (typeof STEPS)[number][0];

export const STEP_EVENT = 'reconciliation-step';

export function ReconciliationSteps() {
  const [current, setCurrent] = useState<Step>('libro');

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const inView = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) inView.add(entry.target.id);
          else inView.delete(entry.target.id);
        }
        const first = STEPS.find(([step]) => inView.has(step));
        if (first) setCurrent(first[0]);
      },
      { rootMargin: '-15% 0px -60% 0px' },
    );
    for (const [step] of STEPS) {
      const part = document.getElementById(step);
      if (part) observer.observe(part);
    }
    return () => observer.disconnect();
  }, []);

  return (
    <nav aria-label="Pasos">
      <ol className="flex gap-1 overflow-x-auto rounded-xl bg-muted p-1 text-sm [scrollbar-width:none]">
        {STEPS.map(([step, label], index) => (
          <li key={step} className="flex-1 sm:flex-none">
            <a
              href={`#${step}`}
              aria-current={step === current ? 'step' : undefined}
              onClick={() => {
                setCurrent(step);
                window.dispatchEvent(new CustomEvent(STEP_EVENT, { detail: step }));
              }}
              className={cn(
                'flex h-10 items-center justify-center rounded-lg px-2 whitespace-nowrap sm:px-3.5',
                step === current ? 'bg-card font-bold text-foreground ring-1 ring-border' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {index + 1} {label}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
