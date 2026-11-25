export type FileFeedbackReadRecipeInput = {
  address: string; workspace: string;
  storage?: {kind: 'files'} | {kind: 'sqlite'; database: string; busyTimeoutMs?: number};
  connection?: ({origin: string; endpoint?: never} | {endpoint: string; origin?: never}) & { projectId?: string; spaceId?: string; tokenEnv?: string; nativeTokenEnv?: string; clientOrigin?: string};
};
export type FileFeedbackReadRecipe = FileFeedbackReadRecipeInput & {executable: 'dancingai'; argv: string[]; command: string};
export function createFileFeedbackReadRecipe(input: FileFeedbackReadRecipeInput): FileFeedbackReadRecipe;
