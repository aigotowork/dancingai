/** @aiPurpose Declare only the Chrome capabilities used by the page launcher. */
declare namespace chrome {
  namespace dom { function openOrClosedShadowRoot(element: HTMLElement): ShadowRoot | null; }
  namespace action {
    const onClicked: {addListener(listener: (tab: tabs.Tab) => void): void};
    function setBadgeText(options: {text: string}): Promise<void>;
    function setTitle(options: {title: string}): Promise<void>;
  }
  namespace runtime {
    type MessageSender = {id?: string; url?: string; tab?: tabs.Tab; frameId?: number; documentId?: string; documentLifecycle?: string};
    type Port = {
      name: string;
      sender?: MessageSender;
      postMessage(message: unknown): void;
      disconnect(): void;
      onMessage: {addListener(listener: (message: any) => void): void};
      onDisconnect: {addListener(listener: () => void): void};
    };
    function connect(options: {name: string}): Port;
    const onConnect: {addListener(listener: (port: Port) => void): void};
    const onInstalled: {addListener(listener: () => void): void};
    const onMessage: {addListener(listener: (message: any, sender: MessageSender, respond: (reply: unknown) => void) => true | void): void};
    function sendMessage(message: unknown): Promise<any>;
    function getURL(path: string): string;
    const id: string | undefined;
    function getManifest(): {version: string};
    function openOptionsPage(): Promise<void>;
  }
  namespace storage { const local: {get(key: string): Promise<Record<string, unknown>>; set(values: Record<string, unknown>): Promise<void>}; }
  namespace tabs {
    type Tab = {id?: number; url?: string};
    function query(query: {active: boolean; lastFocusedWindow: boolean}): Promise<Tab[]>;
    function create(properties: {url: string; active: boolean}): Promise<Tab>;
    function remove(tabId: number): Promise<void>;
    function sendMessage(tabId: number, message: unknown, options: {documentId: string}): Promise<unknown>;
    const onUpdated: {addListener(listener: (tabId: number, change: {status?: string; url?: string}) => void): void};
    const onRemoved: {addListener(listener: (tabId: number) => void): void};
  }
  namespace contextMenus {
    function create(properties: {id: string; title: string; contexts: ['action']}): void;
    const onClicked: {addListener(listener: (info: {menuItemId: string | number}, tab?: tabs.Tab) => void): void};
  }
  namespace scripting {
    function executeScript<A extends unknown[] = []>(options: {target: {tabId: number; frameIds?: number[]; allFrames?: boolean; documentIds?: string[]}; world: 'MAIN' | 'ISOLATED'; files?: string[]; func?: (...args: A) => unknown; args?: A}): Promise<Array<{frameId: number; documentId: string; result: unknown}>>;
  }
}
