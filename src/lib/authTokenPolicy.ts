export function isCurrentAuthTokenResult(input: {
  active: boolean;
  generation: number;
  currentGeneration: number;
  expectedUid: string | null;
  currentUid: string | null;
}): boolean {
  return input.active
    && input.generation === input.currentGeneration
    && input.expectedUid === input.currentUid;
}
