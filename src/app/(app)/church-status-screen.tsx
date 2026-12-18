'use client';

export type ChurchStatusScreenProps = {
  status: 'PENDING' | 'WITHDRAWN';
  churchName: string;
  withdrawnOn: string | null;
  purgeOn: string | null;
};

export function ChurchStatusScreen(_props: ChurchStatusScreenProps) {
  return null;
}
