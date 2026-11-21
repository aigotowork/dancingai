declare module "picomatch" {
  export interface PicomatchOptions {
    readonly dot?: boolean;
  }

  export type PicomatchMatcher = (input: string) => boolean;

  const picomatch: (pattern: string, options?: PicomatchOptions) => PicomatchMatcher;
  export default picomatch;
}
