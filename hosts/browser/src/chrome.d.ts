/** @aiPurpose Declare only the Chrome capabilities used by the page launcher. */
declare namespace chrome {
  namespace action {
    const onClicked: {addListener(listener: () => void): void};
    function setBadgeText(options: {text: string}): Promise<void>;
    function setTitle(options: {title: string}): Promise<void>;
  }
  namespace runtime {
    const id: string | undefined;
    function getManifest(): {version: string};
    function openOptionsPage(): Promise<void>;
  }
  namespace storage { const local: {get(key: string): Promise<Record<string, unknown>>; set(values: Record<string, unknown>): Promise<void>}; }
  namespace tabs { function query(query: {active: boolean; lastFocusedWindow: boolean}): Promise<Array<{id?: number; url?: string}>>; }
  namespace scripting {
    function executeScript<A extends unknown[] = []>(options: {target: {tabId: number; frameIds?: number[]; allFrames?: boolean; documentIds?: string[]}; world: 'MAIN'; files?: string[]; func?: (...args: A) => unknown; args?: A}): Promise<Array<{frameId: number; documentId: string; result: unknown}>>;
  }
}
