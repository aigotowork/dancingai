/** @aiPurpose Describe host-selected sources without treating public paths as filesystem authority. */
export interface ConfiguredSource {id: string; label: string; directory: string; writable: boolean}
export interface HostConfiguration {version: 1; port: number; label: string; sources: ConfiguredSource[]}
