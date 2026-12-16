import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const APP = join('src', 'app');
const BEFORE_HYDRATION = 'invitacion/[token]/accept-form.tsx';
const RELOADS_THE_SCREEN = '(app)/retry-button.tsx';

const using = (hook: string) =>
  readdirSync(APP, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
    .filter((file) => readFileSync(join(APP, file), 'utf8').includes(`${hook}(`))
    .map((file) => file.split(sep).join('/'))
    .sort();

describe('los formularios que esperan al servidor (issue 338)', () => {
  it('ninguno espera con una transición de React, que puede no terminar', () => {
    expect(using('useActionState')).toEqual([BEFORE_HYDRATION]);
    expect(using('useTransition')).toEqual([RELOADS_THE_SCREEN]);
  });
});
