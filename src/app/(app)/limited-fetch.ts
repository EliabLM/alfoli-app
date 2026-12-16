type Fetch = typeof fetch;

export function limitActions(ask: Fetch): Fetch {
  return ask;
}
